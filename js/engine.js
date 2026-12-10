/* =========================================================
   Engagé — règles métier
   EngagementRules : état des tranches, priorités, actions
   ImportService   : lecture du fichier Excel + mise à jour auto
   Messages        : textes WhatsApp
   Stats / Search  : tableau de bord, recherche de clients
   ========================================================= */

const STATUT = { EN_COURS: "en_cours", SOLDE: "solde", NON_TENU: "non_tenu", ANNULE: "annule" };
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
  // Colonnes du modèle « actual unpaid csc Eseka » (le nom doit rester le même)
  COLONNES: [
    { key: "s", head: "SERVICE_NO", requis: true },
    { key: "n", head: "CUST_NAME", requis: true },
    { key: "a", head: "montant total impaye", requis: true },
    { key: "m", head: "METER_NUMBER" },
    { key: "p", head: "PHONE_NUMBER" },
    { key: "f", head: "nb factures impayees" },
    { key: "d", head: "date echeance la plus recente" },
    { key: "z", head: "zone" },
    { key: "g", head: "AGENCE" },
    { key: "mo", head: "MORATORIUM_STATUS" }
  ],

  async lire(file) {
    await U.loadScript(this.XLSX_URL);
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array", cellDates: true });
    const feuilles = [];
    for (const name of wb.SheetNames) {
      const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: "" });
      const res = this._analyser(rows);
      feuilles.push({ name, ...res });
    }
    return feuilles;
  },

  /** Repère la ligne d'en-tête, vérifie le modèle et convertit les lignes. */
  _analyser(rows) {
    const cible = this.COLONNES.map((c) => U.norm(c.head));
    let hi = -1, idx = null;
    for (let i = 0; i < Math.min(rows.length, 15); i++) {
      const h = rows[i].map(U.norm);
      const pos = cible.map((c) => h.indexOf(c));
      const req = this.COLONNES.filter((c, k) => c.requis && pos[k] >= 0).length;
      if (req === this.COLONNES.filter((c) => c.requis).length) { hi = i; idx = pos; break; }
    }
    if (hi < 0) {
      const manquantes = this.COLONNES.filter((c) => c.requis).map((c) => c.head);
      return { ok: false, manquantes, clients: [] };
    }
    const seen = new Map();
    for (let i = hi + 1; i < rows.length; i++) {
      const r = rows[i];
      const get = (k) => { const j = idx[this.COLONNES.findIndex((c) => c.key === k)]; return j >= 0 ? r[j] : ""; };
      const s = String(get("s") ?? "").trim();
      if (!s || !/\d/.test(s)) continue;
      const c = {
        s, n: String(get("n") || "").trim(), m: String(get("m") || "").trim(), p: U.phone(get("p")),
        a: Math.round(U.toNumber(get("a"))), f: U.toNumber(get("f")), d: this._date(get("d")),
        z: String(get("z") || "").trim(), g: String(get("g") || "").trim(), mo: String(get("mo") || "").trim()
      };
      if (seen.has(s)) { const o = seen.get(s); o.a += c.a; o.f += c.f; } else seen.set(s, c);
    }
    const manquantesOpt = this.COLONNES.filter((c, k) => !c.requis && idx[k] < 0).map((c) => c.head);
    return { ok: true, clients: [...seen.values()], manquantesOpt };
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
   * Met à jour les engagements en cours d'après le nouveau fichier :
   * - client absent du fichier  => tout est payé, engagement soldé
   * - dette qui a baissé        => les tranches couvertes sont marquées payées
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
      if (!c) {
        e.tranches.forEach((t) => t.statut !== "paye" && payer(t));
        if (e.detteActuelle !== 0) { e.detteActuelle = 0; change = true; }
      } else {
        const ref = (e.detteInitiale || 0) - (e.verseGuichet || 0); // dette attendue après le passage au guichet
        const verse = Math.max(0, ref - c.a);
        let cumul = 0;
        for (const t of e.tranches) {
          cumul += t.montant;
          if (t.statut !== "paye" && cumul <= verse) payer(t);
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
    this.items = clients.map((c) => ({ c, key: " " + U.norm(c.n) + " " + c.s + " " + U.norm(c.m) + " " + (c.p || "") }));
  }
  find(q, limit = 30) {
    const nq = U.norm(q);
    if (nq.length < 2) return [];
    const toks = nq.split(" ");
    const res = [];
    for (const it of this.items) {
      if (!toks.every((t) => it.key.includes(t))) continue;
      const nn = U.norm(it.c.n);
      const score = nn.startsWith(nq) ? 0 : (" " + nn).includes(" " + toks[0]) ? 1 : 2;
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
                echues: 0, tenues: 0, recupere: 0, soldes: 0, nonTenus: 0, parAgent: {}, crees7j: 0 };
    for (const e of engagements) {
      if (e.statut === STATUT.ANNULE) continue;
      const ag = (s.parAgent[e.creePar?.nom || "?"] ||= { crees: 0, soldes: 0, nonTenus: 0, recupere: 0 });
      ag.crees++;
      if (U.diffDays(U.todayISO(new Date(e.creeLe)), today) < 7) s.crees7j++;
      if (e.statut === STATUT.SOLDE) { s.soldes++; ag.soldes++; }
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
