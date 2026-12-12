/* =========================================================
   Engagé — règles métier
   EngagementRules : état des tranches, priorités, actions
   ImportService   : lecture du fichier Excel + mise à jour auto
   Messages        : textes WhatsApp
   Stats / Search  : tableau de bord, recherche de clients
   ========================================================= */

const STATUT = { EN_COURS: "en_cours", SOLDE: "solde", NON_TENU: "non_tenu", ANNULE: "annule" };
/** Pénalités de fraude selon le type de compteur. */
const PENALITES = { mono: { label: "Monophasé", montant: 4174 }, tri: { label: "Triphasé", montant: 5366 } };
const LIBELLE_STATUT = { en_cours: "En cours", solde: "Soldé", non_tenu: "Non tenu (coupure)", annule: "Annulé" };

const EngagementRules = {
  /** Première tranche encore à payer (celle qu'on surveille). */
  focus(e) {
    return (e.tranches || []).find((t) => t.statut !== "paye") || null;
  },
  reste(e) {
    return (e.tranches || []).filter((t) => t.statut !== "paye").reduce((s, t) => s + t.montant, 0);
  },
  paye(e) {
    return (e.tranches || []).filter((t) => t.statut === "paye").reduce((s, t) => s + t.montant, 0);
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
    const pen = e.penalite && e.penalite.payee ? e.penalite.montant : 0; // pénalité de fraude payée (hors factures)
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
      const c = N.get(e.s);
      let change = false;
      const payer = (t) => { t.statut = "paye"; t.payeLe = now; t.source = "auto"; change = true; };
      // Client saisi à la main et jamais vu dans le fichier : son absence ne prouve pas qu'il a payé
      if (!c && e.manuel && !e.vuDansFichier) continue;
      if (c && e.manuel && !e.vuDansFichier) { e.vuDansFichier = true; change = true; }
      const p = this.payeDepuisEngagement(e, c);
      if (e.payeDetecte !== p.total) { e.payeDetecte = p.total; e.methode = p.methode; change = true; }
      if (!c) {
        e.tranches.forEach((t) => t.statut !== "paye" && payer(t));
        if (e.detteActuelle !== 0) { e.detteActuelle = 0; change = true; }
      } else {
        const pourTranches = Math.max(0, p.total - (e.verseGuichet || 0)); // le versement du guichet n'est pas une tranche
        let cumul = 0;
        for (const t of e.tranches) {
          cumul += t.montant;
          if (t.statut !== "paye" && cumul <= pourTranches) payer(t);
        }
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
const Messages = {
  TYPES: { confirmation: "Confirmation", rappel: "Rappel (J-2)", jourj: "Jour J", retard: "Retard / coupure" },
  /** Choisit le bon message selon la situation du jour. */
  typePour(e, today = U.todayISO()) {
    const b = EngagementRules.bucket(e, today);
    return b === "retard" ? "retard" : b === "jour" ? "jourj" : "rappel";
  },
  texte(type, e, config) {
    const t = type === "confirmation" ? e.tranches[0] : EngagementRules.focus(e) || e.tranches[e.tranches.length - 1];
    const tpl = (config.templates || {})[type] || "";
    const ech = e.tranches.length > 1
      ? " Échéancier : " + e.tranches.map((x) => `${U.money(x.montant)} le ${U.fmtDateLong(x.date)}`).join(", ") + "."
      : "";
    const vars = {
      nom: U.title(e.n), montant: U.money(t.montant), date: U.fmtDateLong(t.date), contrat: e.s,
      agence: config.agence || "", echeancier: type === "confirmation" ? ech : "", reste: U.money(EngagementRules.reste(e))
    };
    return tpl.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)).replace(/\s+/g, " ").trim();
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
        else if (t.date < today) s.echues++;
      }
      if (e.statut === STATUT.EN_COURS) {
        s.enCours++; s.resteEnCours += EngagementRules.reste(e);
        const b = EngagementRules.bucket(e, today); const m = EngagementRules.focus(e)?.montant || 0;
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
        "Tranche": `${i + 1}/${e.tranches.length}`, "Date promise": U.fmtDateLong(t.date), "Montant promis": t.montant,
        "État tranche": t.statut === "paye" ? (t.source === "auto" ? "Payée (fichier)" : "Payée (manuel)") : t.date < U.todayISO() ? "En retard" : "À venir",
        "Reports": (t.reports || []).length, "Statut engagement": LIBELLE_STATUT[e.statut] || e.statut,
        "Pénalité fraude": e.penalite ? `${PENALITES[e.penalite.type]?.label || ""} ${e.penalite.montant}` : "", "Pénalité payée": e.penalite ? (e.penalite.payee ? "Oui" : "Non") : "",
        "Relances": (e.relances || []).length, "Dette actuelle": e.detteActuelle ?? "", "Note": e.note || ""
      }));
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    ws["!cols"] = Object.keys(rows[0] || { a: 1 }).map((k) => ({ wch: Math.max(12, k.length + 2) }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Engagements");
    XLSX.writeFile(wb, `Engagements ${U.fmtDateLong(U.todayISO()).replace(/\//g, "-")}.xlsx`);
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
      if (b === "jour") { d.jour++; d.montantJour += t.montant; }
      if (b === "rappel") d.rappel++;
      if (t.date === demain) { d.demain++; d.montantDemain += t.montant; }
      if (t.date === hier) d.nonTenusHier.push({ id: e.id, s: e.s, n: e.n, montant: t.montant });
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
        if (t.statut !== "paye") continue;
        const le = t.payeLe ? U.todayISO(new Date(t.payeLe)) : t.date;
        ajouter(le, t.montant);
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
