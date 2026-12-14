/* =========================================================
   Engagé — règles métier
   EngagementRules : état des tranches, priorités, actions
   ImportService   : lecture du fichier Excel + mise à jour auto
   Messages        : textes WhatsApp
   Stats / Search  : tableau de bord, recherche de clients
   ========================================================= */

const STATUT = { EN_COURS: "en_cours", SOLDE: "solde", NON_TENU: "non_tenu", ANNULE: "annule" };
/** Pénalités (dues aux factures de consommation impayées), selon le type de compteur. */
const PENALITES = { mono: { label: "Monophasé", montant: 4174 }, tri: { label: "Triphasé", montant: 5366 } };
/** Formule de politesse devant le nom du client (on ne connaît pas son sexe). */
const CIVILITE = "Mme (M.)";
const LIBELLE_STATUT = { en_cours: "En cours", solde: "Soldé", non_tenu: "Non tenu (coupure)", annule: "Annulé" };

const EngagementRules = {
  /** Première tranche encore à payer (celle qu'on surveille). */
  focus(e) {
    return (e.tranches || []).find((t) => t.statut !== "paye") || null;
  },
  /** Ce qui reste vraiment à verser sur une tranche (le montant actualisé, jamais l'ancien). */
  du(t) {
    return !t || t.statut === "paye" ? 0 : Math.max(0, (t.montant || 0) - (t.verse || 0));
  },
  reste(e) {
    return (e.tranches || []).reduce((s, t) => s + this.du(t), 0);
  },
  paye(e) {
    return (e.tranches || []).reduce((s, t) => s + (t.statut === "paye" ? t.montant : t.verse || 0), 0);
  },
  /**
   * Répartit ce que le client a versé depuis l'engagement sur les tranches, dans l'ordre.
   * Une tranche couverte est payée ; une tranche couverte en partie garde un acompte (t.verse)
   * et seul le reste figure dans les messages. Ce qui dépasse la promesse est noté dans e.plus.
   */
  repartir(e, pourTranches, now = new Date().toISOString(), source = "auto") {
    let pool = Math.max(0, Math.round(pourTranches || 0));
    let change = false;
    for (const t of e.tranches || []) {
      if (t.statut === "paye") { pool = Math.max(0, pool - t.montant); continue; }
      const avant = t.verse || 0;
      const v = Math.min(pool, t.montant);
      pool -= v;
      if (v >= t.montant) { t.statut = "paye"; t.payeLe = now; t.source = source; delete t.verse; change = true; continue; }
      if (v !== avant) {
        t.acomptes = [...(t.acomptes || []), { le: now, montant: v - avant }]; // acompte (ou correction) vu dans le fichier
        change = true;
      }
      if (v > 0) t.verse = v;
      else delete t.verse;
    }
    const plusAvant = (e.plus || []).reduce((s, x) => s + x.montant, 0);
    if (pool !== plusAvant && (pool > 0 || plusAvant > 0)) { e.plus = [...(e.plus || []), { le: now, montant: pool - plusAvant }]; change = true; }
    return change;
  },
  /** Catégorie de priorité d'un engagement pour la journée. */
  bucket(e, today = U.todayISO()) {
    if (e.statut !== STATUT.EN_COURS) return null;
    const t = this.focus(e);
    if (!t) return null;
    const n = U.diffDays(today, t.date);
    if (n < 0) return "retard";
    if (n === 0) return "jour";
    if (n <= 2) return "rappel";
    if (n <= 7) return "semaine";
    return "plus_tard";
  },
  /** Relances faites aujourd'hui sur cet engagement. */
  relancesDuJour(e, today = U.todayISO()) {
    return (e.relances || []).filter((r) => U.todayISO(new Date(r.le)) === today);
  },
  _close(e) { if (e.tranches.every((t) => t.statut === "paye")) e.statut = STATUT.SOLDE; },

  marquerPaye(e, par) {
    const t = this.focus(e);
    if (!t) return e;
    t.statut = "paye"; t.payeLe = new Date().toISOString(); t.source = "manuel"; t.par = par;
    this._close(e);
    e.majLe = new Date().toISOString();
    return e;
  },
  marquerNonTenu(e, par) {
    e.statut = STATUT.NON_TENU; e.nonTenuLe = new Date().toISOString(); e.nonTenuPar = par;
    e.majLe = e.nonTenuLe;
    return e;
  },
  reporter(e, nouvelleDate, par) {
    const t = this.focus(e);
    if (!t) return e;
    t.reports = [...(t.reports || []), { de: t.date, vers: nouvelleDate, le: new Date().toISOString(), par }];
    t.date = nouvelleDate;
    e.majLe = new Date().toISOString();
    return e;
  },
  /** Après une modification : soldé si tout est payé, remis en cours sinon (un « non tenu » le reste). */
  recalculerStatut(e) {
    const toutPaye = (e.tranches || []).length > 0 && e.tranches.every((t) => t.statut === "paye");
    if (toutPaye && e.statut !== STATUT.ANNULE) e.statut = STATUT.SOLDE;
    else if (!toutPaye && e.statut === STATUT.SOLDE) e.statut = STATUT.EN_COURS;
    return e;
  },
  rouvrir(e) { e.statut = STATUT.EN_COURS; delete e.nonTenuLe; delete e.nonTenuPar; e.majLe = new Date().toISOString(); return e; },
  nbReports(e) { return (e.tranches || []).reduce((s, t) => s + (t.reports || []).length, 0); }
};

/* ---------------------------------------------------------
   Import du fichier Excel des impayés
   --------------------------------------------------------- */
const ImportService = {
  XLSX_URL: "vendor/xlsx.full.min.js",
  // Modèle « par facture » (ex. UNPAID_FOR_DIVISION_DPC_ESEKA) : une ligne par facture impayée
  COLONNES_FACTURES: [
    { key: "s", head: "SERVICE_NO", requis: true },
    { key: "n", head: "CUST_NAME", requis: true },
    { key: "b", head: "BILL_NO", requis: true },
    { key: "a", head: "DUE_AMT", requis: true },
    { key: "bo", head: "OFFICIAL_BILL_NUM" },
    { key: "d", head: "DUE_DATE" },
    { key: "bd", head: "BILLING_DATE" },
    { key: "tf", head: "TYPE_FACT" },
    { key: "bs", head: "BILL_STATUS" },
    { key: "m", head: "METER_NUMBER" },
    { key: "p", head: "PHONE_NUMBER" },
    { key: "g", head: "AGENCE" },
    { key: "mo", head: "MORATORIUM_STATUS" },
    { key: "cs", head: "COMPLAINT_STATUS" },
    { key: "ci", head: "LAST_COMPLAINT_ID" },
    { key: "st", head: "SERVICESTATUS" },
    { key: "pk", head: "PK_CUST_ID" },
    { key: "cat", head: "FK_CUST_CAT_ID" },
    { key: "rg", head: "REGROUP_NAME" },
    { key: "v", head: "VOLT_TP_ID" },
    { key: "u", head: "COD_UNICOM" }
  ],

  async lire(file) {
    await U.loadScript(this.XLSX_URL);
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array", cellDates: true, dense: true });
    const feuilles = [];
    for (const name of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: "" });
      feuilles.push({ name, ...this._analyserFactures(rows) });
    }
    return feuilles;
  },

  /** Cherche la ligne d'en-tête qui contient toutes les colonnes obligatoires d'un modèle. */
  _entete(rows, colonnes) {
    const cible = colonnes.map((c) => U.norm(c.head));
    const nbReq = colonnes.filter((c) => c.requis).length;
    for (let i = 0; i < Math.min(rows.length, 15); i++) {
      const h = rows[i].map(U.norm);
      const pos = cible.map((c) => h.indexOf(c));
      if (colonnes.filter((c, k) => c.requis && pos[k] >= 0).length === nbReq) return { hi: i, idx: pos };
    }
    return null;
  },

  /**
   * Fichier par facture : regroupe les factures par client.
   * Chaque client garde la liste de ses factures impayées : i = [[n° facture, montant, échéance], ...]
   * Les clients sont rangés par agence (le fichier couvre toute la division).
   */
  _analyserFactures(rows) {
    const cols = this.COLONNES_FACTURES;
    const e = this._entete(rows, cols);
    if (!e) return { ok: false };
    const col = (k) => e.idx[cols.findIndex((c) => c.key === k)];
    const J = Object.fromEntries(cols.map((c) => [c.key, col(c.key)]));
    const get = (r, k) => (J[k] >= 0 ? r[J[k]] : "");
    const parAgence = new Map(); // agence -> Map(contrat -> client)
    for (let i = e.hi + 1; i < rows.length; i++) {
      const r = rows[i];
      const s = String(get(r, "s") ?? "").replace(/\.0+$/, "").trim();
      if (!s || !/\d/.test(s)) continue;
      const g = String(get(r, "g") || "").trim() || "(sans agence)";
      const montant = Math.round(U.toNumber(get(r, "a")));
      const no = String(get(r, "b") || get(r, "bo") || "").replace(/\.0+$/, "").trim();
      const d = this._date(get(r, "d"));
      if (!parAgence.has(g)) parAgence.set(g, new Map());
      const m = parAgence.get(g);
      let c = m.get(s);
      const txt = (k) => String(get(r, k) ?? "").replace(/\.0+$/, "").trim();
      if (!c) {
        c = { s, n: txt("n"), m: txt("m"), p: "", a: 0, f: 0, d: "", z: "", g, mo: "", i: [],
              x: { st: txt("st"), pk: txt("pk"), cat: txt("cat"), rg: txt("rg"), v: txt("v"), u: txt("u") } };
        m.set(s, c);
      }
      if (!c.p) c.p = U.phone(get(r, "p"));
      const mo = txt("mo"), cs = txt("cs");
      if (mo) c.mo = mo;
      c.a += montant; c.f += 1;
      if (d > c.d) c.d = d;
      // facture : [n°, montant, échéance, n° officiel, facturée le, type, statut, moratoire, réclamation, n° réclamation]
      c.i.push([no, montant, d, txt("bo"), this._date(get(r, "bd")), txt("tf"), txt("bs"), mo, cs, txt("ci")]);
    }
    const agences = [...parAgence.entries()].map(([nom, m]) => ({ nom, clients: [...m.values()] }))
      .sort((a, b) => b.clients.length - a.clients.length);
    const manquantesOpt = cols.filter((c) => !c.requis && col(c.key) < 0).map((c) => c.head);
    return { ok: agences.length > 0, type: "factures", agences, clients: agences[0]?.clients || [], manquantesOpt };
  },

  _date(v) {
    if (!v) return "";
    if (v instanceof Date) return U.todayISO(new Date(v.getTime() + 12 * 3600000));
    if (typeof v === "number") return U.todayISO(new Date(Math.round((v - 25569) * 86400000) + 12 * 3600000));
    const m = String(v).match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
    return m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : "";
  },

  /** Compare l'ancien et le nouveau fichier. */
  comparer(anciens, nouveaux) {
    const A = new Map(anciens.map((c) => [c.s, c]));
    const N = new Map(nouveaux.map((c) => [c.s, c]));
    const r = { total: nouveaux.length, montantTotal: 0, nouveaux: 0, sortis: 0, montantSortis: 0, baisses: 0, montantBaisses: 0, hausses: 0 };
    nouveaux.forEach((c) => {
      r.montantTotal += c.a;
      const o = A.get(c.s);
      if (!o) r.nouveaux++;
      else if (c.a < o.a) { r.baisses++; r.montantBaisses += o.a - c.a; }
      else if (c.a > o.a) r.hausses++;
    });
    anciens.forEach((o) => { if (!N.has(o.s)) { r.sortis++; r.montantSortis += o.a; } });
    if (!anciens.length) { r.nouveaux = 0; }
    return r;
  },

  /**
   * Montant payé par le client depuis l'engagement.
   * - Si l'engagement a gardé la liste des factures du jour de l'engagement et que le
   *   nouveau fichier est « par facture » : on additionne, facture par facture, ce qui a
   *   disparu ou baissé. Une nouvelle facture n'entre pas dans le calcul : aucune confusion.
   * - Sinon (ancien fichier agrégé) : baisse de la dette totale (méthode prudente).
   * Le résultat inclut le versement fait au guichet le jour de l'engagement.
   */
  payeDepuisEngagement(e, c) {
    const pen = e.penalite && e.penalite.payee ? e.penalite.montant : 0; // pénalité payée (hors factures)
    const r = this._payeFactures(e, c);
    return { total: r.total + pen, methode: r.methode };
  },
  _payeFactures(e, c) {
    if (!c) return { total: e.detteInitiale || 0, methode: "sorti" };
    if (Array.isArray(e.factures) && e.factures.length && Array.isArray(c.i)) {
      const now = new Map(c.i.map((x) => [String(x[0]), x[1]]));
      const total = e.factures.reduce((s, f) => {
        const no = String(Array.isArray(f) ? f[0] : f.n), amt = Array.isArray(f) ? f[1] : f.a;
        return s + Math.max(0, amt - (now.has(no) ? now.get(no) : 0));
      }, 0);
      return { total, methode: "factures" };
    }
    return { total: Math.max(0, (e.detteInitiale || 0) - c.a), methode: "dette" };
  },

  /**
   * Met à jour les engagements en cours d'après le nouveau fichier :
   * - client absent du fichier  => tout est payé, engagement soldé
   * - factures payées ou dette en baisse => les tranches couvertes sont marquées payées
   * Retourne la liste des engagements modifiés.
   */
  majEngagements(engagements, nouveaux) {
    const N = new Map(nouveaux.map((c) => [c.s, c]));
    const now = new Date().toISOString();
    const modifies = [];
    for (const e0 of engagements) {
      if (e0.statut !== STATUT.EN_COURS && e0.statut !== STATUT.NON_TENU) continue;
      const e = structuredClone(e0);
      const cFichier = N.get(e.s);
      // Engagement d'un seul volet (Conso ou Fraude) : on ne regarde que les factures de ce volet.
      const c = cFichier && (e.volet === "conso" || e.volet === "fraude") ? Volet.client(cFichier, e.volet) : cFichier;
      let change = false;
      const payer = (t) => { t.statut = "paye"; t.payeLe = now; t.source = "auto"; delete t.verse; change = true; };
      // Client saisi à la main et jamais vu dans le fichier : son absence ne prouve pas qu'il a payé
      if (!cFichier && e.manuel && !e.vuDansFichier) continue;
      if (cFichier && e.manuel && !e.vuDansFichier) { e.vuDansFichier = true; change = true; }
      const p = this.payeDepuisEngagement(e, c);
      if (e.payeDetecte !== p.total) { e.payeDetecte = p.total; e.methode = p.methode; change = true; }
      if (!c) {
        e.tranches.forEach((t) => t.statut !== "paye" && payer(t));
        if (e.detteActuelle !== 0) { e.detteActuelle = 0; change = true; }
      } else {
        // Le versement du guichet et la pénalité ne sont pas des tranches.
        const pen = e.penalite && e.penalite.payee ? e.penalite.montant : 0;
        const pourTranches = Math.max(0, p.total - (e.verseGuichet || 0) - pen);
        if (EngagementRules.repartir(e, pourTranches, now, "auto")) change = true;
        if (e.detteActuelle !== c.a) { e.detteActuelle = c.a; change = true; }
      }
      if (e.tranches.every((t) => t.statut === "paye") && e.statut !== STATUT.SOLDE) { e.statut = STATUT.SOLDE; change = true; }
      if (change) { e.majLe = now; modifies.push(e); }
    }
    return modifies;
  }
};

/* ---------------------------------------------------------
   Messages WhatsApp
   --------------------------------------------------------- */
/** Messages par défaut (repris si l'administrateur n'a pas encore écrit le sien). */
const DEFAULT_TEMPLATES = {
  reste: "Bonjour {nom}, merci : votre engagement sur le contrat {contrat} est respecté. Il reste {reste} de factures antérieures à régler. Merci de passer à l'agence {agence} pour les solder et éviter la coupure."
};
const Messages = {
  TYPES: { confirmation: "Confirmation", rappel: "Rappel (J-2)", jourj: "Jour J", retard: "Retard / coupure", reste: "Engagement tenu, reste à payer" },
  /** Choisit le bon message selon la situation du jour. */
  typePour(e, today = U.todayISO()) {
    const b = EngagementRules.bucket(e, today);
    return b === "retard" ? "retard" : b === "jour" ? "jourj" : "rappel";
  },
  texte(type, e, config) {
    const t = (type === "confirmation" ? e.tranches.find((x) => x.statut !== "paye") || e.tranches[0] : EngagementRules.focus(e)) || e.tranches[e.tranches.length - 1];
    const tpl = (config.templates || {})[type] || DEFAULT_TEMPLATES[type] || "";
    const aVerser = e.tranches.filter((x) => x.statut !== "paye");
    const ech = aVerser.length > 1
      ? " Échéancier : " + aVerser.map((x) => `${U.money(EngagementRules.du(x))} le ${U.fmtDateLong(x.date)}`).join(", ") + "."
      : "";
    const montant = t && t.statut !== "paye" ? EngagementRules.du(t) : t ? t.montant : 0;
    const nomSeul = U.title(e.n);
    const vars = {
      nom: `${CIVILITE} ${nomSeul}`, nomseul: nomSeul, civilite: CIVILITE, montant: U.money(montant), date: U.fmtDateLong(t ? t.date : ""), contrat: e.s,
      agence: config.agence || "", echeancier: type === "confirmation" ? ech : "",
      reste: U.money(type === "reste" ? e.detteActuelle || 0 : EngagementRules.reste(e)),
      dejaverse: U.money(EngagementRules.paye(e) + (e.verseGuichet || 0))
    };
    // Un message déjà écrit « M. {nom} » ou « Mme (M.) {nom} » ne doit pas doubler la formule de politesse.
    const propre = tpl.replace(/(?:Mme \(M\.\)|Mme|M\.|Madame|Monsieur)\s*\{nom\}/g, "{nom}");
    return propre.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)).replace(/\s+/g, " ").trim();
  }
};

/* ---------------------------------------------------------
   Recherche de clients (nom, contrat, compteur)
   --------------------------------------------------------- */
class ClientSearch {
  constructor(clients) {
    this.items = clients.map((c) => ({ c, key: " " + U.norm(c.n) + " " + c.s + " " + U.norm(c.m) + " " + (c.p || "") + " " + ((c.x && c.x.pk) || "") }));
  }
  find(q, limit = 30) {
    const nq = U.norm(q);
    if (nq.length < 2) return [];
    const toks = nq.split(" ");
    const res = [];
    for (const it of this.items) {
      if (!toks.every((t) => it.key.includes(t))) continue;
      const nn = " " + U.norm(it.c.n);
      // 0 : le nom commence par la saisie ; 1 : chaque mot tapé commence un mot du nom ;
      // 2 : contrat/compteur qui commence par la saisie ; 3 : tout dans le nom ; 4 : le reste
      const score = nn.startsWith(" " + nq) ? 0
        : toks.every((t) => nn.includes(" " + t)) ? 1
        : (it.c.s.startsWith(nq.replace(/ /g, "")) || U.norm(it.c.m).startsWith(nq)) ? 2
        : toks.every((t) => nn.includes(t)) ? 3 : 4;
      res.push({ c: it.c, score });
    }
    res.sort((a, b) => a.score - b.score || a.c.n.localeCompare(b.c.n));
    return res.slice(0, limit).map((r) => r.c);
  }
}

/* ---------------------------------------------------------
   Tableau de bord
   --------------------------------------------------------- */
const Stats = {
  calc(engagements, today = U.todayISO()) {
    const s = { enCours: 0, resteEnCours: 0, retard: 0, montantRetard: 0, jour: 0, montantJour: 0, semaine: 0, montantSemaine: 0,
                echues: 0, tenues: 0, recupere: 0, guichet: 0, soldes: 0, pen: { n: 0, payees: 0, montantPaye: 0, montantAttente: 0 }, nonTenus: 0, parAgent: {}, crees7j: 0 };
    for (const e of engagements) {
      if (e.statut === STATUT.ANNULE) continue;
      const ag = (s.parAgent[e.creePar?.nom || "?"] ||= { crees: 0, soldes: 0, nonTenus: 0, recupere: 0 });
      ag.crees++;
      if (U.diffDays(U.todayISO(new Date(e.creeLe)), today) < 7) s.crees7j++;
      if (e.statut === STATUT.SOLDE) { s.soldes++; ag.soldes++; }
      s.guichet += e.verseGuichet || 0; ag.recupere += e.verseGuichet || 0;
      if (e.penalite) {
        s.pen.n++;
        if (e.penalite.payee) { s.pen.payees++; s.pen.montantPaye += e.penalite.montant; }
        else s.pen.montantAttente += e.penalite.montant;
      }
      if (e.statut === STATUT.NON_TENU) { s.nonTenus++; ag.nonTenus++; }
      for (const t of e.tranches) {
        if (t.statut === "paye") { s.recupere += t.montant; ag.recupere += t.montant; s.echues++; s.tenues++; }
        else { s.recupere += t.verse || 0; ag.recupere += t.verse || 0; if (t.date < today) s.echues++; }
      }
      if (e.statut === STATUT.EN_COURS) {
        s.enCours++; s.resteEnCours += EngagementRules.reste(e);
        const b = EngagementRules.bucket(e, today); const m = EngagementRules.du(EngagementRules.focus(e));
        if (b === "retard") { s.retard++; s.montantRetard += m; }
        if (b === "jour") { s.jour++; s.montantJour += m; }
        if (b === "jour" || b === "rappel" || b === "semaine") s.montantSemaine += m;
      }
    }
    s.total = s.recupere + s.guichet;
    s.taux = s.echues ? Math.round((100 * s.tenues) / s.echues) : null;
    return s;
  },
  /** Fiabilité d'un client d'après ses engagements passés. */
  fiabilite(engagementsClient) {
    const fini = engagementsClient.filter((e) => e.statut === STATUT.SOLDE || e.statut === STATUT.NON_TENU);
    const tenus = fini.filter((e) => e.statut === STATUT.SOLDE).length;
    const reports = engagementsClient.reduce((n, e) => n + EngagementRules.nbReports(e), 0);
    return { total: fini.length, tenus, reports };
  }
};

/* ---------------------------------------------------------
   Export Excel du suivi (pour le chef ou le laptop)
   --------------------------------------------------------- */
const ExportService = {
  async exporter(engagements) {
    await U.loadScript(ImportService.XLSX_URL);
    const rows = [];
    for (const e of engagements) {
      e.tranches.forEach((t, i) => rows.push({
        "Contrat": e.s, "Client": e.n, "Téléphone": U.phoneDisplay(e.p), "Créé le": U.fmtDateLong(U.todayISO(new Date(e.creeLe))),
        "Par": e.creePar?.nom || "", "Dette au départ": e.detteInitiale, "Versé au guichet": e.verseGuichet || 0,
        "Tranche": `${i + 1}/${e.tranches.length}`, "Date promise": U.fmtDateLong(t.date),
        "Montant à verser": t.statut === "paye" ? t.montant : EngagementRules.du(t), "Déjà versé sur la tranche": t.statut === "paye" ? t.montant : t.verse || 0,
        "État tranche": t.statut === "paye" ? (t.source === "auto" ? "Payée (fichier)" : "Payée (manuel)") : t.date < U.todayISO() ? "En retard" : "À venir",
        "Reports": (t.reports || []).length, "Statut engagement": LIBELLE_STATUT[e.statut] || e.statut,
        "Volet": Volet.LIBELLES[Volet.deEngagement(e)] || "", "Pénalité": e.penalite ? `${PENALITES[e.penalite.type]?.label || ""} ${e.penalite.montant}` : "", "Pénalité payée": e.penalite ? (e.penalite.payee ? "Oui" : "Non") : "",
        "Relances": (e.relances || []).length, "Dette actuelle": e.detteActuelle ?? "", "Note": e.note || ""
      }));
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    ws["!cols"] = Object.keys(rows[0] || { a: 1 }).map((k) => ({ wch: Math.max(12, k.length + 2) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Engagements");
    XLSX.writeFile(wb, `Engagements ${U.fmtDateLong(U.todayISO()).replace(/\//g, "-")}.xlsx`);
  },
  /** Rapport détaillé : une feuille par partie. */
  async exporterRapport(r, titre) {
    await U.loadScript(ImportService.XLSX_URL);
    const wb = XLSX.utils.book_new();
    const feuille = (nom, rows) => {
      const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ "Information": "Rien sur cette période" }]);
      ws["!cols"] = Object.keys(rows[0] || { Information: 1 }).map((k) => ({ wch: Math.max(12, k.length + 2) }));
      XLSX.utils.book_append_sheet(wb, ws, nom);
    };
    feuille("Encaissements", r.encaissements.lignes.map((l) => ({ "Date": U.fmtDateLong(l.date), "Contrat": l.s, "Client": l.n, "Nature": l.nature, "Montant": l.montant, "Par": l.par })));
    feuille("Montants épongés", r.eponges.lignes.map((l) => ({ "Soldé le": U.fmtDateLong(l.date), "Contrat": l.s, "Client": l.n, "Montant épongé": l.montant, "Noté par": l.par })));
    feuille("Relances par agent", r.relances.map((a) => ({ "Agent": a.nom, "Relances": a.total, "Clients relancés": a.clients, "WhatsApp": a.whatsapp, "SMS": a.sms, "Appels": a.appel, "Visites": a.visite, "Encaissé après relance": a.encaisse })));
    feuille("Relancés et enregistrés", r.groupes.map((g) => ({ "Groupe": g.libelle, "Engagements": g.n, "Promis": g.promis, "Encaissé": g.encaisse, "Promesses tenues (%)": g.taux ?? "", "Encaissé moyen par client": g.moyenne })));
    if (r.reference) feuille("Base de référence", r.reference.groupes.map((g) => ({ "Clients": g.libelle, "Nombre": g.n, "Dette à la référence": g.montantRef, "Récupéré depuis": g.recupere, "Récupéré (%)": g.taux ?? "", "Clients soldés": g.soldes })));
    XLSX.writeFile(wb, `Rapport Engage ${titre.replace(/[\\/:*?"<>|]/g, "-")}.xlsx`);
  }
};

/* ---------------------------------------------------------
   v1.5 — relance en série, résumé du matin, résultats
   --------------------------------------------------------- */
const Serie = {
  ORDRE: { retard: 0, jour: 1, rappel: 2 },
  /**
   * File de la relance en série : clients en retard, échéance aujourd'hui, rappel J-2,
   * avec un numéro valide. Par défaut, on saute ceux déjà relancés aujourd'hui.
   */
  file(engagements, today = U.todayISO(), { inclureDejaRelances = false } = {}) {
    const out = [];
    for (const e of engagements) {
      const b = EngagementRules.bucket(e, today);
      if (!(b in this.ORDRE) || !U.phone(e.p)) continue;
      if (!inclureDejaRelances && EngagementRules.relancesDuJour(e, today).length) continue;
      out.push({ id: e.id, b });
    }
    const date = (id) => EngagementRules.focus(engagements.find((x) => x.id === id)).date;
    return out.sort((a, b) => this.ORDRE[a.b] - this.ORDRE[b.b] || date(a.id).localeCompare(date(b.id))).map((x) => x.id);
  }
};

/** Résumé envoyé chaque matin en notification (même calcul dans l'appli et dans la tâche GitHub). */
const Digest = {
  calc(engagements, today = U.todayISO()) {
    const d = { retard: 0, jour: 0, rappel: 0, demain: 0, montantJour: 0, montantDemain: 0, nonTenusHier: [], sansNumero: 0 };
    const hier = U.addDays(today, -1), demain = U.addDays(today, 1);
    for (const e of engagements) {
      if (e.statut !== STATUT.EN_COURS) continue;
      const t = EngagementRules.focus(e); if (!t) continue;
      const b = EngagementRules.bucket(e, today);
      if (b === "retard") d.retard++;
      if (b === "jour") { d.jour++; d.montantJour += EngagementRules.du(t); }
      if (b === "rappel") d.rappel++;
      if (t.date === demain) { d.demain++; d.montantDemain += EngagementRules.du(t); }
      if (t.date === hier) d.nonTenusHier.push({ id: e.id, s: e.s, n: e.n, montant: EngagementRules.du(t) });
      if ((b === "retard" || b === "jour" || b === "rappel") && !U.phone(e.p)) d.sansNumero++;
    }
    d.relances = d.retard + d.jour + d.rappel;
    return d;
  },
  /** Textes des notifications : { agent, admin|null } */
  textes(d) {
    const pl = (n, s, p) => `${n} ${n > 1 ? p : s}`;
    const morceaux = [];
    if (d.retard) morceaux.push(pl(d.retard, "en retard", "en retard"));
    if (d.jour) morceaux.push(`${d.jour} aujourd'hui (${U.money(d.montantJour)})`);
    if (d.rappel) morceaux.push(pl(d.rappel, "rappel avant échéance", "rappels avant échéance"));
    const agent = d.relances || d.demain ? {
      title: d.relances ? `${pl(d.relances, "relance", "relances")} aujourd'hui` : "Aucune relance aujourd'hui",
      body: [morceaux.join(", "), d.demain ? `Demain : ${pl(d.demain, "échéance", "échéances")} (${U.money(d.montantDemain)})` : ""].filter(Boolean).join(". ")
        + ". Appuyez pour ouvrir la liste."
    } : null;
    const n = d.nonTenusHier.length;
    const admin = n ? {
      title: `${pl(n, "promesse non tenue", "promesses non tenues")} hier`,
      body: d.nonTenusHier.slice(0, 3).map((x) => U.title(x.n)).join(", ") + (n > 3 ? ` et ${n - 3} autre(s)` : "")
        + " : à traiter en coupure si rien n'est arrivé."
    } : null;
    return { agent, admin };
  }
};

/** Résultats pour la hiérarchie : ce qui est récupéré, par semaine et par mois. */
const Resultats = {
  /** Lundi de la semaine d'une date. */
  lundi(iso) { const d = U.parseISO(iso); return U.addDays(iso, -((d.getDay() + 6) % 7)); },
  calc(engagements, today = U.todayISO(), nbSemaines = 8) {
    const mois = today.slice(0, 7);
    const debut = U.addDays(this.lundi(today), -7 * (nbSemaines - 1));
    const semaines = Array.from({ length: nbSemaines }, (_, i) => ({ du: U.addDays(debut, 7 * i), montant: 0 }));
    const r = { mois: 0, moisGuichet: 0, soldes: 0, nonTenus: 0, semaines, tranchesATemps: 0, tranchesPayees: 0 };
    const ajouter = (iso, m) => {
      if (!iso || !m) return;
      if (iso.slice(0, 7) === mois) r.mois += m;
      const i = Math.floor(U.diffDays(debut, iso) / 7);
      if (i >= 0 && i < nbSemaines) semaines[i].montant += m;
    };
    for (const e of engagements) {
      if (e.statut === STATUT.ANNULE) continue;
      const cree = e.creeLe ? U.todayISO(new Date(e.creeLe)) : "";
      if (e.verseGuichet) { ajouter(cree, e.verseGuichet); if (cree.slice(0, 7) === mois) r.moisGuichet += e.verseGuichet; }
      for (const t of e.tranches || []) {
        let acomptes = 0;
        for (const a of t.acomptes || []) { acomptes += a.montant; ajouter(U.todayISO(new Date(a.le)), a.montant); }
        if (t.statut !== "paye") continue;
        const le = t.payeLe ? U.todayISO(new Date(t.payeLe)) : t.date;
        ajouter(le, t.montant - acomptes);
        r.tranchesPayees++;
        if (le <= t.date) r.tranchesATemps++;
      }
      if (e.statut === STATUT.SOLDE) r.soldes++;
      if (e.statut === STATUT.NON_TENU) r.nonTenus++;
    }
    const fini = r.soldes + r.nonTenus;
    r.tauxTenus = fini ? Math.round((100 * r.soldes) / fini) : null;
    r.tauxATemps = r.tranchesPayees ? Math.round((100 * r.tranchesATemps) / r.tranchesPayees) : null;
    r.max = Math.max(1, ...semaines.map((s) => s.montant));
    return r;
  }
};

/** Recherche exacte d'un client par numéro de contrat (saisie au guichet). */
ClientSearch.prototype.parContrat = function (q) {
  const d = String(q || "").replace(/\D/g, "");
  if (!d) return { exact: null, debut: [] };
  const exact = this.items.find((it) => it.c.s === d)?.c || null;
  const debut = this.items.filter((it) => it.c.s.startsWith(d)).slice(0, 30).map((it) => it.c);
  return { exact, debut };
};


/* ---------------------------------------------------------
   v1.6 — volets (Tout, Conso, Fraude)
   --------------------------------------------------------- */
const Volet = {
  LISTE: ["tout", "conso", "fraude"],
  LIBELLES: { tout: "Tout", conso: "Conso", fraude: "Fraude", mixte: "Conso et fraude" },
  /** Type d'une facture : « fraude » si TYPE_FACT contient FRAU, sinon « conso » (vide ou inconnu compris). */
  typeFacture(f) {
    const t = Array.isArray(f) ? f[5] : f && f.t;
    return /FRAU/i.test(String(t || "")) ? "fraude" : "conso";
  },
  /** Le client réduit aux factures d'un volet (dette, nombre de factures, échéance recalculés), ou null. */
  client(c, v) {
    if (!c || !v || v === "tout" || v === "mixte") return c || null;
    if (!Array.isArray(c.i) || !c.i.length) return v === "conso" ? c : null; // fichier sans détail : tout est de la conso
    const i = c.i.filter((f) => this.typeFacture(f) === v);
    if (!i.length) return null;
    return { ...c, i, a: i.reduce((s, f) => s + (Number(f[1]) || 0), 0), f: i.length, d: i.reduce((m, f) => (f[2] > m ? f[2] : m), "") };
  },
  /** Dette conso et dette fraude d'un client. */
  repartition(c) {
    const r = { conso: 0, fraude: 0 };
    if (!c) return r;
    if (!Array.isArray(c.i) || !c.i.length) { r.conso = c.a || 0; return r; }
    for (const f of c.i) r[this.typeFacture(f)] += Number(f[1]) || 0;
    return r;
  },
  /** Volet d'une liste de factures d'engagement ({n, a, t}). */
  deFactures(factures) {
    const types = new Set((factures || []).filter((f) => f && f.t).map((f) => (/FRAU/i.test(f.t) || f.t === "fraude" ? "fraude" : "conso")));
    return types.size === 2 ? "mixte" : types.size === 1 ? [...types][0] : "";
  },
  /** Volet d'un engagement. Les anciens engagements (sans volet) sont retrouvés par leurs factures, sinon « conso ». */
  deEngagement(e, c) {
    if (!e) return "conso";
    if (e.volet) return e.volet;
    const v = this.deFactures(e.factures);
    if (v) return v;
    if (c && Array.isArray(c.i) && Array.isArray(e.factures) && e.factures.length) {
      const types = new Map(c.i.map((f) => [String(f[0]), this.typeFacture(f)]));
      const vus = new Set(e.factures.map((f) => types.get(String(Array.isArray(f) ? f[0] : f.n))).filter(Boolean));
      if (vus.size === 2) return "mixte";
      if (vus.size === 1) return [...vus][0];
    }
    return "conso";
  },
  /** L'engagement fait-il partie du volet choisi ? En « Tout », tout est gardé. */
  garde(e, v, c) {
    return !v || v === "tout" || this.deEngagement(e, c) === v;
  }
};

/* ---------------------------------------------------------
   v1.6 — encaissements datés d'un engagement
   --------------------------------------------------------- */
EngagementRules.encaissements = function (e) {
  const out = [];
  if (!e || e.statut === STATUT.ANNULE) return out;
  const nom = (p) => (p && typeof p === "object" ? p.nom : p) || "";
  const jour = (iso) => (iso ? U.todayISO(new Date(iso)) : "");
  if (e.verseGuichet) out.push({ date: jour(e.creeLe), montant: e.verseGuichet, nature: "Versé au guichet", par: nom(e.creePar) });
  (e.tranches || []).forEach((t) => {
    let acomptes = 0;
    for (const a of t.acomptes || []) {
      acomptes += a.montant;
      if (a.montant) out.push({ date: jour(a.le), montant: a.montant, nature: "Acompte vu dans le fichier", par: "" });
    }
    if (t.statut === "paye" && t.montant - acomptes) {
      out.push({ date: t.payeLe ? jour(t.payeLe) : t.date, montant: t.montant - acomptes,
                 nature: t.source === "auto" ? "Tranche payée (vue dans le fichier)" : "Tranche payée (notée à la main)", par: t.source === "auto" ? "" : nom(t.par) });
    }
  });
  for (const x of e.plus || []) if (x.montant) out.push({ date: jour(x.le), montant: x.montant, nature: "Versé en plus de la promesse", par: "" });
  if (e.penalite && e.penalite.payee) out.push({ date: jour(e.penalite.payeeLe) || jour(e.creeLe), montant: e.penalite.montant, nature: "Pénalité", par: nom(e.penalite.par) });
  return out.map((l) => ({ ...l, s: e.s, n: e.n, id: e.id }));
};
/** Date à laquelle l'engagement a été soldé (dernier paiement). */
EngagementRules.soldeLe = function (e) {
  if (e.statut !== STATUT.SOLDE) return "";
  const dates = (e.tranches || []).map((t) => (t.payeLe ? U.todayISO(new Date(t.payeLe)) : t.date)).filter(Boolean).sort();
  return dates[dates.length - 1] || (e.majLe ? U.todayISO(new Date(e.majLe)) : "");
};

/* ---------------------------------------------------------
   v1.6 — engagements tenus dont le client doit encore des factures
   --------------------------------------------------------- */
const ResteDu = {
  /** Le dernier engagement d'un client est soldé, rien n'est en cours, et le fichier montre encore une dette. */
  pour(e, engagementsClient, c, volet = "tout") {
    if (!e || e.statut !== STATUT.SOLDE || !c) return 0;
    if (engagementsClient.some((x) => x.statut === STATUT.EN_COURS || x.statut === STATUT.NON_TENU)) return 0;
    const v = volet !== "tout" ? volet : e.volet === "conso" || e.volet === "fraude" ? e.volet : "tout";
    const cv = Volet.client(c, v);
    return cv ? cv.a : 0;
  }
};

/* ---------------------------------------------------------
   v1.6 — base de référence (activée à la main par l'administrateur)
   --------------------------------------------------------- */
const Reference = {
  /** Lignes compactes : [contrat, nom, dette, [[n° facture, montant, type], ...]] */
  construire(clients) {
    return clients.map((c) => [c.s, c.n, c.a, Array.isArray(c.i) ? c.i.map((f) => [String(f[0]), Number(f[1]) || 0, this._t(f)]) : []]);
  },
  _t(f) { return Volet.typeFacture(f) === "fraude" ? "F" : "C"; },
  resume(rows) {
    const r = { count: rows.length, montant: 0, montantConso: 0, montantFraude: 0 };
    for (const [, , a, fs] of rows) {
      r.montant += a;
      if (fs.length) for (const f of fs) r[f[2] === "F" ? "montantFraude" : "montantConso"] += f[1];
      else r.montantConso += a;
    }
    return r;
  },
  /** Une ligne de référence réduite à un volet : { s, n, a, fs } ou null. */
  _ligne(row, v) {
    const [s, n, a, fs] = row;
    if (!v || v === "tout") return { s, n, a, fs };
    if (!fs.length) return v === "conso" ? { s, n, a, fs } : null;
    const k = v === "fraude" ? "F" : "C";
    const g = fs.filter((f) => f[2] === k);
    return g.length ? { s, n, a: g.reduce((x, f) => x + f[1], 0), fs: g } : null;
  },
  /**
   * Compare la référence au fichier actuel :
   * - récupéré = ce qui a disparu ou baissé sur les factures de la référence (une nouvelle facture ne compte pas) ;
   * - les clients sont rangés en trois groupes : avec engagement relancé, avec engagement sans relance, sans engagement.
   */
  comparer(ref, clients, engagements, volet = "tout") {
    if (!ref || !Array.isArray(ref.rows)) return null;
    const N = new Map((clients || []).map((c) => [c.s, Volet.client(c, volet)]));
    const depuis = ref.le || "";
    const engParContrat = new Map();
    for (const e of engagements || []) {
      if (e.statut === STATUT.ANNULE || (e.creeLe || "") < depuis) continue;
      (engParContrat.get(e.s) || engParContrat.set(e.s, []).get(e.s)).push(e);
    }
    const G = {
      relance: { cle: "relance", libelle: "Avec engagement, relancés", n: 0, montantRef: 0, recupere: 0, soldes: 0 },
      sansRelance: { cle: "sansRelance", libelle: "Avec engagement, pas encore relancés", n: 0, montantRef: 0, recupere: 0, soldes: 0 },
      sansEngagement: { cle: "sansEngagement", libelle: "Sans engagement", n: 0, montantRef: 0, recupere: 0, soldes: 0 }
    };
    const total = { n: 0, montantRef: 0, recupere: 0, soldes: 0, resteAujourdhui: 0 };
    const vus = new Set();
    for (const row of ref.rows) {
      const l = this._ligne(row, volet);
      if (!l) continue;
      vus.add(l.s);
      const c = N.get(l.s) || null;
      let rec;
      if (!c) rec = l.a;
      else if (l.fs.length && Array.isArray(c.i)) {
        const now = new Map(c.i.map((f) => [String(f[0]), Number(f[1]) || 0]));
        rec = l.fs.reduce((x, f) => x + Math.max(0, f[1] - (now.has(f[0]) ? now.get(f[0]) : 0)), 0);
      } else rec = Math.max(0, l.a - c.a);
      const engs = engParContrat.get(l.s) || [];
      const relance = engs.some((e) => (e.relances || []).some((r) => r.msg !== "confirmation"));
      const g = engs.length ? (relance ? G.relance : G.sansRelance) : G.sansEngagement;
      const solde = rec >= l.a && l.a > 0;
      for (const x of [g, total]) { x.n++; x.montantRef += l.a; x.recupere += rec; if (solde) x.soldes++; }
      total.resteAujourdhui += l.a - rec;
    }
    const nouveaux = { n: 0, montant: 0 };
    for (const [s, c] of N) if (c && !vus.has(s)) { nouveaux.n++; nouveaux.montant += c.a; }
    const taux = (x) => (x.montantRef ? Math.round((100 * x.recupere) / x.montantRef) : null);
    const groupes = Object.values(G).map((g) => ({ ...g, taux: taux(g) }));
    return { le: ref.le, par: ref.par, fichier: ref.fichier, volet, total: { ...total, taux: taux(total) }, groupes, nouveaux };
  }
};

/* ---------------------------------------------------------
   v1.6 — rapport détaillé
   --------------------------------------------------------- */
const Rapport = {
  PERIODES: { jour: "Aujourd'hui", semaine: "7 derniers jours", mois: "Ce mois", reference: "Depuis la référence", tout: "Depuis le début" },
  periode(code, today = U.todayISO(), refLe = "") {
    if (code === "jour") return { du: today, au: today };
    if (code === "semaine") return { du: U.addDays(today, -6), au: today };
    if (code === "mois") return { du: today.slice(0, 8) + "01", au: today };
    if (code === "reference" && refLe) return { du: U.todayISO(new Date(refLe)), au: today };
    return { du: "", au: today };
  },
  /**
   * engagements : déjà filtrés sur le volet choisi.
   * Encaissé après relance : chaque encaissement est attribué au dernier agent qui a relancé
   * le client avant ce paiement (relances WhatsApp, SMS, appel ou visite ; la confirmation ne compte pas).
   */
  calc(engagements, { du = "", au = U.todayISO() } = {}) {
    const dans = (d) => !!d && (!du || d >= du) && d <= au;
    const jour = (iso) => (iso ? U.todayISO(new Date(iso)) : "");
    const r = {
      du, au,
      encaissements: { total: 0, guichet: 0, tranches: 0, penalites: 0, plus: 0, lignes: [], parJour: [] },
      eponges: { total: 0, n: 0, lignes: [] },
      relances: [], groupes: []
    };
    const parJour = new Map();
    const agents = new Map();
    const agent = (nom) => agents.get(nom) || agents.set(nom, { nom, total: 0, clients: new Set(), whatsapp: 0, sms: 0, appel: 0, visite: 0, encaisse: 0 }).get(nom);
    const groupes = {
      relances: { libelle: "Clients relancés", n: 0, promis: 0, encaisse: 0, soldes: 0, nonTenus: 0 },
      sansRelance: { libelle: "Enregistrés, jamais relancés", n: 0, promis: 0, encaisse: 0, soldes: 0, nonTenus: 0 }
    };
    for (const e of engagements) {
      if (e.statut === STATUT.ANNULE) continue;
      const rel = (e.relances || []).filter((x) => x.msg !== "confirmation").slice().sort((a, b) => String(a.le).localeCompare(String(b.le)));
      for (const x of rel) {
        if (!dans(jour(x.le))) continue;
        const a = agent(x.par || "?");
        a.total++; a.clients.add(e.s);
        const k = x.type === "sms" ? "sms" : x.type === "appel" ? "appel" : x.type === "visite" ? "visite" : "whatsapp";
        a[k]++;
      }
      let encE = 0;
      for (const l of EngagementRules.encaissements(e)) {
        if (!dans(l.date)) continue;
        r.encaissements.lignes.push(l);
        r.encaissements.total += l.montant; encE += l.montant;
        const k = l.nature === "Versé au guichet" ? "guichet" : l.nature === "Pénalité" ? "penalites" : l.nature === "Versé en plus de la promesse" ? "plus" : "tranches";
        r.encaissements[k] += l.montant;
        parJour.set(l.date, (parJour.get(l.date) || 0) + l.montant);
        if (l.nature !== "Versé au guichet") {
          const avant = rel.filter((x) => jour(x.le) <= l.date);
          if (avant.length) agent(avant[avant.length - 1].par || "?").encaisse += l.montant;
        }
      }
      const s = EngagementRules.soldeLe(e);
      if (s && dans(s)) {
        const m = EngagementRules.encaissements(e).reduce((x, l) => x + l.montant, 0);
        r.eponges.total += m; r.eponges.n++;
        r.eponges.lignes.push({ date: s, s: e.s, n: e.n, montant: m, par: e.creePar?.nom || "" });
      }
      const creeLe = jour(e.creeLe);
      if (creeLe && creeLe <= au && (dans(creeLe) || encE || (e.statut === STATUT.EN_COURS))) {
        const g = rel.length ? groupes.relances : groupes.sansRelance;
        g.n++;
        g.promis += (e.verseGuichet || 0) + (e.tranches || []).reduce((x, t) => x + t.montant, 0);
        g.encaisse += encE;
        if (e.statut === STATUT.SOLDE) g.soldes++;
        if (e.statut === STATUT.NON_TENU) g.nonTenus++;
      }
    }
    r.encaissements.lignes.sort((a, b) => b.date.localeCompare(a.date));
    r.encaissements.parJour = [...parJour.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([date, montant]) => ({ date, montant }));
    r.eponges.lignes.sort((a, b) => b.date.localeCompare(a.date));
    r.relances = [...agents.values()].map((a) => ({ ...a, clients: a.clients.size })).sort((a, b) => b.encaisse - a.encaisse || b.total - a.total);
    r.groupes = Object.values(groupes).map((g) => {
      const fini = g.soldes + g.nonTenus;
      return { ...g, taux: fini ? Math.round((100 * g.soldes) / fini) : null, moyenne: g.n ? Math.round(g.encaisse / g.n) : 0 };
    });
    const tous = r.groupes.reduce((x, g) => ({ n: x.n + g.n, promis: x.promis + g.promis, encaisse: x.encaisse + g.encaisse, soldes: x.soldes + g.soldes, nonTenus: x.nonTenus + g.nonTenus }), { n: 0, promis: 0, encaisse: 0, soldes: 0, nonTenus: 0 });
    const fini = tous.soldes + tous.nonTenus;
    r.groupes.push({ libelle: "Tous les clients enregistrés", ...tous, taux: fini ? Math.round((100 * tous.soldes) / fini) : null, moyenne: tous.n ? Math.round(tous.encaisse / tous.n) : 0 });
    return r;
  },
  /** Texte court à partager (WhatsApp). */
  texte(r, titre, agence = "") {
    const L = [`Engagé ${agence ? "· " + agence + " " : ""}· Rapport ${titre}`];
    L.push(`Encaissé : ${U.money(r.encaissements.total)} (guichet ${U.money(r.encaissements.guichet)}, tranches ${U.money(r.encaissements.tranches + r.encaissements.plus)}, pénalités ${U.money(r.encaissements.penalites)})`);
    L.push(`Montants épongés : ${U.money(r.eponges.total)} sur ${r.eponges.n} engagement(s) soldé(s)`);
    for (const a of r.relances.slice(0, 6)) L.push(`${a.nom} : ${a.total} relance(s), ${a.clients} client(s), ${U.money(a.encaisse)} encaissé après relance`);
    for (const g of r.groupes) L.push(`${g.libelle} : ${g.n}, encaissé ${U.money(g.encaisse)}${g.taux != null ? `, ${g.taux} % de promesses tenues` : ""}`);
    if (r.reference) L.push(`Depuis la référence du ${U.fmtDateLong(U.todayISO(new Date(r.reference.le)))} : ${U.money(r.reference.total.recupere)} récupéré sur ${U.money(r.reference.total.montantRef)}${r.reference.total.taux != null ? ` (${r.reference.total.taux} %)` : ""}`);
    return L.join("\n");
  }
};
