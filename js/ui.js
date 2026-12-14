/* =========================================================
   Engagé — interface (une seule classe EngageApp)
   Les boutons portent data-act="nomAction" ; un seul écouteur
   de clic distribue vers la méthode act_nomAction().
   ========================================================= */
const ICON = {
  wa: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.9 11.9 0 0 0 4.6 4c1.7.7 2.3.8 3.2.7.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2l-.4-.2z"/></svg>',
  tel: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2z"/></svg>',
  more: '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  bell: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>',
  users: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg>',
  chart: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  gear: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  back: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="44" height="44" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>'
};

class EngageApp {
  constructor(store) {
    this.store = store;
    this.root = document.getElementById("app");
    const qp = new URLSearchParams(location.search);
    this.tab = ["relances", "clients", "bilan", "admin"].includes(qp.get("tab")) ? qp.get("tab") : "relances";
    this._neMode = localStorage.getItem("engage_neMode") || "contrat"; // saisie au guichet : par n° de contrat ou par nom
    this.query = "";
    this.bilanFiltre = "en_cours";
    this.bilanVue = "resume";      // Bilan : « resume » ou « rapport » (rapport détaillé)
    this.rapportPeriode = "mois";
    this.volet = Volet.LISTE.includes(localStorage.getItem("engage_volet")) ? localStorage.getItem("engage_volet") : "tout";
    this.today = U.todayISO();
    this._search = null;
  }

  /* ================= démarrage ================= */
  async start() {
    this.root.innerHTML = `<div class="splash"><div class="logo">E</div><p>Chargement…</p></div>`;
    try { await this.store.init(); }
    catch (e) { console.error(e); this.root.innerHTML = `<div class="splash"><p class="err">Engagé n'a pas pu démarrer. ${U.esc(U.messageErreur(e, ""))}</p><p>Vérifiez la connexion internet, puis rouvrez l'appli.</p><button class="btn primary" onclick="location.reload()">Réessayer</button></div>`; return; }
    document.addEventListener("click", (ev) => this._onClick(ev));
    this.store.on("engagements", () => this.refresh());
    this.store.on("clients", () => { this._search = null; this.refresh(); });
    this.store.on("config", () => {});
    this.store.on("drafts", () => this.refresh());
    this.store.on("reference", () => this.refresh());
    this.store.on("error", (e) => { console.error(e); this.toast("Synchronisation interrompue. " + U.messageErreur(e, "Les données seront mises à jour dès que possible."), "err"); });
    window.addEventListener("online", () => this._renderNet());
    window.addEventListener("offline", () => this._renderNet());
    setInterval(() => { const t = U.todayISO(); if (t !== this.today) { this.today = t; this.refresh(); } }, 60000);
    const u = await this.store.restoreSession();
    u ? this.renderMain() : this.renderLogin();
    if (u) this._rafraichirJeton();
  }
  /** Le jeton de notification peut changer : on le renouvelle sans rien demander si l'agent les a déjà activées. */
  _rafraichirJeton() {
    if (!this.store.notifPossible || Notification.permission !== "granted" || localStorage.getItem("engage_notif") !== "1") return;
    setTimeout(() => this.store.enableNotifications(this._vapid(), { demander: false }).catch(() => {}), 4000);
  }
  _vapid() { return this.store.config.vapidKey || ENGAGE_CONFIG.VAPID_KEY || ""; }

  _onClick(ev) {
    const el = ev.target.closest("[data-act]");
    if (!el) return;
    const fn = this["act_" + el.dataset.act];
    if (!fn) return;
    ev.preventDefault();
    // Une erreur dans un bouton ne doit jamais passer inaperçue ni bloquer l'appli.
    const echec = (e) => { console.error(e); this.toast(U.messageErreur(e), "err"); };
    try {
      const r = fn.call(this, el.dataset, el);
      if (r && typeof r.catch === "function") r.catch(echec);
    } catch (e) { echec(e); }
  }
  toast(msg, kind = "") {
    document.querySelectorAll(".toast").forEach((x) => x.remove());
    const t = document.createElement("div");
    t.className = "toast " + kind; t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.classList.add("on"), 10);
    setTimeout(() => { t.classList.remove("on"); setTimeout(() => t.remove(), 300); }, 3200);
  }

  /* ================= connexion ================= */
  renderLogin(mode = "login", msg = "") {
    const last = localStorage.getItem("engage_lastCode") || "";
    this.pin = "";
    if (mode === "setup") {
      this.root.innerHTML = `
      <div class="login">
        <div class="logo big">E</div>
        <h1>Bienvenue dans Engagé</h1>
        <p class="muted center">Première utilisation : créez le compte administrateur (code agent <b>${ENGAGE_CONFIG.ADMIN_CODE}</b>).</p>
        <label>Votre nom<input id="su-nom" autocomplete="name" placeholder="ex. Martial"></label>
        <label>Choisissez un PIN (4 à 6 chiffres)<input id="su-pin" type="password" inputmode="numeric" maxlength="6"></label>
        <label>Confirmez le PIN<input id="su-pin2" type="password" inputmode="numeric" maxlength="6"></label>
        <p class="err" id="su-err">${U.esc(msg)}</p>
        <button class="btn primary block" data-act="setup">Créer le compte</button>
        <button class="btn ghost block" data-act="toLogin">Retour</button>
      </div>`;
      return;
    }
    this.root.innerHTML = `
    <div class="login">
      <div class="logo big">E</div>
      <h1>Engagé</h1>
      <p class="muted center">Promesses de paiement · ${U.esc(this.store.config.agence || "")}</p>
      ${this.store.mode === "demo" ? `<p class="pill demo">Mode démo : données gardées sur cet appareil</p>` : ""}
      <label>Code agent<input id="lg-code" inputmode="numeric" maxlength="4" value="${U.esc(last)}" placeholder="ex. 01"></label>
      <div class="pin-dots" id="pin-dots">${"<span></span>".repeat(6)}</div>
      <p class="err" id="lg-err">${U.esc(msg)}</p>
      <div class="keypad">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-act="key" data-k="${n}">${n}</button>`).join("")}
        <button data-act="key" data-k="del" aria-label="Effacer">⌫</button>
        <button data-act="key" data-k="0">0</button>
        <button data-act="key" data-k="ok" class="ok" aria-label="Valider">OK</button>
      </div>
    </div>`;
    if (!last) setTimeout(() => document.getElementById("lg-code")?.focus(), 50);
  }
  act_key(d) {
    if (d.k === "del") this.pin = this.pin.slice(0, -1);
    else if (d.k === "ok") return this._doLogin();
    else if (this.pin.length < 6) this.pin += d.k;
    document.querySelectorAll("#pin-dots span").forEach((s, i) => s.classList.toggle("on", i < this.pin.length));
    document.getElementById("lg-err").textContent = "";
    if (this.pin.length === 6) this._doLogin();
  }
  async _doLogin() {
    const code = document.getElementById("lg-code").value.trim().padStart(2, "0");
    const err = document.getElementById("lg-err");
    if (this.pin.length < 4) { err.textContent = "Le PIN fait au moins 4 chiffres."; return; }
    err.textContent = "Connexion…";
    try {
      await this.store.login(code, this.pin);
      localStorage.setItem("engage_lastCode", code);
      this.renderMain();
      this._rafraichirJeton();
    } catch (e) {
      if ((e.code === "NO_ACCOUNT") || (e.code === "MAYBE_SETUP" && !(await this._adminExists()))) return this.renderLogin("setup");
      this.pin = "";
      document.querySelectorAll("#pin-dots span").forEach((s) => s.classList.remove("on"));
      err.textContent = U.messageErreur(e);
    }
  }
  async _adminExists() {
    if (this.store.mode === "demo") return this.store.hasAdmin();
    return localStorage.getItem("engage_adminSeen") === "1"; // en mode Firebase on propose la création, le serveur refusera s'il existe déjà
  }
  act_toLogin() { this.renderLogin(); }
  async act_setup() {
    const nom = document.getElementById("su-nom").value.trim();
    const p1 = document.getElementById("su-pin").value, p2 = document.getElementById("su-pin2").value;
    const err = document.getElementById("su-err");
    if (!nom) return (err.textContent = "Indiquez votre nom.");
    if (!/^\d{4,6}$/.test(p1)) return (err.textContent = "Le PIN doit faire 4 à 6 chiffres.");
    if (p1 !== p2) return (err.textContent = "Les deux PIN sont différents.");
    try {
      await this.store.setupAdmin(nom, p1);
      localStorage.setItem("engage_lastCode", ENGAGE_CONFIG.ADMIN_CODE);
      localStorage.setItem("engage_adminSeen", "1");
      this.renderMain();
      this.toast("Compte administrateur créé. Importez maintenant le fichier des impayés.");
      this.tab = "admin"; this.renderMain();
    } catch (e) { err.textContent = U.messageErreur(e); }
  }

  /* ================= structure principale ================= */
  renderMain() {
    const u = this.store.user;
    const tabs = [
      ["relances", "Relances", ICON.bell], ["clients", "Clients", ICON.users],
      ["bilan", "Bilan", ICON.chart], ...(this.store.isAdmin ? [["admin", "Admin", ICON.gear]] : [])
    ];
    this.root.innerHTML = `
      <header class="top">
        <div><div class="brand">Engagé</div><div class="sub">${U.esc(U.fmtDate(this.today).replace(/^./, (c) => c.toUpperCase()))}${this.store.mode === "demo" ? ' · <span class="demo-t">démo</span>' : ""}</div></div>
        <span id="net" class="net"></span>
        <button class="me" data-act="compte">${U.esc((u.nom || "?").slice(0, 1).toUpperCase())}<small>${U.esc(u.nom)}</small></button>
      </header>
      <main id="view"></main>
      <button class="fab" data-act="nouveau" aria-label="Nouvel engagement">${ICON.plus}<span>Engagement</span></button>
      <nav class="tabs">${tabs.map(([k, l, i]) => `<button data-act="tab" data-t="${k}" class="${this.tab === k ? "on" : ""}">${i}<span>${l}</span></button>`).join("")}</nav>
      <div id="sheet-root"></div>`;
    this._renderNet();
    this.renderView();
  }
  _renderNet() {
    const n = document.getElementById("net");
    if (!n) return;
    const on = navigator.onLine;
    n.className = "net " + (on ? "on" : "off");
    n.textContent = on ? (this.store.mode === "demo" ? "" : "● en ligne") : "● hors ligne";
  }
  act_tab(d) { this.tab = d.t; this.renderMain(); window.scrollTo(0, 0); }
  refresh() {
    if (!this.store.user || !document.getElementById("view")) return;
    if (this.tab === "clients") return this._renderClientResults();
    if (this.tab === "admin") return; // évite d'effacer un formulaire en cours
    this.renderView();
    if (this._openFiche) this._renderFiche(this._openFiche, true);
  }
  renderView() {
    const v = document.getElementById("view");
    if (!v) return;
    v.innerHTML = this["view_" + this.tab]();
    if (this.tab === "clients") this._bindClientSearch();
    if (this.tab === "admin") this._loadAdminAsync();
  }

  /* ================= onglet Relances ================= */
  _fileBanner() {
    const m = this.store.clientsMeta;
    if (!m) return `<div class="banner warn">Aucun fichier d'impayés importé. ${this.store.isAdmin ? '<a data-act="tab" data-t="admin">Importer maintenant</a>' : "Demandez à l'administrateur de l'importer."}</div>`;
    const age = U.diffDays(U.todayISO(new Date(m.importedAt)), this.today);
    if (age >= 1) return `<div class="banner warn">Fichier des impayés du ${U.fmtDate(U.todayISO(new Date(m.importedAt)))} : pas encore celui d'aujourd'hui. Vérifiez avant de relancer qu'un client n'a pas déjà payé.</div>`;
    return `<div class="banner ok">Fichier des impayés à jour (${U.fmtDateTime(m.importedAt)})</div>`;
  }
  view_relances() {
    const en = this._engs().filter((e) => e.statut === STATUT.EN_COURS);
    const g = { retard: [], jour: [], rappel: [], semaine: [] };
    en.forEach((e) => { const b = EngagementRules.bucket(e, this.today); if (g[b]) g[b].push(e); });
    const byDate = (a, b) => EngagementRules.focus(a).date.localeCompare(EngagementRules.focus(b).date);
    Object.values(g).forEach((l) => l.sort(byDate));
    const sec = (key, titre, aide, list, open = true) => list.length ? `
      <section class="grp ${key}">
        <h2><span class="dot"></span>${titre}<b>${list.length}</b><em>${U.money(list.reduce((s, e) => s + this._du(e), 0))}</em></h2>
        <p class="aide">${aide}</p>
        ${open ? list.map((e) => this._card(e, key)).join("") : `<details><summary>Voir les ${list.length}</summary>${list.map((e) => this._card(e, key)).join("")}</details>`}
      </section>` : "";
    const vide = !g.retard.length && !g.jour.length && !g.rappel.length;
    const file = Serie.file(this._engs(), this.today);
    const aRelancer = g.retard.length + g.jour.length + g.rappel.length;
    return `
      ${this._voletBar()}
      ${this._fileBanner()}
      ${this._notifBanner()}
      <div class="kpis">
        <div class="kpi retard"><b>${g.retard.length}</b><span>en retard</span></div>
        <div class="kpi jour"><b>${g.jour.length}</b><span>aujourd'hui</span></div>
        <div class="kpi rappel"><b>${g.rappel.length}</b><span>rappels J-2</span></div>
      </div>
      ${file.length ? `<button class="btn wa block big serie-btn" data-act="serie">${ICON.wa}<span>Relancer en série · ${file.length} client${file.length > 1 ? "s" : ""}</span></button>`
        : aRelancer ? `<p class="small ok-t center">✓ Tous les clients joignables ont été relancés aujourd'hui.</p>` : ""}
      ${this._draftsSection()}
      ${sec("retard", "En retard : priorité", "Engagement non honoré. Dernier appel, puis « Non tenu » pour envoyer en coupure.", g.retard)}
      ${sec("jour", "Échéance aujourd'hui", "Ces clients doivent venir payer aujourd'hui.", g.jour)}
      ${sec("rappel", "Rappel à envoyer (J-2)", "Échéance dans 1 ou 2 jours : envoyez le rappel.", g.rappel)}
      ${vide ? `<div class="empty"><div class="big-ico">✓</div><p>Rien d'urgent à relancer aujourd'hui.</p><button class="btn primary" data-act="nouveau">Noter un engagement</button></div>` : ""}
      ${sec("semaine", "Plus tard cette semaine", "Échéances dans 3 à 7 jours.", g.semaine, false)}
      <div class="spacer"></div>`;
  }
  _notifBanner() {
    if (!this.store.notifPossible || Notification.permission === "granted" || Notification.permission === "denied") return "";
    if (localStorage.getItem("engage_notifPlusTard") === this.today) return "";
    return `<div class="banner info">🔔 Recevoir chaque matin à 7h30 le nombre de relances du jour, même appli fermée.
      <div class="row-btns tight"><button class="btn ghost" data-act="notifPlusTard">Plus tard</button><button class="btn primary" data-act="notifOn">Activer</button></div></div>`;
  }
  act_notifPlusTard() { localStorage.setItem("engage_notifPlusTard", this.today); this.renderView(); }
  async act_notifOn() {
    try {
      await this.store.enableNotifications(this._vapid());
      this.toast("Notifications activées : chaque matin vers 7h30.");
    } catch (e) { this.toast(U.messageErreur(e), "err"); }
    this.renderView();
  }
  async act_notifOff() {
    await this.store.disableNotifications(); this.closeSheet(); this.toast("Notifications désactivées sur cet appareil.");
  }

  /* ---- « À compléter » : numéro noté pendant la file d'attente ---- */
  _draftsSection() {
    const l = [...(this.store.drafts || [])].filter((d) => this.volet === "tout" || !this.store.clientMap().get(d.s) || this._clientV(d.s))
      .sort((a, b) => String(a.le).localeCompare(String(b.le)));
    if (!l.length) return "";
    return `<section class="grp acompleter">
      <h2><span class="dot"></span>À compléter<b>${l.length}</b></h2>
      <p class="aide">Numéros notés pendant la file d'attente. Complétez l'engagement dans un moment calme.</p>
      ${l.map((d) => {
        const c = this.store.clientMap().get(d.s);
        return `<article class="card draft">
          <div class="row1"><div class="who"><b>${U.esc(c ? U.title(c.n) : d.n ? U.title(d.n) : "Contrat " + d.s)}</b>
            <small>Contrat ${U.esc(d.s)} · noté ${U.esc(U.fmtDateTime(d.le))} par ${U.esc(d.par?.nom || "?")}</small></div>
            <div class="amt">${d.verse ? `<b>${U.money(d.verse)}</b><small>versé</small>` : c ? `<b>${U.money(c.a)}</b><small>dette</small>` : ""}</div></div>
          ${d.note ? `<div class="tags"><span class="tag">${U.esc(d.note)}</span></div>` : ""}
          <div class="acts"><button class="btn primary" data-act="completer" data-id="${d.id}">Compléter</button>
            <button class="btn icon" data-act="draftSuppr" data-id="${d.id}" aria-label="Supprimer">✕</button></div>
        </article>`;
      }).join("")}</section>`;
  }
  act_draftForm() {
    const q = document.getElementById("ne-q")?.value || "";
    const s0 = q.replace(/\D/g, "");
    this.sheet(`<div class="sheet-head"><h3>Noter pour plus tard</h3><button class="x" data-act="closeSheet">✕</button></div>
      <p class="muted small">La file est longue ? Notez seulement le contrat (et ce qu'il a versé). L'engagement apparaîtra dans « À compléter » sur l'écran Relances.</p>
      <label>N° de contrat<input id="dr-s" inputmode="numeric" value="${U.esc(s0)}" autocomplete="off"></label>
      <p class="small" id="dr-nom"></p>
      <label>Versé aujourd'hui au guichet (F, facultatif)<input id="dr-v" inputmode="numeric" placeholder="0"></label>
      <label>Note (facultatif)<input id="dr-note" placeholder="ex. paiera après le 15"></label>
      <p class="err" id="dr-err"></p>
      <button class="btn primary block big" data-act="draftOk">Noter</button>`);
    const inp = document.getElementById("dr-s");
    const maj = () => { const c = this.store.clientMap().get(inp.value.replace(/\D/g, "")); document.getElementById("dr-nom").innerHTML = c ? `✓ <b>${U.esc(U.title(c.n))}</b> · dette ${U.money(c.a)}` : ""; };
    inp.addEventListener("input", maj); maj();
    setTimeout(() => (s0 ? document.getElementById("dr-v") : inp)?.focus(), 80);
  }
  async act_draftOk() {
    const s = document.getElementById("dr-s").value.replace(/\D/g, "");
    if (!s) return (document.getElementById("dr-err").textContent = "Indiquez le n° de contrat.");
    const c = this.store.clientMap().get(s);
    const d = { id: U.uid(), s, n: c ? c.n : "", verse: Math.round(U.toNumber(document.getElementById("dr-v").value)), note: document.getElementById("dr-note").value.trim(),
                par: { uid: this.store.user.uid, nom: this.store.user.nom }, le: new Date().toISOString() };
    try { await this.store.saveDraft(d); } catch (e) { return (document.getElementById("dr-err").textContent = U.messageErreur(e)); }
    this.closeSheet(); this.toast("Noté. À compléter depuis l'écran Relances.");
  }
  act_completer(d) {
    const dr = (this.store.drafts || []).find((x) => x.id === d.id); if (!dr) return;
    const c = this._clientV(dr.s) || this.store.clientMap().get(dr.s);
    this.act_nouveau();
    this._formFor(c || { s: dr.s, n: dr.n || "", m: "", p: "", a: 0, manuel: true }, { verse: dr.verse, note: dr.note, draftId: dr.id });
  }
  async act_draftSuppr(d) { await this.store.deleteDraft(d.id); this.toast("Retiré de la liste « À compléter »."); }

  /* ---- Relance en série : un client après l'autre, message déjà écrit ---- */
  act_serie() {
    const ids = Serie.file(this._engs(), this.today);
    if (!ids.length) return this.toast("Aucun client à relancer pour l'instant.");
    this._serie = { ids, i: 0, faits: 0, passes: 0 };
    this.sheet(`<div id="serie"></div>`, "tall");
    this._renderSerie();
  }
  _renderSerie() {
    const box = document.getElementById("serie"); const S = this._serie;
    if (!box || !S) return;
    while (S.i < S.ids.length) { // un client a pu payer ou être traité entre-temps
      const e = this._eng(S.ids[S.i]);
      if (e && EngagementRules.bucket(e, this.today) in Serie.ORDRE && U.phone(e.p)) break;
      S.i++;
    }
    const head = `<div class="sheet-head"><h3>Relance en série</h3><button class="x" data-act="closeSheet">✕</button></div>`;
    if (S.i >= S.ids.length) {
      box.innerHTML = `${head}<div class="done"><div class="ok-ico">${ICON.check}</div><h3>Relance terminée</h3>
        <p>${S.faits} message${S.faits > 1 ? "s" : ""} ouvert${S.faits > 1 ? "s" : ""} dans WhatsApp ou SMS${S.passes ? ` · ${S.passes} passé${S.passes > 1 ? "s" : ""}` : ""}.</p>
        <p class="muted small">Chaque relance est notée sur la carte du client : les autres agents voient qu'il a été relancé.</p>
        <button class="btn primary block" data-act="closeSheet">Fermer</button></div>`;
      return;
    }
    const e = this._eng(S.ids[S.i]); const t = EngagementRules.focus(e);
    const b = EngagementRules.bucket(e, this.today);
    const type = Messages.typePour(e, this.today);
    const lib = { retard: "En retard", jour: "Échéance aujourd'hui", rappel: "Rappel J-2" }[b];
    box.innerHTML = `${head}
      <div class="prog"><span style="width:${Math.round((100 * S.i) / S.ids.length)}%"></span></div>
      <p class="muted small center">Client ${S.i + 1} sur ${S.ids.length}${S.faits ? ` · ${S.faits} envoyé${S.faits > 1 ? "s" : ""}` : ""}</p>
      <article class="card ${b}">
        <div class="row1"><div class="who"><b>${U.esc(U.title(e.n))}</b><small>Contrat ${U.esc(e.s)} · 📞 ${U.phoneDisplay(e.p)}</small></div>
          <div class="amt"><b>${U.money(EngagementRules.du(t))}</b><small>${U.esc(U.relDay(t.date, this.today))}</small></div></div>
        <div class="tags"><span class="tag ${b === "retard" ? "warn" : ""}">${lib}</span><span class="tag">Message : ${U.esc(Messages.TYPES[type])}</span></div>
      </article>
      <div class="msg-preview">${U.esc(Messages.texte(type, e, this.store.config))}</div>
      <button class="btn wa block big" data-act="serieEnvoyer">${ICON.wa}<span>Ouvrir WhatsApp et envoyer</span></button>
      <div class="row-btns"><button class="btn" data-act="seriePasser">Passer</button><button class="btn" data-act="serieSms">✉️ SMS</button></div>
      <p class="muted small center">Après « Envoyer » dans WhatsApp, revenez dans Engagé : le client suivant est déjà prêt.</p>`;
  }
  async _serieEnvoi(canal) {
    const S = this._serie; const e = S && this._eng(S.ids[S.i]); if (!e) return;
    const type = Messages.typePour(e, this.today), txt = Messages.texte(type, e, this.store.config);
    if (canal === "sms") { const a = document.createElement("a"); a.href = U.smsLink(e.p, txt); document.body.appendChild(a); a.click(); a.remove(); }
    else window.open(U.waLink(e.p, txt), "_blank");
    S.i++; S.faits++;
    setTimeout(() => this._renderSerie(), 400);
    try { await this.store.addRelance(e.id, { le: new Date().toISOString(), par: this.store.user.nom, type: canal, msg: type, serie: true }); } catch {}
  }
  act_serieEnvoyer() { return this._serieEnvoi("whatsapp"); }
  act_serieSms() { return this._serieEnvoi("sms"); }
  act_seriePasser() { this._serie.i++; this._serie.passes++; this._renderSerie(); }

  /* ---- Bouton « Payé » au guichet ---- */
  act_payeConfirm(d) {
    const e = this._eng(d.id); if (!e) return;
    const t = EngagementRules.focus(e); if (!t) return;
    const i = e.tranches.indexOf(t) + 1;
    this.sheet(`<h3>${U.esc(U.title(e.n))} a payé ?</h3>
      <p>${U.money(EngagementRules.du(t))} prévus le ${U.fmtDate(t.date)}${e.tranches.length > 1 ? ` (tranche ${i}/${e.tranches.length})` : ""}.</p>
      <p class="muted small">Le fichier de demain le confirmera facture par facture. En attendant, plus personne ne relance ce client.</p>
      <div class="row-btns"><button class="btn ghost" data-act="closeSheet">Annuler</button>
      <button class="btn primary" data-act="payer" data-id="${e.id}">✅ Oui, payé</button></div>`);
  }

  _card(e, key) {
    const t = EngagementRules.focus(e);
    const idx = e.tranches.indexOf(t) + 1;
    const rel = EngagementRules.relancesDuJour(e, this.today);
    const reports = EngagementRules.nbReports(e);
    const c = this.store.clientMap().get(e.s);
    const tags = [
      rel.length ? `<span class="tag ok">Relancé aujourd'hui par ${U.esc(rel[rel.length - 1].par)} (${({ appel: "appel", visite: "visite", sms: "SMS" })[rel[rel.length - 1].type] || "WhatsApp"})</span>` : "",
      reports ? `<span class="tag warn">Reporté ${reports}×</span>` : "",
      U.phone(e.p) ? `<span class="tag tel">📞 ${U.phoneDisplay(e.p)}</span>` : `<button class="tag warn tag-btn" data-act="telForm" data-id="${e.id}">+ Ajouter le numéro</button>`,
      t && t.verse ? `<span class="tag ok">Déjà versé ${U.money(t.verse)} : montant mis à jour</span>` : "",
      e.penalite ? `<span class="tag ${e.penalite.payee ? "ok" : "warn"}">Pénalité ${U.money(e.penalite.montant)} ${e.penalite.payee ? "payée" : "non payée"}</span>` : "",
      e.tranches.length > 1 ? `<span class="tag">Tranche ${idx}/${e.tranches.length}</span>` : "",
      !(t && t.verse) && c && c.a < (e.detteInitiale - (e.verseGuichet || 0)) ? `<span class="tag ok">Dette en baisse : ${U.money(c.a)}</span>` : "",
      this._alertes(c).reclamation ? `<span class="tag warn">Réclamation en cours</span>` : "",
      this._alertes(c).moratoire ? `<span class="tag warn">Moratoire</span>` : ""
    ].join("");
    return `
      <article class="card ${key}">
        <div class="row1" data-act="fiche" data-s="${U.esc(e.s)}">
          <div class="who"><b>${U.esc(U.title(e.n))}</b><small>Contrat ${U.esc(e.s)}${c?.z ? " · zone " + U.esc(c.z) : ""}</small></div>
          <div class="amt"><b>${U.money(EngagementRules.du(t))}</b><small>${U.esc(U.relDay(t.date, this.today))}</small></div>
        </div>
        ${tags ? `<div class="tags">${tags}</div>` : ""}
        <div class="acts">
          <button class="btn wa" data-act="wa" data-id="${e.id}" ${U.phone(e.p) ? "" : "disabled"}>${ICON.wa}<span>WhatsApp</span></button>
          <button class="btn" data-act="appel" data-id="${e.id}" ${U.phone(e.p) ? "" : "disabled"}>${ICON.tel}<span>Appeler</span></button>
          <button class="btn paye" data-act="payeConfirm" data-id="${e.id}" aria-label="Le client a payé">✅<span>Payé</span></button>
          <button class="btn icon" data-act="plus" data-id="${e.id}" aria-label="Autres actions">${ICON.more}</button>
        </div>
      </article>`;
  }
  _eng(id) { return this.store.engagements.find((e) => e.id === id); }
  /* ---- volet choisi (Tout, Conso ou Fraude) ---- */
  _vEng(e) { return Volet.garde(e, this.volet, this.store.clientMap().get(e.s)); }
  _engs() { return this.volet === "tout" ? this.store.engagements : this.store.engagements.filter((e) => this._vEng(e)); }
  /** Le client du fichier, réduit aux factures du volet choisi (null s'il n'a rien dans ce volet). */
  _clientV(s) { return Volet.client(this.store.clientMap().get(s), this.volet); }
  _voletBar() {
    return `<div class="seg volet" role="group" aria-label="Volet de travail">
      ${Volet.LISTE.map((v) => `<button class="${this.volet === v ? "on" : ""}" data-act="volet" data-v="${v}">${Volet.LIBELLES[v]}</button>`).join("")}</div>
      ${this.volet !== "tout" ? `<p class="banner info small volet-info">Vous travaillez uniquement sur le volet <b>${Volet.LIBELLES[this.volet]}</b> : les autres factures et engagements sont cachés.</p>` : ""}`;
  }
  act_volet(d) {
    if (!Volet.LISTE.includes(d.v)) return;
    this.volet = d.v; localStorage.setItem("engage_volet", d.v);
    this._search = null;
    this.renderView();
  }
  /** Montant encore dû sur la prochaine tranche (montant actualisé). */
  _du(e) { return EngagementRules.du(EngagementRules.focus(e)); }
  /** Alertes utiles tirées du fichier par facture. */
  _alertes(c) {
    if (!c) return { reclamation: false, moratoire: false };
    const fact = Array.isArray(c.i) ? c.i : [];
    return { reclamation: fact.some((x) => x[8]), moratoire: !!c.mo || fact.some((x) => x[7]) };
  }
  _ficheFactures(c) {
    const x = c.x || {};
    const al = this._alertes(c);
    const lignes = [
      ["Statut du service", x.st], ["N° client (PK)", x.pk], ["Catégorie", x.cat], ["Regroupement", x.rg], ["Tension", x.v], ["Code agence", x.u], ["Agence", c.g]
    ].filter(([, v]) => v);
    const fact = Array.isArray(c.i) ? [...c.i].sort((a, b) => String(a[2]).localeCompare(String(b[2]))) : [];
    return `
      ${al.reclamation ? `<p class="banner warn">⚠️ Réclamation en cours sur une facture : vérifier avant toute coupure.</p>` : ""}
      ${al.moratoire ? `<p class="banner warn">Moratoire signalé : ${U.esc(c.mo || "voir les factures")}.</p>` : ""}
      ${lignes.length ? `<table class="tbl kv">${lignes.map(([k, v]) => `<tr><th>${k}</th><td>${U.esc(v)}</td></tr>`).join("")}</table>` : ""}
      ${fact.length ? `<h4>${fact.length} facture(s) impayée(s)</h4>
        <table class="tbl small">
          <tr><th>Facture</th><th>Échéance</th><th>Montant</th></tr>
          ${fact.map((f) => `<tr class="${f[2] && f[2] < this.today ? "echue" : ""}">
            <td>${U.esc(f[3] || f[0])}<br><small>${[f[5], f[4] ? "facturée le " + U.fmtDateLong(f[4]) : "", f[6]].filter(Boolean).map(U.esc).join(" · ")}${f[7] ? " · moratoire " + U.esc(f[7]) : ""}${f[8] ? ` · <b class="warn-t">réclamation ${U.esc(f[8])}${f[9] ? " n° " + U.esc(f[9]) : ""}</b>` : ""}</small></td>
            <td>${f[2] ? U.fmtDateLong(f[2]) : "—"}</td><td><b>${U.money(f[1])}</b></td></tr>`).join("")}
        </table>` : ""}`;
  }

  async act_wa(d) {
    const e = this._eng(d.id); if (!e) return;
    const type = d.type || Messages.typePour(e, this.today);
    const link = U.waLink(e.p, Messages.texte(type, this._pourMessage(e, type), this.store.config));
    if (!link) return this.toast("Numéro de téléphone invalide.", "err");
    window.open(link, "_blank");
    await this.store.addRelance(e.id, { le: new Date().toISOString(), par: this.store.user.nom, type: "whatsapp", msg: type });
  }
  async act_sms(d) {
    const e = this._eng(d.id); if (!e) return;
    const type = d.type || Messages.typePour(e, this.today);
    const l = U.smsLink(e.p, Messages.texte(type, this._pourMessage(e, type), this.store.config));
    if (!l) return this.toast("Numéro de téléphone invalide.", "err");
    const a = document.createElement("a"); a.href = l; document.body.appendChild(a); a.click(); a.remove();
    await this.store.addRelance(e.id, { le: new Date().toISOString(), par: this.store.user.nom, type: "sms", msg: type });
  }
  act_telForm(d) {
    const e = this._eng(d.id); if (!e) return;
    const c = this.store.clientMap().get(e.s);
    const autres = c ? U.phones(c.p).filter((x) => x !== e.p) : [];
    this.sheet(`<h3>Numéro de ${U.esc(U.title(e.n))}</h3>
      <p class="muted">Numéro actuel : <b>${U.phoneDisplay(e.p) || "aucun"}</b></p>
      ${autres.length ? `<div class="chips"><span class="muted small">Dans le fichier :</span>${autres.map((x) => `<button class="chip" data-act="setTel" data-v="${U.phoneDisplay(x)}">${U.phoneDisplay(x)}</button>`).join("")}</div>` : ""}
      <label>Nouveau numéro<input id="tel-new" inputmode="tel" placeholder="6XX XX XX XX" value=""></label>
      <p class="err" id="tel-err"></p>
      <div class="row-btns"><button class="btn ghost" data-act="closeSheet">Annuler</button>
      <button class="btn primary" data-act="telOk" data-id="${e.id}">Enregistrer</button></div>`);
    setTimeout(() => document.getElementById("tel-new")?.focus(), 80);
  }
  act_setTel(d) { document.getElementById("tel-new").value = d.v; }
  async act_telOk(d) {
    const v = document.getElementById("tel-new").value, tel = U.phone(v);
    if (!tel) return (document.getElementById("tel-err").textContent = "Numéro invalide (9 chiffres commençant par 6).");
    const e = structuredClone(this._eng(d.id));
    e.historiqueTel = [...(e.historiqueTel || []), { ancien: e.p || "", le: new Date().toISOString(), par: this.store.user.nom }];
    const avait = !!U.phone(e.p);
    e.p = tel; e.majLe = new Date().toISOString();
    await this.store.saveEngagement(e);
    this._apresNumero(e, avait);
  }
  /** Après l'ajout d'un numéro : le message peut partir tout de suite. */
  _apresNumero(e, avaitNumero) {
    if (e.statut !== STATUT.EN_COURS) { this.closeSheet(); this.toast("Numéro enregistré : " + U.phoneDisplay(e.p)); return; }
    const deja = (e.relances || []).some((r) => r.type === "whatsapp" || r.type === "sms");
    const type = !avaitNumero && !deja ? "confirmation" : Messages.typePour(e, this.today);
    this.sheet(`<div class="done"><div class="ok-ico">${ICON.check}</div>
      <h3>Numéro enregistré</h3>
      <p><b>${U.esc(U.title(e.n))}</b> · ${U.phoneDisplay(e.p)}</p>
      <p class="muted small">Message prêt : ${U.esc(Messages.TYPES[type])}.</p>
      <div class="msg-preview">${U.esc(Messages.texte(type, e, this.store.config))}</div>
      <button class="btn wa block big" data-act="wa" data-id="${e.id}" data-type="${type}">${ICON.wa}<span>Envoyer par WhatsApp</span></button>
      <button class="btn block" data-act="sms" data-id="${e.id}" data-type="${type}">✉️ <span>Envoyer par SMS</span></button>
      <button class="btn ghost block" data-act="closeSheet">Plus tard</button></div>`);
  }
  async act_penPayee(d) {
    const e = structuredClone(this._eng(d.id));
    if (!e.penalite) return;
    e.penalite.payee = true; e.penalite.payeeLe = new Date().toISOString(); e.penalite.par = this.store.user.nom;
    e.majLe = e.penalite.payeeLe;
    await this.store.saveEngagement(e);
    this.closeSheet(); this.toast("Pénalité marquée payée.");
  }
  async act_appel(d) {
    const e = this._eng(d.id); if (!e) return;
    const l = U.telLink(e.p); if (!l) return;
    const a = document.createElement("a"); a.href = l; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove(); // ouvre le composeur sans quitter l'appli
    await this.store.addRelance(e.id, { le: new Date().toISOString(), par: this.store.user.nom, type: "appel" });
  }
  act_plus(d) {
    const e = this._eng(d.id); if (!e) return;
    const t = EngagementRules.focus(e);
    this.sheet(`
      <h3>${U.esc(U.title(e.n))}</h3>
      <p class="muted">${U.money(EngagementRules.du(t))} à verser le ${U.fmtDate(t?.date)}${t && t.verse ? ` (déjà versé ${U.money(t.verse)})` : ""}</p>
      <div class="list-acts">
        <button data-act="modifier" data-id="${e.id}">✏️ <span>Modifier l'engagement<small>Numéro, dates, montants, pénalité, note : corriger un oubli</small></span></button>
        <button data-act="payer" data-id="${e.id}">✅ <span>Le client a payé cette tranche<small>À faire si le paiement n'apparaît pas encore dans le fichier</small></span></button>
        <button data-act="reporterForm" data-id="${e.id}">📅 <span>Reporter la date<small>Le client demande un délai</small></span></button>
        <button data-act="visite" data-id="${e.id}">🚶 <span>Relance faite sur le terrain<small>Note qu'un agent est passé voir le client</small></span></button>
        <button data-act="sms" data-id="${e.id}">✉️ <span>Envoyer par SMS<small>Pour un client qui n'a pas WhatsApp${e.p ? " · " + U.phoneDisplay(e.p) : ""}</small></span></button>
        <button data-act="telForm" data-id="${e.id}">📞 <span>Modifier le numéro du client<small>Actuel : ${e.p ? U.phoneDisplay(e.p) : "aucun"}</small></span></button>
        ${e.penalite && !e.penalite.payee ? `<button data-act="penPayee" data-id="${e.id}">⚖️ <span>Pénalité payée<small>${U.money(e.penalite.montant)} (${PENALITES[e.penalite.type]?.label || ""})</small></span></button>` : ""}
        <button data-act="waChoix" data-id="${e.id}">💬 <span>Choisir un autre message WhatsApp</span></button>
        <button data-act="nonTenu" data-id="${e.id}" class="danger">✂️ <span>Non tenu : envoyer en coupure<small>Le client n'a pas respecté son engagement</small></span></button>
        <button data-act="fiche" data-s="${U.esc(e.s)}">👤 <span>Voir la fiche du client</span></button>
      </div>`);
  }
  async act_payer(d) {
    const e = structuredClone(this._eng(d.id));
    EngagementRules.marquerPaye(e, this.store.user.nom);
    await this.store.saveEngagement(e);
    this.closeSheet();
    this.toast(e.statut === STATUT.SOLDE ? "Engagement soldé. Merci !" : "Tranche marquée payée.");
  }
  async act_visite(d) {
    await this.store.addRelance(d.id, { le: new Date().toISOString(), par: this.store.user.nom, type: "visite" });
    this.closeSheet(); this.toast("Relance terrain notée.");
  }
  act_waChoix(d) {
    const e = this._eng(d.id);
    this.sheet(`<h3>Quel message envoyer ?</h3><div class="list-acts">
      ${Object.entries(Messages.TYPES).filter(([k]) => k !== "reste" || e.statut === STATUT.SOLDE).map(([k, l]) => `<button data-act="wa" data-id="${e.id}" data-type="${k}">💬 <span>${l}<small>${U.esc(Messages.texte(k, e, this.store.config).slice(0, 90))}…</small></span></button>`).join("")}
    </div>`);
  }
  act_nonTenu(d) {
    const e = this._eng(d.id);
    this.sheet(`<h3>Confirmer « non tenu » ?</h3>
      <p>${U.esc(U.title(e.n))} sort de la liste des relances et passe dans les engagements non tenus, à traiter en coupure.</p>
      <div class="row-btns"><button class="btn ghost" data-act="closeSheet">Annuler</button>
      <button class="btn danger" data-act="nonTenuOk" data-id="${e.id}">Oui, non tenu</button></div>`);
  }
  async act_nonTenuOk(d) {
    const e = structuredClone(this._eng(d.id));
    EngagementRules.marquerNonTenu(e, this.store.user.nom);
    await this.store.saveEngagement(e);
    this.closeSheet(); this.toast("Engagement classé non tenu.");
  }
  act_reporterForm(d) {
    const e = this._eng(d.id); const t = EngagementRules.focus(e);
    const base = t.date > this.today ? t.date : this.today;
    this.sheet(`<h3>Reporter l'échéance</h3>
      <p class="muted">Actuellement : ${U.fmtDate(t.date)} (${U.money(EngagementRules.du(t))})</p>
      <div class="chips">${[[2, "+2 jours"], [7, "+1 semaine"], [14, "+2 semaines"]].map(([n, l]) => `<button class="chip" data-act="setDate" data-target="rp-date" data-v="${U.addDays(base, n)}">${l}</button>`).join("")}
        <button class="chip" data-act="setDate" data-target="rp-date" data-v="${U.endOfMonth(this.today)}">Fin du mois</button></div>
      <label>Nouvelle date<input type="date" id="rp-date" min="${this.today}" value="${U.addDays(base, 7)}"></label>
      <div class="row-btns"><button class="btn ghost" data-act="closeSheet">Annuler</button>
      <button class="btn primary" data-act="reporterOk" data-id="${e.id}">Reporter</button></div>`);
  }
  act_setDate(d) { const i = document.getElementById(d.target); if (i) { i.value = d.v; i.dispatchEvent(new Event("change", { bubbles: true })); } }
  async act_reporterOk(d) {
    const v = document.getElementById("rp-date").value;
    if (!v || v < this.today) return this.toast("Choisissez une date à venir.", "err");
    const e = structuredClone(this._eng(d.id));
    EngagementRules.reporter(e, v, this.store.user.nom);
    await this.store.saveEngagement(e);
    this.closeSheet(); this.toast("Échéance reportée au " + U.fmtDate(v));
  }

  /* ================= feuille (panneau du bas) ================= */
  sheet(html, cls = "") {
    const r = document.getElementById("sheet-root");
    r.innerHTML = `<div class="veil" data-act="closeSheet"></div><div class="sheet ${cls}"><div class="grab"></div><div class="sheet-body">${html}</div></div>`;
    requestAnimationFrame(() => r.classList.add("open"));
    document.body.classList.add("noscroll");
  }
  closeSheet() { this.act_closeSheet(); }
  act_closeSheet() {
    const r = document.getElementById("sheet-root");
    if (!r) return;
    r.classList.remove("open"); r.innerHTML = "";
    document.body.classList.remove("noscroll");
    this._openFiche = null; this._form = null; this._mod = null;
  }

  /* ================= nouvel engagement ================= */
  searcher() {
    if (this._search && this._searchFor === this.store.clients && this._searchVolet === this.volet) return this._search;
    const l = this.volet === "tout" ? this.store.clients : this.store.clients.map((c) => Volet.client(c, this.volet)).filter(Boolean);
    this._searchFor = this.store.clients; this._searchVolet = this.volet;
    return (this._search = new ClientSearch(l));
  }
  act_nouveau(d) {
    this._form = null;
    const nom = this._neMode === "nom";
    this.sheet(`
      <div class="sheet-head"><h3>Nouvel engagement</h3><button class="x" data-act="closeSheet">✕</button></div>
      <div class="q-wrap">
        <input id="ne-q" class="search big-q" placeholder="${nom ? "Nom du client…" : "N° de contrat"}" inputmode="${nom ? "text" : "numeric"}" autocomplete="off" enterkeyhint="go">
        <button class="chip" data-act="modeNe">${nom ? "123 Contrat" : "ABC Nom"}</button>
      </div>
      <div id="ne-res" class="results"></div>
      <div class="ne-foot">
        <button class="btn block" data-act="draftForm">⏱ File d'attente longue ? Noter juste le numéro</button>
        <button class="link" data-act="manuel">Client introuvable ? Le saisir à la main</button>
      </div>`, "tall");
    const q = document.getElementById("ne-q");
    q.addEventListener("input", () => this._renderPick(q.value));
    q.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); this._pickFirst(q.value); } });
    if (d && d.s) { const c = this._clientV(d.s); if (c) return this._formFor(c); }
    setTimeout(() => q.focus(), 80);
    this._renderPick("");
  }
  act_modeNe() {
    this._neMode = this._neMode === "nom" ? "contrat" : "nom";
    localStorage.setItem("engage_neMode", this._neMode);
    this.act_nouveau();
  }
  /** Résultats pendant la frappe. Un n° de contrat complet et sans ambiguïté ouvre directement le formulaire. */
  _renderPick(q) {
    const box = document.getElementById("ne-res"); if (!box) return;
    if (!this.store.clients.length) { box.innerHTML = `<p class="muted">Aucun fichier d'impayés importé : utilisez la saisie à la main.</p>`; return; }
    const chiffres = /^\s*\d[\d\s]*$/.test(q);
    if (chiffres) {
      const { exact, debut } = this.searcher().parContrat(q);
      if (exact && debut.length === 1) { this._formFor(exact); return; }
      if (q.replace(/\D/g, "").length < 3) { box.innerHTML = `<p class="muted">Tapez le n° de contrat : la fiche s'ouvre dès qu'il est complet.</p>`; return; }
      const l = exact ? [exact, ...debut.filter((c) => c !== exact)] : debut;
      box.innerHTML = l.length ? l.map((c) => this._clientRow(c, "pick")).join("") : `<p class="muted">Aucun contrat ne commence par « ${U.esc(q.trim())} ».</p>`;
      return;
    }
    if (U.norm(q).length < 2) { box.innerHTML = `<p class="muted">${this._neMode === "nom" ? "Tapez au moins 2 lettres du nom." : "Tapez le n° de contrat : la fiche s'ouvre dès qu'il est complet."} ${this.store.clients.length.toLocaleString("fr-FR")} clients en impayé.</p>`; return; }
    const res = this.searcher().find(q);
    box.innerHTML = res.length ? res.map((c) => this._clientRow(c, "pick")).join("") : `<p class="muted">Aucun client trouvé pour « ${U.esc(q)} ».</p>`;
  }
  _pickFirst(q) {
    const r = /^\s*\d/.test(q) ? (this.searcher().parContrat(q).exact || this.searcher().parContrat(q).debut[0]) : this.searcher().find(q, 1)[0];
    if (r) this._formFor(r);
  }
  _clientRow(c, act) {
    const ec = this.store.engagements.find((e) => e.s === c.s && e.statut === STATUT.EN_COURS && this._vEng(e));
    const rep = this.volet === "tout" ? Volet.repartition(c) : null;
    return `<button class="client-row" data-act="${act}" data-s="${U.esc(c.s)}">
      <span><b>${U.esc(U.title(c.n))}</b><small>Contrat ${U.esc(c.s)} · compteur ${U.esc(c.m || "—")}</small></span>
      <span class="r"><b>${U.money(c.a)}</b>${ec ? '<small class="tag ok">engagement en cours</small>' : `<small>${c.f || ""} facture${c.f > 1 ? "s" : ""}${rep && rep.fraude ? (rep.conso ? " · conso et fraude" : " · fraude") : ""}</small>`}</span></button>`;
  }
  act_pick(d) { const c = this._clientV(d.s); if (c) this._formFor(c); }
  act_manuel() {
    this._formFor({ s: "", n: "", m: "", p: "", a: 0, manuel: true });
  }
  _formFor(c, opts = {}) {
    const existant = c.s ? this.store.engagements.filter((e) => e.s === c.s && e.statut === STATUT.EN_COURS && this._vEng(e)) : [];
    const repart = !c.manuel && this.volet === "tout" ? Volet.repartition(c) : null;
    const d0 = U.addDays(this.today, 7);
    this._form = { c, tranches: [{ date: d0, montant: c.a }], verse: opts.verse || 0, pen: "", draftId: opts.draftId || null };
    const dates = [[U.addDays(this.today, 3), "+3 jours"], [d0, "+7 jours"], [U.endOfMonth(this.today), "Fin du mois"]];
    const body = document.querySelector("#sheet-root .sheet-body");
    const ex = existant[0], exT = ex && EngagementRules.focus(ex);
    body.innerHTML = `
      <div class="sheet-head"><button class="x" data-act="nouveau">${ICON.back}</button><h3>Engagement</h3><button class="x" data-act="closeSheet">✕</button></div>
      ${c.manuel ? `
        <label>Nom du client<input id="f-n" value="${U.esc(c.n || "")}"></label>
        <div class="two"><label>N° de contrat<input id="f-s" inputmode="numeric" value="${U.esc(c.s || "")}"></label><label>Dette totale (F)<input id="f-a" inputmode="numeric" value=""></label></div>
      ` : `
        <div class="client-box"><b>${U.esc(U.title(c.n))}</b>
          <small>Contrat ${U.esc(c.s)} · compteur ${U.esc(c.m || "—")}${c.z ? " · zone " + U.esc(c.z) : ""}</small>
          <div class="dette"><span>Dette dans le fichier</span><b>${U.money(c.a)}</b></div>
          <small>${c.f || "?"} facture(s) impayée(s)${c.d ? " · dernière échéance " + U.fmtDateLong(c.d) : ""}</small>
          ${this.volet !== "tout" ? `<small>Volet <b>${Volet.LIBELLES[this.volet]}</b> uniquement</small>` : repart && repart.fraude ? `<small>Dont conso ${U.money(repart.conso)} · fraude ${U.money(repart.fraude)}</small>` : ""}
          ${this._alertes(c).reclamation ? `<small class="warn-t"><b>⚠️ Réclamation en cours sur une facture</b></small>` : ""}
          ${this._alertes(c).moratoire ? `<small class="warn-t">Moratoire : ${U.esc(c.mo || "oui")}</small>` : ""}
        </div>`}
      ${ex ? `<div class="banner warn">Déjà un engagement en cours : ${U.money(EngagementRules.du(exT))} le ${U.fmtDate(exT?.date)}.
        ${exT ? `<button class="btn primary block" data-act="payeConfirm" data-id="${ex.id}">✅ Il vient payer cette somme : marquer payé</button>` : ""}
        <label class="check"><input type="checkbox" id="f-remplacer" checked> Sinon, remplacer l'ancien engagement par ce nouveau</label></div>` : ""}
      <label>Téléphone du client (WhatsApp, SMS, appel)<input id="f-p" inputmode="tel" value="${U.esc(U.phoneDisplay(c.p))}" placeholder="6XX XX XX XX"></label>
      <label>Versé aujourd'hui au guichet (F)<input id="f-v" class="big-in" inputmode="numeric" placeholder="0" value="${opts.verse ? opts.verse : ""}"></label>
      <div class="reste">Reste à payer : <b id="f-reste">${U.money(c.a)}</b></div>
      <h4>Il paiera le reste le :</h4>
      <div class="chips big-chips" id="f-dates">
        ${dates.map(([v, l]) => `<button class="chip ${v === d0 ? "on" : ""}" data-act="firstDate" data-v="${v}">${l}<small>${U.esc(U.fmtDate(v))}</small></button>`).join("")}
        <button class="chip" data-act="autreDate">Autre date<small>calendrier</small></button>
      </div>
      <input type="date" id="f-autre" min="${this.today}" hidden>
      <p class="small" id="f-date-txt"></p>
      <details class="opts" id="f-opts">
        <summary>Plus d'options : pénalité, paiement en plusieurs fois, note</summary>
        <h4>Pénalité</h4>
        <div class="chips" id="f-pen">
          <button class="chip on" data-act="pen" data-v="">Aucune</button>
          ${Object.entries(PENALITES).map(([k, p]) => `<button class="chip" data-act="pen" data-v="${k}">${p.label} ${U.money(p.montant)}</button>`).join("")}
        </div>
        <label class="check" id="f-pen-paye-box" hidden><input type="checkbox" id="f-pen-paye"> Pénalité payée aujourd'hui au guichet (comptée dans « Versé »)</label>
        <h4>Échéancier</h4>
        <div class="chips" id="f-split">
          <span class="muted small">Payer en :</span>
          ${[1, 2, 3, 4].map((n) => `<button class="chip ${n === 1 ? "on" : ""}" data-act="split" data-n="${n}">${n === 1 ? "1 fois" : n + " fois"}</button>`).join("")}
        </div>
        <div id="f-tranches"></div>
        <p id="f-ecart" class="small"></p>
        <label>Note (facultatif)<input id="f-note" placeholder="ex. attend son salaire" value="${U.esc(opts.note || "")}"></label>
      </details>
      <p class="err" id="f-err"></p>
      <div class="sticky-save"><button class="btn primary block big" data-act="enregistrer">Enregistrer l'engagement</button></div>`;
    body.querySelector("#f-v").addEventListener("input", () => this._recalc(true));
    body.querySelector("#f-a")?.addEventListener("input", () => this._recalc(true));
    body.querySelector("#f-autre").addEventListener("change", (ev) => { if (ev.target.value) this.act_firstDate({ v: ev.target.value }); });
    this._recalc(true);
    if (c.manuel) setTimeout(() => document.getElementById(c.n ? "f-a" : "f-n")?.focus(), 80);
  }
  act_autreDate() {
    const i = document.getElementById("f-autre"); i.hidden = false; i.value = this._form.tranches[0].date;
    try { i.showPicker(); } catch { i.focus(); }
  }
  _resteForm() {
    const f = this._form;
    const dette = f.c.manuel ? U.toNumber(document.getElementById("f-a")?.value) : f.c.a;
    const pen = f.pen ? PENALITES[f.pen].montant : 0;
    return Math.max(0, dette + pen - U.toNumber(document.getElementById("f-v")?.value));
  }
  act_pen(d) {
    this._form.pen = d.v;
    document.querySelectorAll("#f-pen .chip").forEach((c) => c.classList.toggle("on", c.dataset.v === d.v));
    document.getElementById("f-pen-paye-box").hidden = !d.v;
    this._recalc(true);
  }
  _recalc(resplit) {
    const reste = this._resteForm();
    document.getElementById("f-reste").textContent = U.money(reste);
    if (resplit) this._split(this._form.tranches.length);
    else this._ecart();
  }
  _split(n) {
    const reste = this._resteForm();
    const first = this._form.tranches[0]?.date || U.addDays(this.today, 7);
    const part = Math.floor(reste / n / 100) * 100;
    this._form.tranches = Array.from({ length: n }, (_, i) => ({ date: U.addDays(first, 7 * i), montant: i === n - 1 ? reste - part * (n - 1) : part }));
    this._renderTranches();
  }
  act_split(d) {
    document.querySelectorAll("#f-split .chip").forEach((c) => c.classList.toggle("on", c.dataset.n === d.n));
    this._split(Number(d.n));
  }
  act_firstDate(d) {
    const f = this._form; const shift = U.diffDays(f.tranches[0].date, d.v);
    f.tranches.forEach((t) => (t.date = U.addDays(t.date, shift)));
    this._renderTranches();
  }
  _majDates() {
    const f = this._form; if (!f) return;
    const d0 = f.tranches[0]?.date;
    let trouve = false;
    document.querySelectorAll("#f-dates .chip[data-v]").forEach((c) => { const on = c.dataset.v === d0; c.classList.toggle("on", on); trouve ||= on; });
    document.querySelector('#f-dates [data-act="autreDate"]')?.classList.toggle("on", !trouve);
    const txt = document.getElementById("f-date-txt");
    if (txt) txt.innerHTML = f.tranches.length === 1
      ? `→ <b>${U.money(f.tranches[0].montant)}</b> le <b>${U.esc(U.fmtDate(d0))}</b> (${U.esc(U.relDay(d0, this.today))})`
      : `→ ${f.tranches.length} tranches : ${f.tranches.map((t) => `${U.money(t.montant)} le ${U.esc(U.fmtDate(t.date))}`).join(", ")}`;
  }
  _renderTranches() {
    const box = document.getElementById("f-tranches");
    box.innerHTML = this._form.tranches.map((t, i) => `
      <div class="tranche">
        <span class="n">${i + 1}</span>
        <input type="date" min="${this.today}" value="${t.date}" data-i="${i}" data-f="date">
        <input inputmode="numeric" value="${t.montant || ""}" data-i="${i}" data-f="montant" placeholder="Montant">
        <small>${U.esc(U.fmtDate(t.date))}</small>
      </div>`).join("");
    box.querySelectorAll("input").forEach((inp) => inp.addEventListener("input", () => {
      const t = this._form.tranches[inp.dataset.i];
      if (inp.dataset.f === "date") { t.date = inp.value; inp.parentElement.querySelector("small").textContent = U.fmtDate(inp.value); }
      else t.montant = Math.round(U.toNumber(inp.value));
      this._ecart();
    }));
    this._ecart();
  }
  _ecart() {
    const tot = this._form.tranches.reduce((s, t) => s + (t.montant || 0), 0);
    const r = this._resteForm();
    const el = document.getElementById("f-ecart");
    this._majDates();
    el.className = "small " + (tot === r ? "ok-t" : "warn-t");
    el.textContent = tot === r ? `Total promis : ${U.money(tot)} ✓` : `Total promis : ${U.money(tot)}, soit ${U.money(Math.abs(r - tot))} ${tot < r ? "de moins" : "de plus"} que le reste à payer.`;
    if (tot !== r) document.getElementById("f-opts")?.setAttribute("open", "");
  }
  async act_enregistrer() {
    const f = this._form, err = document.getElementById("f-err");
    let c = f.c;
    if (c.manuel) {
      c = { ...c, n: document.getElementById("f-n").value.trim(), s: document.getElementById("f-s").value.trim(), a: Math.round(U.toNumber(document.getElementById("f-a").value)) };
      if (!c.n || !c.s) return (err.textContent = "Indiquez le nom et le n° de contrat.");
    }
    const tel = U.phone(document.getElementById("f-p").value);
    if (document.getElementById("f-p").value.trim() && !tel) return (err.textContent = "Numéro de téléphone invalide (9 chiffres commençant par 6).");
    const tr = f.tranches.map((t) => ({ ...t }));
    if (tr.some((t) => !t.date || t.date < this.today)) return (err.textContent = "Chaque tranche doit avoir une date à partir d'aujourd'hui.");
    if (tr.some((t) => !(t.montant > 0))) return (err.textContent = this._resteForm() === 0 ? "Le client a tout réglé au guichet : aucun engagement à noter." : "Chaque tranche doit avoir un montant.");
    tr.sort((a, b) => a.date.localeCompare(b.date));
    const now = new Date().toISOString();
    const e = {
      id: U.uid(), s: c.s, n: c.n, p: tel, z: c.z || "", detteInitiale: c.a, verseGuichet: Math.round(U.toNumber(document.getElementById("f-v").value)),
      detteActuelle: c.a, tranches: tr.map((t) => ({ id: U.uid(), date: t.date, montant: t.montant, statut: "attente" })),
      statut: STATUT.EN_COURS, note: document.getElementById("f-note").value.trim(), relances: [],
      factures: Array.isArray(c.i) ? c.i.map((x) => ({ n: String(x[0]), a: x[1], t: Volet.typeFacture(x) })) : null, // objets : Firestore refuse les listes de listes
      volet: this.volet !== "tout" ? this.volet : Array.isArray(c.i) && c.i.length ? Volet.deFactures(c.i.map((x) => ({ t: Volet.typeFacture(x) }))) || "conso" : "conso",
      penalite: f.pen ? { type: f.pen, montant: PENALITES[f.pen].montant, payee: !!document.getElementById("f-pen-paye")?.checked,
                          ...(document.getElementById("f-pen-paye")?.checked ? { payeeLe: now, par: this.store.user.nom } : {}) } : null,
      creePar: { uid: this.store.user.uid, nom: this.store.user.nom }, creeLe: now, majLe: now, manuel: !!c.manuel
    };
    const remplacer = document.getElementById("f-remplacer")?.checked;
    const anciens = remplacer ? this.store.engagements.filter((x) => x.s === c.s && x.statut === STATUT.EN_COURS && this._vEng(x))
      .map((x) => ({ ...structuredClone(x), statut: STATUT.ANNULE, annuleLe: now, remplacePar: e.id })) : [];
    try { await this.store.saveEngagements([...anciens, e]); }
    catch (x) { console.error(x); return (err.textContent = "Enregistrement impossible. " + U.messageErreur(x)); }
    if (f.draftId) this.store.deleteDraft(f.draftId).catch(() => {});
    const body = document.querySelector("#sheet-root .sheet-body");
    body.innerHTML = `
      <div class="done"><div class="ok-ico">${ICON.check}</div>
        <h3>Engagement enregistré</h3>
        <p><b>${U.esc(U.title(e.n))}</b> : ${e.tranches.map((t) => `${U.money(t.montant)} le ${U.fmtDate(t.date)}`).join(", ")}</p>
        <p class="muted small">Tous les agents le voient. Rappel automatique 2 jours avant.</p>
        ${e.p ? `<p class="small">Numéro du client : <b>${U.phoneDisplay(e.p)}</b></p>
          <button class="btn wa block big" data-act="wa" data-id="${e.id}" data-type="confirmation">${ICON.wa}<span>Confirmation par WhatsApp</span></button>
          <button class="btn block" data-act="sms" data-id="${e.id}" data-type="confirmation">✉️ <span>Confirmation par SMS (client sans WhatsApp)</span></button>` : `<p class="banner warn">Pas de numéro : demandez-le au client, puis ajoutez-le ici.</p>
          <button class="btn primary block" data-act="telForm" data-id="${e.id}">📞 Ajouter le numéro du client</button>`}
        <button class="btn ghost block" data-act="closeSheet">Terminer</button>
        <button class="link" data-act="modifier" data-id="${e.id}">✏️ Corriger cet engagement</button>
        <button class="link" data-act="nouveau">+ Noter un autre engagement</button>
      </div>`;
  }

  /* ================= onglet Clients ================= */
  view_clients() {
    return `
      ${this._voletBar()}
      <input id="cl-q" class="search" placeholder="Nom, contrat ou compteur…" value="${U.esc(this.query)}" autocomplete="off" enterkeyhint="search">
      <div id="cl-res"></div>`;
  }
  _bindClientSearch() {
    const q = document.getElementById("cl-q");
    q.addEventListener("input", () => { this.query = q.value; this._renderClientResults(); });
    this._renderClientResults();
  }
  _renderClientResults() {
    const box = document.getElementById("cl-res"); if (!box) return;
    if (U.norm(this.query).length >= 2) {
      const res = this.searcher().find(this.query, 50);
      const horsFichier = this._engs().filter((e) => !this.store.clientMap().has(e.s) && (U.norm(e.n).includes(U.norm(this.query)) || e.s.includes(this.query.trim())));
      const vus = new Set();
      box.innerHTML = (res.map((c) => this._clientRow(c, "fiche")).join("") +
        horsFichier.filter((e) => !vus.has(e.s) && vus.add(e.s)).map((e) => `<button class="client-row" data-act="fiche" data-s="${U.esc(e.s)}"><span><b>${U.esc(U.title(e.n))}</b><small>Contrat ${U.esc(e.s)} · plus dans le fichier d'impayés</small></span><span class="r"><small class="tag ok">à jour</small></span></button>`).join(""))
        || `<p class="muted">Aucun client trouvé.</p>`;
      return;
    }
    const recents = [...this._engs()].filter((e) => e.statut !== STATUT.ANNULE).sort((a, b) => String(b.creeLe).localeCompare(String(a.creeLe))).slice(0, 25);
    box.innerHTML = `<p class="muted small">${this.store.clients.length.toLocaleString("fr-FR")} clients en impayé dans le fichier. Derniers engagements notés :</p>` +
      (recents.map((e) => this._engRow(e)).join("") || `<p class="muted">Aucun engagement pour l'instant.</p>`);
  }
  _engRow(e) {
    const t = EngagementRules.focus(e);
    const b = EngagementRules.bucket(e, this.today);
    return `<button class="client-row" data-act="fiche" data-s="${U.esc(e.s)}">
      <span><b>${U.esc(U.title(e.n))}</b><small>${t ? U.money(EngagementRules.du(t)) + " le " + U.fmtDate(t.date) : "Tout payé"}${this.volet === "tout" && Volet.deEngagement(e) !== "conso" ? " · " + Volet.LIBELLES[Volet.deEngagement(e)] : ""} · par ${U.esc(e.creePar?.nom || "?")}</small></span>
      <span class="r"><small class="st ${e.statut} ${b || ""}">${e.statut === STATUT.EN_COURS && b === "retard" ? "En retard" : LIBELLE_STATUT[e.statut]}</small></span></button>`;
  }
  act_fiche(d) { this._renderFiche(d.s); }
  _renderFiche(s, silent) {
    this._openFiche = s;
    const cTout = this.store.clientMap().get(s);
    const c = this._clientV(s);
    const tousEngs = this.store.engagements.filter((e) => e.s === s && e.statut !== STATUT.ANNULE).sort((a, b) => String(b.creeLe).localeCompare(String(a.creeLe)));
    const engs = tousEngs.filter((e) => this._vEng(e));
    const caches = tousEngs.length - engs.length;
    const ref = c || cTout || engs[0] || tousEngs[0];
    if (!ref) return;
    const fi = Stats.fiabilite(engs);
    const tel = c?.p || engs.find((e) => e.p)?.p || "";
    const html = `
      <div class="sheet-head"><h3>${U.esc(U.title(ref.n))}</h3><button class="x" data-act="closeSheet">✕</button></div>
      <div class="client-box">
        <small>Contrat ${U.esc(s)}${c?.m ? " · compteur " + U.esc(c.m) : ""}${c?.z ? " · zone " + U.esc(c.z) : ""}</small>
        <div class="dette"><span>${c ? (this.volet === "tout" ? "Dette dans le fichier" : "Dette " + Volet.LIBELLES[this.volet]) : cTout ? "Rien dans le volet " + Volet.LIBELLES[this.volet] : "Plus dans le fichier d'impayés"}</span><b>${c ? U.money(c.a) : "0 F"}</b></div>
        ${c && this.volet === "tout" && Volet.repartition(c).fraude ? `<small>Dont conso ${U.money(Volet.repartition(c).conso)} · fraude ${U.money(Volet.repartition(c).fraude)}</small>` : ""}
        ${c ? `<small>${c.f || "?"} facture(s)${c.d ? " · dernière échéance " + U.fmtDateLong(c.d) : ""}${c.mo ? " · moratoire : " + U.esc(c.mo) : ""}</small>` : ""}
        ${tel ? `<small>Téléphone : <a href="${U.telLink(tel)}">${U.phoneDisplay(tel)}</a></small>` : ""}
      </div>
      ${c ? this._ficheFactures(c) : ""}
      <div class="fiab">${fi.total ? `<b>${fi.tenus}/${fi.total}</b> engagement(s) tenu(s)` : "Aucun engagement terminé"}${fi.reports ? ` · ${fi.reports} report(s)` : ""}</div>
      ${c ? `<button class="btn primary block" data-act="nouveau" data-s="${U.esc(s)}">+ Nouvel engagement</button>` : ""}
      ${this._resteDuBloc(engs, c)}
      <h4>Historique</h4>
      ${engs.map((e) => this._engDetail(e)).join("") || `<p class="muted">Aucun engagement.</p>`}
      ${caches ? `<p class="muted small">${caches} engagement(s) d'un autre volet caché(s). Choisissez « Tout » pour les voir.</p>` : ""}`;
    if (silent && !document.querySelector("#sheet-root .sheet")) return;
    if (silent) document.querySelector("#sheet-root .sheet-body").innerHTML = html;
    else { this.sheet(html, "tall"); this._openFiche = s; }
  }
  /** Engagement tenu mais factures antérieures encore dues : message clair pour le reste. */
  _resteDuBloc(engs, c) {
    const e = engs[0];
    const reste = ResteDu.pour(e, engs, c, this.volet);
    if (!reste) return "";
    return `<div class="banner info">Engagement tenu ✓. Le client doit encore <b>${U.money(reste)}</b> de factures antérieures : il ne figure plus dans les relances.
      <div class="row-btns tight"><button class="btn wa" data-act="wa" data-id="${e.id}" data-type="reste" ${U.phone(e.p) ? "" : "disabled"}>${ICON.wa}<span>Message pour le reste</span></button>
      <button class="btn" data-act="sms" data-id="${e.id}" data-type="reste" ${U.phone(e.p) ? "" : "disabled"}>✉️ <span>SMS</span></button></div></div>`;
  }
  /** Engagement prêt pour le message choisi (le message « reste » reprend la dette actuelle du fichier). */
  _pourMessage(e, type) {
    if (type !== "reste") return e;
    const engs = this.store.engagements.filter((x) => x.s === e.s && x.statut !== STATUT.ANNULE);
    return { ...e, detteActuelle: ResteDu.pour(e, engs, this.store.clientMap().get(e.s), this.volet) || e.detteActuelle || 0 };
  }
  _engDetail(e) {
    const b = EngagementRules.bucket(e, this.today);
    return `<div class="eng">
      <div class="eng-h"><span class="st ${e.statut} ${b || ""}">${e.statut === STATUT.EN_COURS && b === "retard" ? "En retard" : LIBELLE_STATUT[e.statut]}</span>
        <small>Noté le ${U.fmtDateTime(e.creeLe)} par ${U.esc(e.creePar?.nom || "?")}</small></div>
      <small>Dette au départ ${U.money(e.detteInitiale)}${e.verseGuichet ? ` · versé au guichet ${U.money(e.verseGuichet)}` : ""}${e.payeDetecte ? ` · payé détecté ${U.money(e.payeDetecte)}${e.methode === "factures" ? " (par facture)" : ""}` : ""}</small>
      <ul class="tr-list">${e.tranches.map((t) => `<li class="${t.statut === "paye" ? "paye" : t.date < this.today ? "retard" : ""}">
        <span>${U.fmtDate(t.date)}</span><b>${U.money(t.statut === "paye" ? t.montant : EngagementRules.du(t))}</b>
        <em>${t.statut === "paye" ? (t.source === "auto" ? "payée (fichier)" : "payée") : (t.verse ? `reste à verser · déjà versé ${U.money(t.verse)} · ` : "") + (t.date < this.today ? "en retard" : "à venir")}${(t.reports || []).length ? ` · reportée ${(t.reports || []).length}×` : ""}</em></li>`).join("")}</ul>
      ${e.p ? `<small>Numéro : ${U.phoneDisplay(e.p)}</small>` : ""}
      ${e.penalite ? `<small class="${e.penalite.payee ? "ok-t" : "warn-t"}">Pénalité (${PENALITES[e.penalite.type]?.label || ""}) : ${U.money(e.penalite.montant)} · ${e.penalite.payee ? "payée" : "non payée"}</small>` : ""}
      ${(e.plus || []).reduce((x, p) => x + p.montant, 0) > 0 ? `<small class="ok-t">Le client a versé ${U.money((e.plus || []).reduce((x, p) => x + p.montant, 0))} de plus que promis.</small>` : ""}
      ${e.note ? `<small>Note : ${U.esc(e.note)}</small>` : ""}
      ${(e.modifs || []).length ? `<details><summary>${e.modifs.length} modification(s)</summary><ul class="rel">${e.modifs.map((m) => `<li>${U.fmtDateTime(m.le)} · ${U.esc(m.par)} · ${U.esc(m.quoi)}</li>`).join("")}</ul></details>` : ""}
      ${(e.relances || []).length ? `<details><summary>${e.relances.length} relance(s)</summary><ul class="rel">${e.relances.map((r) => `<li>${U.fmtDateTime(r.le)} · ${U.esc(r.par)} · ${r.type === "whatsapp" ? "WhatsApp (" + (Messages.TYPES[r.msg] || "") + ")" : r.type === "sms" ? "SMS (" + (Messages.TYPES[r.msg] || "") + ")" : r.type}</li>`).join("")}</ul></details>` : ""}
      ${e.statut === STATUT.EN_COURS ? `<div class="acts">
          <button class="btn wa" data-act="wa" data-id="${e.id}" ${U.phone(e.p) ? "" : "disabled"}>${ICON.wa}<span>WhatsApp</span></button>
          <button class="btn" data-act="appel" data-id="${e.id}" ${U.phone(e.p) ? "" : "disabled"}>${ICON.tel}<span>Appeler</span></button>
          <button class="btn icon" data-act="plus" data-id="${e.id}">${ICON.more}</button></div>` : ""}
      ${e.statut === STATUT.NON_TENU ? `<button class="link" data-act="rouvrir" data-id="${e.id}">Remettre en cours</button>` : ""}
      <button class="link" data-act="modifier" data-id="${e.id}">✏️ Modifier cet engagement</button>
    </div>`;
  }
  async act_rouvrir(d) {
    const e = structuredClone(this._eng(d.id)); EngagementRules.rouvrir(e);
    await this.store.saveEngagement(e); this.toast("Engagement remis en cours.");
  }

  /* ================= modifier un engagement déjà enregistré ================= */
  act_modifier(d) {
    const e = this._eng(d.id);
    if (!e) return this.toast("Cet engagement n'existe plus.", "err");
    if (e.statut === STATUT.ANNULE) return this.toast("Cet engagement a été remplacé : modifiez le nouveau.", "err");
    const c = this.store.clientMap().get(e.s);
    const autres = c ? U.phones(c.p).filter((x) => x !== e.p) : [];
    this._mod = {
      id: e.id, pen: e.penalite ? e.penalite.type : "",
      tranches: e.tranches.map((t) => ({ id: t.id || U.uid(), date: t.date, du: t.statut === "paye" ? t.montant : EngagementRules.du(t), verse: t.statut === "paye" ? 0 : t.verse || 0, paye: t.statut === "paye" }))
    };
    this.sheet(`
      <div class="sheet-head"><h3>Modifier l'engagement</h3><button class="x" data-act="closeSheet">✕</button></div>
      <div class="client-box"><b>${U.esc(U.title(e.n))}</b><small>Contrat ${U.esc(e.s)} · ${U.esc(LIBELLE_STATUT[e.statut] || "")} · noté le ${U.esc(U.fmtDateTime(e.creeLe))}</small></div>
      ${e.manuel ? `<label>Nom du client<input id="m-n" value="${U.esc(e.n)}"></label>
        <label>N° de contrat<input id="m-s" inputmode="numeric" value="${U.esc(e.s)}"></label>` : ""}
      <label>Téléphone du client<input id="m-p" inputmode="tel" value="${U.esc(U.phoneDisplay(e.p))}" placeholder="6XX XX XX XX"></label>
      ${autres.length ? `<div class="chips"><span class="muted small">Dans le fichier :</span>${autres.map((x) => `<button class="chip" data-act="modTel" data-v="${U.phoneDisplay(x)}">${U.phoneDisplay(x)}</button>`).join("")}</div>` : ""}
      <label>Versé au guichet le jour de l'engagement (F)<input id="m-v" inputmode="numeric" value="${e.verseGuichet || ""}" placeholder="0"></label>
      <h4>Tranches</h4>
      <p class="muted small">Le montant affiché est ce qui reste à verser. Cochez « payée » si le client a réglé.</p>
      <div id="m-tranches"></div>
      <button class="btn block" data-act="modAjout">+ Ajouter une tranche</button>
      <h4>Pénalité</h4>
      <div class="chips" id="m-pen">
        <button class="chip ${!e.penalite ? "on" : ""}" data-act="modPen" data-v="">Aucune</button>
        ${Object.entries(PENALITES).map(([k, p]) => `<button class="chip ${e.penalite && e.penalite.type === k ? "on" : ""}" data-act="modPen" data-v="${k}">${p.label} ${U.money(p.montant)}</button>`).join("")}
      </div>
      <label class="check" id="m-pen-paye-box" ${e.penalite ? "" : "hidden"}><input type="checkbox" id="m-pen-paye" ${e.penalite && e.penalite.payee ? "checked" : ""}> Pénalité payée</label>
      ${e.statut === STATUT.NON_TENU ? `<label class="check"><input type="checkbox" id="m-rouvrir"> Remettre l'engagement en cours (il n'ira plus en coupure)</label>` : ""}
      <label>Note<input id="m-note" value="${U.esc(e.note || "")}" placeholder="ex. attend son salaire"></label>
      <p class="err" id="m-err"></p>
      <div class="sticky-save"><button class="btn primary block big" data-act="modOk" data-id="${e.id}">Enregistrer les modifications</button></div>`, "tall");
    this._renderModTranches();
  }
  act_modTel(d) { const i = document.getElementById("m-p"); if (i) i.value = d.v; }
  act_modPen(d) {
    if (!this._mod) return;
    this._mod.pen = d.v || "";
    document.querySelectorAll("#m-pen .chip").forEach((c) => c.classList.toggle("on", (c.dataset.v || "") === this._mod.pen));
    const box = document.getElementById("m-pen-paye-box"); if (box) box.hidden = !this._mod.pen;
  }
  act_modAjout() {
    const m = this._mod; if (!m) return;
    if (m.tranches.length >= 12) return this.toast("12 tranches au maximum.", "err");
    const der = m.tranches[m.tranches.length - 1];
    const base = der && der.date > this.today ? der.date : this.today;
    m.tranches.push({ id: U.uid(), date: U.addDays(base, 7), du: 0, verse: 0, paye: false, nouvelle: true });
    this._renderModTranches();
  }
  act_modSuppr(d) {
    const m = this._mod; if (!m) return;
    if (m.tranches.length <= 1) return this.toast("Il faut garder au moins une tranche.", "err");
    m.tranches.splice(Number(d.i), 1);
    this._renderModTranches();
  }
  _renderModTranches() {
    const box = document.getElementById("m-tranches"); if (!box || !this._mod) return;
    const m = this._mod;
    box.innerHTML = m.tranches.map((t, i) => `
      <div class="tranche mod ${t.paye ? "paye" : ""}">
        <span class="n">${i + 1}</span>
        <input type="date" value="${U.esc(t.date)}" data-i="${i}" data-f="date" aria-label="Date de la tranche ${i + 1}">
        <input inputmode="numeric" value="${t.du || ""}" data-i="${i}" data-f="du" placeholder="Montant" aria-label="Montant de la tranche ${i + 1}">
        <label class="check mini"><input type="checkbox" data-i="${i}" data-f="paye" ${t.paye ? "checked" : ""}> payée</label>
        <button class="btn icon mini" data-act="modSuppr" data-i="${i}" aria-label="Retirer la tranche ${i + 1}">✕</button>
        ${t.verse ? `<small class="ok-t">Déjà versé ${U.money(t.verse)} sur cette tranche</small>` : ""}
      </div>`).join("");
    box.querySelectorAll("input").forEach((inp) => inp.addEventListener(inp.type === "checkbox" ? "change" : "input", () => {
      const t = m.tranches[inp.dataset.i]; if (!t) return;
      if (inp.dataset.f === "date") t.date = inp.value;
      else if (inp.dataset.f === "du") t.du = Math.round(U.toNumber(inp.value));
      else { t.paye = inp.checked; inp.closest(".tranche").classList.toggle("paye", inp.checked); }
    }));
  }
  async act_modOk(d) {
    const e0 = this._eng(d.id), m = this._mod, err = document.getElementById("m-err");
    if (!e0 || !m) return this.closeSheet();
    const e = structuredClone(e0);
    const now = new Date().toISOString(), par = this.store.user.nom;
    const quoi = [];
    if (e.manuel) {
      const n = document.getElementById("m-n").value.trim(), s = document.getElementById("m-s").value.replace(/\D/g, "");
      if (!n || !s) return (err.textContent = "Indiquez le nom et le n° de contrat.");
      if (n !== e.n) { quoi.push("nom"); e.n = n; }
      if (s !== e.s) { quoi.push("contrat"); e.s = s; }
    }
    const brut = document.getElementById("m-p").value.trim(), tel = U.phone(brut);
    if (brut && !tel) return (err.textContent = "Numéro de téléphone invalide (9 chiffres commençant par 6).");
    const avaitNumero = !!U.phone(e.p);
    if ((tel || "") !== (e.p || "")) {
      e.historiqueTel = [...(e.historiqueTel || []), { ancien: e.p || "", le: now, par }];
      e.p = tel; quoi.push(tel ? (avaitNumero ? "numéro changé" : "numéro ajouté") : "numéro retiré");
    }
    const v = Math.round(U.toNumber(document.getElementById("m-v").value));
    if (v < 0) return (err.textContent = "Le versement au guichet ne peut pas être négatif.");
    if (v !== (e.verseGuichet || 0)) { e.verseGuichet = v; quoi.push("versé au guichet"); }
    // Tranches
    if (!m.tranches.length) return (err.textContent = "Il faut au moins une tranche.");
    if (m.tranches.some((t) => !/^\d{4}-\d{2}-\d{2}$/.test(t.date || ""))) return (err.textContent = "Chaque tranche doit avoir une date.");
    if (m.tranches.some((t) => !(t.du > 0) && !t.paye)) return (err.textContent = "Chaque tranche à payer doit avoir un montant.");
    if (m.tranches.some((t) => t.paye && !(t.du > 0))) return (err.textContent = "Indiquez le montant de chaque tranche payée.");
    const anciennes = new Map(e.tranches.map((t) => [t.id, t]));
    const nouvelles = m.tranches.map((x) => {
      const t = { ...(anciennes.get(x.id) || { id: x.id, statut: "attente" }) };
      const avant = JSON.stringify([t.date, t.statut === "paye" ? t.montant : EngagementRules.du(t), t.statut]);
      t.date = x.date;
      if (x.paye) {
        t.montant = x.du;
        if (t.statut !== "paye") { t.statut = "paye"; t.payeLe = now; t.source = "manuel"; t.par = par; delete t.verse; }
      } else {
        t.montant = x.du + (x.verse || 0); // le montant affiché est le reste : on garde l'acompte déjà reçu
        if (t.statut === "paye") { t.statut = "attente"; delete t.payeLe; delete t.source; delete t.par; }
      }
      if (!anciennes.has(x.id)) quoi.push("tranche ajoutée");
      else if (avant !== JSON.stringify([t.date, t.statut === "paye" ? t.montant : EngagementRules.du(t), t.statut])) quoi.push("tranche " + (m.tranches.indexOf(x) + 1));
      return t;
    }).sort((a, b) => a.date.localeCompare(b.date));
    if (nouvelles.length < e.tranches.length) quoi.push("tranche retirée");
    e.tranches = nouvelles;
    // Pénalité
    const penPaye = !!document.getElementById("m-pen-paye")?.checked;
    if ((m.pen || "") !== (e.penalite ? e.penalite.type : "")) {
      e.penalite = m.pen ? { type: m.pen, montant: PENALITES[m.pen].montant, payee: penPaye, ...(penPaye ? { payeeLe: now, par } : {}) } : null;
      quoi.push(m.pen ? "pénalité" : "pénalité retirée");
    } else if (e.penalite && penPaye !== !!e.penalite.payee) {
      e.penalite = { ...e.penalite, payee: penPaye, ...(penPaye ? { payeeLe: now, par } : { payeeLe: null, par: null }) };
      quoi.push(penPaye ? "pénalité payée" : "pénalité non payée");
    }
    const note = document.getElementById("m-note").value.trim();
    if (note !== (e.note || "")) { e.note = note; quoi.push("note"); }
    if (document.getElementById("m-rouvrir")?.checked) { EngagementRules.rouvrir(e); quoi.push("remis en cours"); }
    EngagementRules.recalculerStatut(e);
    if (!quoi.length) { this.closeSheet(); return this.toast("Aucune modification."); }
    e.modifs = [...(e.modifs || []), { le: now, par, quoi: [...new Set(quoi)].join(", ") }];
    e.majLe = now;
    try { await this.store.saveEngagement(e); }
    catch (x) { console.error(x); return (err.textContent = "Modification non enregistrée. " + U.messageErreur(x)); }
    this._mod = null;
    if (tel && !avaitNumero) return this._apresNumero(e, false);
    this.closeSheet();
    this.toast(e.statut === STATUT.SOLDE ? "Modifications enregistrées : engagement soldé." : "Modifications enregistrées.");
  }

  /* ================= onglet Bilan ================= */
  view_bilan() {
    const onglets = `${this._voletBar()}
      <div class="seg bilan-vue" role="group" aria-label="Vue du bilan">
        <button class="${this.bilanVue === "resume" ? "on" : ""}" data-act="bilanVue" data-v="resume">Résumé</button>
        <button class="${this.bilanVue === "rapport" ? "on" : ""}" data-act="bilanVue" data-v="rapport">Rapport détaillé</button></div>`;
    return onglets + (this.bilanVue === "rapport" ? this._rapport() : this._bilanResume());
  }
  act_bilanVue(d) { this.bilanVue = d.v === "rapport" ? "rapport" : "resume"; this.renderView(); }
  _bilanResume() {
    const engs = this._engs();
    const s = Stats.calc(engs, this.today);
    const F = { en_cours: "En cours", retard: "En retard", solde: "Soldés", non_tenu: "Non tenus" };
    const list = engs.filter((e) => {
      if (this.bilanFiltre === "retard") return EngagementRules.bucket(e, this.today) === "retard";
      return e.statut === this.bilanFiltre;
    }).sort((a, b) => String(EngagementRules.focus(a)?.date || b.creeLe).localeCompare(String(EngagementRules.focus(b)?.date || a.creeLe)));
    const agents = Object.entries(s.parAgent).sort((a, b) => b[1].crees - a[1].crees);
    return `
      ${this._resultats()}
      <h4>Détail</h4>
      <div class="tiles">
        <div class="tile"><span>Engagements en cours</span><b>${s.enCours}</b><small>${U.money(s.resteEnCours)} attendus</small></div>
        <div class="tile"><span>Taux de respect</span><b>${s.taux === null ? "—" : s.taux + " %"}</b><small>${s.tenues}/${s.echues} tranches échues payées</small></div>
        <div class="tile good"><span>Récupéré grâce aux engagements</span><b>${U.money(s.total)}</b><small>dont ${U.money(s.guichet)} versés au guichet · ${s.soldes} soldé(s)</small></div>
        <div class="tile bad"><span>En retard</span><b>${s.retard}</b><small>${U.money(s.montantRetard)} · ${s.nonTenus} non tenu(s)</small></div>
        <div class="tile"><span>Attendu sous 7 jours</span><b>${U.money(s.montantSemaine)}</b><small>dont ${U.money(s.montantJour)} aujourd'hui</small></div>
        <div class="tile"><span>Pénalités</span><b>${U.money(s.pen.montantPaye)}</b><small>${s.pen.payees}/${s.pen.n} payée(s) · ${U.money(s.pen.montantAttente)} en attente</small></div>
        <div class="tile"><span>Notés ces 7 derniers jours</span><b>${s.crees7j}</b><small>engagements</small></div>
      </div>
      ${agents.length ? `<h4>Par agent</h4><table class="tbl"><tr><th>Agent</th><th>Notés</th><th>Soldés</th><th>Non tenus</th><th>Récupéré</th></tr>
        ${agents.map(([n, a]) => `<tr><td>${U.esc(n)}</td><td>${a.crees}</td><td>${a.soldes}</td><td>${a.nonTenus}</td><td>${U.money(a.recupere)}</td></tr>`).join("")}</table>` : ""}
      <h4>Liste des engagements</h4>
      <div class="chips">${Object.entries(F).map(([k, l]) => `<button class="chip ${this.bilanFiltre === k ? "on" : ""}" data-act="filtre" data-f="${k}">${l}</button>`).join("")}</div>
      ${list.map((e) => this._engRow(e)).join("") || `<p class="muted">Aucun engagement dans cette liste.</p>`}
      <button class="btn block" data-act="export">⬇ Exporter tout en Excel</button>
      <div class="spacer"></div>`;
  }
  /** Bloc « résultats » : ce qui convainc une hiérarchie (montant récupéré, promesses tenues, évolution). */
  _resultats() {
    const r = Resultats.calc(this._engs(), this.today);
    const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
    const mois = MOIS[U.parseISO(this.today).getMonth()];
    const court = (n) => n >= 1e6 ? (n / 1e6).toLocaleString("fr-FR", { maximumFractionDigits: 1 }) + " M" : n >= 1e3 ? Math.round(n / 1e3) + " k" : String(n);
    const der = r.semaines.length - 1;
    return `<section class="panel res">
      <h3>Résultats des engagements</h3>
      <div class="tiles">
        <div class="tile good"><span>Récupéré en ${mois}</span><b>${U.money(r.mois)}</b><small>${r.moisGuichet ? `dont ${U.money(r.moisGuichet)} versés au guichet` : "tranches payées et versements du guichet"}</small></div>
        <div class="tile"><span>Promesses tenues</span><b>${r.tauxTenus === null ? "—" : r.tauxTenus + " %"}</b><small>${r.soldes} soldée(s), ${r.nonTenus} non tenue(s)</small></div>
      </div>
      <h4>Récupéré par semaine</h4>
      <div class="bars" role="img" aria-label="Montant récupéré par semaine sur 8 semaines">
        ${r.semaines.map((w, i) => `<button class="bar" data-act="barInfo" data-t="Semaine du ${U.esc(U.fmtDate(w.du))} : ${U.money(w.montant)}" title="Semaine du ${U.esc(U.fmtDate(w.du))} : ${U.money(w.montant)}">
          <em>${i === der || (w.montant === r.max && w.montant > 0) ? court(w.montant) : ""}</em>
          <span style="height:${w.montant ? Math.max(3, Math.round((100 * w.montant) / r.max)) : 0}%"></span>
          <small>${U.parseISO(w.du).getDate()}/${U.parseISO(w.du).getMonth() + 1}</small></button>`).join("")}
      </div>
      <p class="muted small">Appuyez sur une barre pour voir le montant. ${r.tauxATemps === null ? "" : `${r.tauxATemps} % des tranches payées l'ont été à la date promise ou avant.`}</p>
      <button class="btn block" data-act="partagerBilan">📤 Partager ce bilan (WhatsApp, e-mail…)</button>
    </section>`;
  }
  /* ---- rapport détaillé ---- */
  _calcRapport() {
    const ref = this.store.reference;
    const code = this.rapportPeriode === "reference" && !ref ? "mois" : this.rapportPeriode;
    const p = Rapport.periode(code, this.today, ref && ref.le);
    const r = Rapport.calc(this._engs(), p);
    r.reference = ref ? Reference.comparer(ref, this.store.clients, this.store.engagements.filter((e) => this._vEng(e)), this.volet) : null;
    const titre = Rapport.PERIODES[code] + (p.du ? ` (${U.fmtDateLong(p.du)}${p.du !== p.au ? " au " + U.fmtDateLong(p.au) : ""})` : "") + (this.volet !== "tout" ? " · " + Volet.LIBELLES[this.volet] : "");
    return { r, code, titre };
  }
  _rapport() {
    const { r, code, titre } = this._calcRapport();
    const ref = this.store.reference;
    const pct = (x) => (x === null || x === undefined ? "—" : x + " %");
    const E = r.encaissements;
    return `
      <div class="chips">${Object.entries(Rapport.PERIODES).filter(([k]) => k !== "reference" || ref).map(([k, l]) => `<button class="chip ${code === k ? "on" : ""}" data-act="rapportPeriode" data-v="${k}">${l}</button>`).join("")}</div>
      <p class="muted small">${U.esc(titre)}</p>
      <section class="panel">
        <h3>Encaissements</h3>
        <div class="tiles">
          <div class="tile good"><span>Total encaissé</span><b>${U.money(E.total)}</b><small>${E.lignes.length} paiement(s)</small></div>
          <div class="tile"><span>Versé au guichet</span><b>${U.money(E.guichet)}</b><small>le jour de l'engagement</small></div>
          <div class="tile"><span>Tranches et acomptes</span><b>${U.money(E.tranches + E.plus)}</b><small>${E.plus ? `dont ${U.money(E.plus)} au-delà des promesses` : "payés après l'engagement"}</small></div>
          <div class="tile"><span>Pénalités</span><b>${U.money(E.penalites)}</b><small>payées</small></div>
        </div>
        ${E.parJour.length ? `<details><summary>Par jour (${E.parJour.length})</summary><table class="tbl">${E.parJour.map((j) => `<tr><td>${U.esc(U.fmtDate(j.date))}</td><td><b>${U.money(j.montant)}</b></td></tr>`).join("")}</table></details>` : ""}
        ${E.lignes.length ? `<details><summary>Détail des paiements</summary><table class="tbl small"><tr><th>Date</th><th>Client</th><th>Montant</th></tr>${E.lignes.slice(0, 200).map((l) => `<tr><td>${U.esc(U.fmtDateLong(l.date))}</td><td>${U.esc(U.title(l.n))}<br><small>${U.esc(l.nature)}${l.par ? " · " + U.esc(l.par) : ""}</small></td><td><b>${U.money(l.montant)}</b></td></tr>`).join("")}</table>${E.lignes.length > 200 ? `<p class="muted small">Les ${E.lignes.length - 200} autres sont dans l'export Excel.</p>` : ""}</details>` : `<p class="muted small">Aucun paiement sur cette période.</p>`}
      </section>
      <section class="panel">
        <h3>Montants épongés</h3>
        <div class="tiles"><div class="tile good"><span>Engagements soldés</span><b>${r.eponges.n}</b><small>${U.money(r.eponges.total)} réglés au total</small></div></div>
        ${r.eponges.lignes.length ? `<details><summary>Voir les clients soldés</summary><table class="tbl small"><tr><th>Soldé le</th><th>Client</th><th>Montant</th></tr>${r.eponges.lignes.slice(0, 200).map((l) => `<tr><td>${U.esc(U.fmtDateLong(l.date))}</td><td>${U.esc(U.title(l.n))}<br><small>Contrat ${U.esc(l.s)}</small></td><td><b>${U.money(l.montant)}</b></td></tr>`).join("")}</table></details>` : ""}
      </section>
      <section class="panel">
        <h3>Qui a relancé</h3>
        ${r.relances.length ? `<table class="tbl"><tr><th>Agent</th><th>Relances</th><th>Clients</th><th>Encaissé après</th></tr>
          ${r.relances.map((a) => `<tr><td>${U.esc(a.nom)}<br><small>${[a.whatsapp ? a.whatsapp + " WhatsApp" : "", a.sms ? a.sms + " SMS" : "", a.appel ? a.appel + " appel(s)" : "", a.visite ? a.visite + " visite(s)" : ""].filter(Boolean).join(" · ")}</small></td><td>${a.total}</td><td>${a.clients}</td><td><b>${U.money(a.encaisse)}</b></td></tr>`).join("")}</table>
          <p class="muted small">« Encaissé après » : chaque paiement est compté pour le dernier agent qui a relancé le client avant ce paiement.</p>` : `<p class="muted small">Aucune relance sur cette période.</p>`}
      </section>
      <section class="panel">
        <h3>Relancés ou seulement enregistrés</h3>
        <table class="tbl"><tr><th></th><th>Clients</th><th>Encaissé</th><th>Tenus</th></tr>
          ${r.groupes.map((g, i) => `<tr class="${i === r.groupes.length - 1 ? "total" : ""}"><td>${U.esc(g.libelle)}<br><small>moyenne ${U.money(g.moyenne)} par client</small></td><td>${g.n}</td><td><b>${U.money(g.encaisse)}</b></td><td>${pct(g.taux)}</td></tr>`).join("")}</table>
        <p class="muted small">Compare ce que rapportent les clients relancés à ceux qui ont seulement été enregistrés.</p>
      </section>
      ${this._blocReference(r.reference)}
      <div class="row-btns"><button class="btn" data-act="rapportPartager">📤 Partager</button><button class="btn" data-act="rapportExport">⬇ Excel</button></div>
      <div class="spacer"></div>`;
  }
  _blocReference(R) {
    if (!R) {
      const m = this.store.referenceMeta;
      return `<section class="panel"><h3>Base de référence</h3><p class="muted small">${m && m.desactiveLe ? `Aucune base active (la dernière a été désactivée le ${U.esc(U.fmtDateTime(m.desactiveLe))}).` : "Aucune base de référence active."} ${this.store.isAdmin ? "Activez-la dans Admin quand vous voulez un point de départ." : "L'administrateur peut en activer une."}</p></section>`;
    }
    const pct = (x) => (x === null || x === undefined ? "—" : x + " %");
    return `<section class="panel">
      <h3>Depuis la base de référence</h3>
      <p class="muted small">Point de départ activé le ${U.esc(U.fmtDateTime(R.le))} par ${U.esc(R.par || "")}${R.fichier ? " · " + U.esc(R.fichier) : ""}.</p>
      <div class="tiles">
        <div class="tile good"><span>Récupéré depuis</span><b>${U.money(R.total.recupere)}</b><small>${pct(R.total.taux)} de ${U.money(R.total.montantRef)}</small></div>
        <div class="tile"><span>Clients soldés</span><b>${R.total.soldes}</b><small>sur ${R.total.n} clients de la référence</small></div>
        <div class="tile"><span>Encore dû</span><b>${U.money(R.total.resteAujourdhui)}</b><small>sur les factures de la référence</small></div>
        <div class="tile"><span>Nouveaux clients</span><b>${R.nouveaux.n}</b><small>${U.money(R.nouveaux.montant)} apparus depuis</small></div>
      </div>
      <table class="tbl"><tr><th></th><th>Clients</th><th>Récupéré</th><th>%</th></tr>
        ${R.groupes.map((g) => `<tr><td>${U.esc(g.libelle)}<br><small>${g.soldes} soldé(s)</small></td><td>${g.n}</td><td><b>${U.money(g.recupere)}</b></td><td>${pct(g.taux)}</td></tr>`).join("")}</table>
      <p class="muted small">Seules les factures présentes dans la référence comptent : une nouvelle facture ne change pas le calcul.</p>
    </section>`;
  }
  act_rapportPeriode(d) { if (Rapport.PERIODES[d.v]) { this.rapportPeriode = d.v; this.renderView(); } }
  async act_rapportPartager() {
    const { r, titre } = this._calcRapport();
    const txt = Rapport.texte(r, titre, this.store.config.agence || "");
    try {
      if (navigator.share) await navigator.share({ title: "Rapport Engagé", text: txt });
      else { await navigator.clipboard.writeText(txt); this.toast("Rapport copié : collez-le dans WhatsApp ou un e-mail."); }
    } catch (e) { if (e.name !== "AbortError") this.toast("Partage impossible. " + U.messageErreur(e), "err"); }
  }
  async act_rapportExport() {
    const { r, titre } = this._calcRapport();
    try { await ExportService.exporterRapport(r, titre); this.toast("Rapport Excel téléchargé."); }
    catch (e) { console.error(e); this.toast("Export impossible. " + U.messageErreur(e), "err"); }
  }
  act_barInfo(d) { this.toast(d.t); }
  async act_partagerBilan() {
    const engs = this._engs();
    const s = Stats.calc(engs, this.today), r = Resultats.calc(engs, this.today);
    const txt = [`Engagé · ${this.store.config.agence || ""} · bilan au ${U.fmtDateLong(this.today)}${this.volet !== "tout" ? " · volet " + Volet.LIBELLES[this.volet] : ""}`,
      `• Récupéré grâce aux engagements : ${U.money(s.total)} (dont ${U.money(r.mois)} ce mois-ci)`,
      `• Promesses tenues : ${r.tauxTenus === null ? "pas encore mesurable" : r.tauxTenus + " %"} (${r.soldes} soldées, ${r.nonTenus} non tenues)`,
      `• Tranches échues payées : ${s.taux === null ? "—" : s.taux + " %"}`,
      `• Engagements en cours : ${s.enCours}, soit ${U.money(s.resteEnCours)} attendus`,
      `• En retard aujourd'hui : ${s.retard} (${U.money(s.montantRetard)})`].join("\n");
    try {
      if (navigator.share) await navigator.share({ title: "Bilan Engagé", text: txt });
      else { await navigator.clipboard.writeText(txt); this.toast("Bilan copié : collez-le dans WhatsApp ou un e-mail."); }
    } catch (e) { if (e.name !== "AbortError") this.toast("Partage impossible. " + U.messageErreur(e), "err"); }
  }
  act_filtre(d) { this.bilanFiltre = d.f; this.renderView(); }
  async act_export() {
    const l = this._engs().filter((e) => e.statut !== STATUT.ANNULE);
    if (!l.length) return this.toast("Aucun engagement à exporter.");
    try { await ExportService.exporter(l); this.toast("Fichier Excel téléchargé."); }
    catch (e) { console.error(e); this.toast("Export impossible. " + U.messageErreur(e), "err"); }
  }

  /* ================= compte ================= */
  act_compte() {
    const u = this.store.user;
    this.sheet(`
      <div class="sheet-head"><h3>${U.esc(u.nom)}</h3><button class="x" data-act="closeSheet">✕</button></div>
      <p class="muted">Code agent ${U.esc(u.code)} · ${u.role === "admin" ? "administrateur" : "agent"} · ${this.store.mode === "demo" ? "mode démo (cet appareil)" : "base partagée"} · v${ENGAGE_CONFIG.VERSION}</p>
      <h4>Changer mon PIN</h4>
      <div class="two"><label>Ancien PIN<input id="cp-old" type="password" inputmode="numeric" maxlength="6"></label>
      <label>Nouveau PIN<input id="cp-new" type="password" inputmode="numeric" maxlength="6"></label></div>
      <p class="err" id="cp-err"></p>
      <button class="btn block" data-act="changePin">Changer le PIN</button>
      ${this.store.notifPossible ? `<h4>Notifications du matin (7h30)</h4>
        ${Notification.permission === "granted" && localStorage.getItem("engage_notif") === "1"
          ? `<p class="small ok-t">Activées sur cet appareil.</p><button class="btn block" data-act="notifOff">Désactiver sur cet appareil</button>`
          : Notification.permission === "denied" ? `<p class="small warn-t">Bloquées dans Chrome : menu ⋮ > Paramètres > Notifications, puis autorisez ce site.</p>`
          : `<button class="btn primary block" data-act="notifOn">🔔 Activer les notifications</button>`}` : ""}
      <button class="btn danger block" data-act="logout">Se déconnecter</button>`);
  }
  async act_changePin() {
    const o = document.getElementById("cp-old").value, n = document.getElementById("cp-new").value, err = document.getElementById("cp-err");
    if (!/^\d{4,6}$/.test(n)) return (err.textContent = "Le nouveau PIN doit faire 4 à 6 chiffres.");
    try { await this.store.changeMyPin(o, n); this.closeSheet(); this.toast("PIN modifié."); } catch (e) { err.textContent = U.messageErreur(e); }
  }
  async act_logout() { await this.store.logout(); this.closeSheet(); this.tab = "relances"; this.renderLogin(); }

  /* ================= onglet Admin ================= */
  view_admin() {
    if (!this.store.isAdmin) return `<p>Réservé à l'administrateur.</p>`;
    const m = this.store.clientsMeta;
    const cfg = this.store.config;
    return `
      <section class="panel">
        <h3>1. Fichier des impayés du jour</h3>
        <p class="muted small">Source unique : l'export par facture « UNPAID_FOR_DIVISION_DPC_ESEKA » (dossier depot). Colonnes obligatoires : SERVICE_NO, CUST_NAME, BILL_NO, DUE_AMT. Les paiements sont détectés facture par facture. À faire depuis l'ordinateur du bureau, chaque matin.</p>
        ${m ? `<p class="small">Fichier actuel : <b>${U.esc(m.fileName || "")}</b>${m.agence ? " · " + U.esc(m.agence) : ""} · ${m.count} clients · ${U.money(m.montantTotal || 0)} · importé ${U.fmtDateTime(m.importedAt)} par ${U.esc(m.importedBy || "")}</p>` : `<p class="banner warn">Aucun fichier importé pour l'instant.</p>`}
        <label class="file"><input type="file" id="imp-file" accept=".xlsx,.xls,.xlsm,.csv"><span>Choisir le fichier Excel…</span></label>
        <div id="imp-zone"></div>
      </section>
      ${this._adminReference()}
      <section class="panel">
        <h3>3. Agents</h3>
        <div id="ag-list"><p class="muted small">Chargement…</p></div>
        <h4>Ajouter un agent</h4>
        <div class="three"><label>Code<input id="ag-code" inputmode="numeric" maxlength="4" placeholder="01"></label>
        <label>Nom<input id="ag-nom" placeholder="ex. Paul"></label>
        <label>PIN de départ<input id="ag-pin" inputmode="numeric" maxlength="6" placeholder="4-6 chiffres"></label></div>
        <p class="err" id="ag-err"></p>
        <button class="btn primary block" data-act="addAgent">Créer l'accès</button>
        <p class="muted small">L'agent se connecte avec son code et ce PIN, puis peut changer son PIN dans son compte.</p>
      </section>
      <section class="panel">
        <h3>4. Messages WhatsApp</h3>
        <p class="muted small">Mots remplacés automatiquement : {nom} (devient « Mme (M.) » suivi du nom du client), {nomseul} (le nom sans « Mme (M.) »), {montant} (ce qui reste à verser, toujours actualisé), {date} {contrat} {agence} {echeancier} {reste} {dejaverse}</p>
        <label>Nom de l'agence dans les messages<input id="cfg-agence" value="${U.esc(cfg.agence)}"></label>
        ${Object.entries(Messages.TYPES).map(([k, l]) => `<label>${l}<textarea id="cfg-${k}" rows="4">${U.esc(cfg.templates[k] || DEFAULT_TEMPLATES[k] || "")}</textarea></label>`).join("")}
        <button class="btn block" data-act="saveCfg">Enregistrer les messages</button>
      </section>
      <section class="panel">
        <h3>5. Notifications du matin</h3>
        <p class="muted small">Chaque matin vers 7h30, chaque agent qui les a activées reçoit le nombre de relances du jour et des échéances du lendemain. Vous recevez aussi la liste des promesses non tenues la veille. L'envoi est fait par une tâche GitHub gratuite (voir le guide « Notifications » du dépôt).</p>
        <label>Clé Web Push (Firebase > Paramètres du projet > Cloud Messaging > Certificats Web Push)<input id="cfg-vapid" value="${U.esc(cfg.vapidKey || "")}" placeholder="BK…" autocomplete="off"></label>
        <button class="btn block" data-act="saveVapid">Enregistrer la clé</button>
        <div id="notif-list"><p class="muted small">Chargement…</p></div>
      </section>
      <section class="panel">
        <h3>6. Historique des imports</h3><div id="imp-hist"><p class="muted small">Chargement…</p></div>
      </section>
      ${this.store.mode === "demo" ? `<section class="panel"><h3>Mode démo</h3><p class="muted small">Les données restent dans ce navigateur. Pour partager avec les agents, il faudra activer Firebase (voir le guide).</p><button class="btn danger block" data-act="resetDemo">Tout effacer (démo)</button></section>` : ""}
      <div class="spacer"></div>`;
  }
  /** Admin : base de référence, toujours activée ou désactivée à la main. */
  _adminReference() {
    const m = this.store.referenceMeta, ref = this.store.reference, f = this.store.clientsMeta;
    const hist = (m && m.historique) || [];
    return `<section class="panel">
      <h3>2. Base de référence</h3>
      <p class="muted small">Le point de départ de toutes les comparaisons du rapport détaillé. Rien ne se fait tout seul : c'est vous qui l'activez, et vous seul pouvez la désactiver pour en activer une nouvelle.</p>
      ${ref ? `<p class="banner ok">Active depuis le ${U.esc(U.fmtDateTime(ref.le))} (par ${U.esc(ref.par || "")}) · ${ref.count} clients · ${U.money(ref.montant)}${ref.montantFraude ? ` (conso ${U.money(ref.montantConso)}, fraude ${U.money(ref.montantFraude)})` : ""}${ref.fichier ? "<br><small>" + U.esc(ref.fichier) + "</small>" : ""}</p>
        <div class="row-btns"><button class="btn danger" data-act="refDesactiver">Désactiver</button>${f ? `<button class="btn" data-act="refActiver">Remplacer par le fichier actuel</button>` : ""}</div>`
      : `<p class="banner warn">Aucune base de référence active.</p>
        ${f ? `<button class="btn primary block" data-act="refActiver">Activer le fichier actuel comme point de départ</button>
          <p class="muted small">Fichier actuel : ${U.esc(f.fileName || "")} · ${f.count} clients · importé ${U.esc(U.fmtDateTime(f.importedAt))}</p>` : `<p class="muted small">Importez d'abord le fichier des impayés.</p>`}`}
      ${hist.length ? `<details><summary>Anciennes bases (${hist.length})</summary><ul class="rel">${hist.map((h) => `<li>${U.esc(U.fmtDateTime(h.le))} → ${U.esc(U.fmtDateTime(h.finLe))} · ${h.count || 0} clients · ${U.money(h.montant || 0)}</li>`).join("")}</ul></details>` : ""}
    </section>`;
  }
  act_refActiver() {
    const f = this.store.clientsMeta;
    if (!f || !this.store.clients.length) return this.toast("Importez d'abord le fichier des impayés.", "err");
    const res = Reference.resume(Reference.construire(this.store.clients));
    this.sheet(`<h3>Activer ce point de départ ?</h3>
      <p>Le fichier importé le <b>${U.esc(U.fmtDateTime(f.importedAt))}</b> devient la base de référence : ${res.count} clients, ${U.money(res.montant)} d'impayés${res.montantFraude ? ` (conso ${U.money(res.montantConso)}, fraude ${U.money(res.montantFraude)})` : ""}.</p>
      <p class="muted small">Tous les imports suivants seront comparés à cette base.${this.store.reference ? " L'ancienne base passera dans l'historique." : ""}</p>
      <div class="row-btns"><button class="btn ghost" data-act="closeSheet">Annuler</button><button class="btn primary" data-act="refActiverOk">Oui, activer</button></div>`);
  }
  async act_refActiverOk(d, btn) {
    const f = this.store.clientsMeta;
    if (!f) return this.closeSheet();
    if (btn) { btn.disabled = true; btn.textContent = "Activation…"; }
    const rows = Reference.construire(this.store.clients);
    try {
      await this.store.activerReference({ ...Reference.resume(rows), fichier: f.fileName || "", agence: f.agence || "", fichierLe: f.importedAt }, rows);
    } catch (e) { console.error(e); if (btn) { btn.disabled = false; btn.textContent = "Oui, activer"; } return this.toast("Activation impossible. " + U.messageErreur(e), "err"); }
    this.closeSheet(); this.toast("Base de référence activée."); this.renderView();
  }
  act_refDesactiver() {
    this.sheet(`<h3>Désactiver la base de référence ?</h3>
      <p>Le rapport détaillé n'aura plus de point de départ jusqu'à ce que vous en activiez une nouvelle. Rien n'est effacé : elle reste dans l'historique.</p>
      <div class="row-btns"><button class="btn ghost" data-act="closeSheet">Annuler</button><button class="btn danger" data-act="refDesactiverOk">Désactiver</button></div>`);
  }
  async act_refDesactiverOk() {
    try { await this.store.desactiverReference(); }
    catch (e) { console.error(e); return this.toast("Désactivation impossible. " + U.messageErreur(e), "err"); }
    this.closeSheet(); this.toast("Base de référence désactivée."); this.renderView();
  }
  async _loadAdminAsync() {
    if (!this.store.isAdmin) return;
    document.getElementById("imp-file")?.addEventListener("change", (ev) => this._lireFichier(ev.target.files[0]));
    // L'agent peut avoir quitté l'écran Admin pendant le chargement : on n'écrit que si la zone existe encore.
    const remplir = (id, html) => { const el = document.getElementById(id); if (el) el.innerHTML = html; };
    try {
      const agents = await this.store.listAgents();
      remplir("ag-list", `<table class="tbl"><tr><th>Code</th><th>Nom</th><th>Rôle</th><th></th></tr>${agents.sort((a, b) => a.code.localeCompare(b.code)).map((a) => `
        <tr class="${a.actif ? "" : "off"}"><td>${U.esc(a.code)}</td><td>${U.esc(a.nom)}</td><td>${a.role === "admin" ? "admin" : "agent"}</td>
        <td>${a.role === "admin" ? "" : `<button class="link" data-act="toggleAgent" data-uid="${a.uid}" data-on="${a.actif ? 0 : 1}">${a.actif ? "Désactiver" : "Réactiver"}</button>`}</td></tr>`).join("")}</table>`);
      if (this.store.listTokens) {
        const toks = await this.store.listTokens().catch(() => []);
        remplir("notif-list", toks.length
          ? `<p class="small">Notifications activées : ${toks.map((t) => `<b>${U.esc(t.nom)}</b> (${U.esc(U.fmtDate(U.todayISO(new Date(t.majLe))))})`).join(", ")}</p>`
          : `<p class="muted small">Aucun agent n'a encore activé les notifications.</p>`);
      } else remplir("notif-list", `<p class="muted small">Non disponible en mode démo.</p>`);
      const imps = await this.store.listImports();
      remplir("imp-hist", imps.length ? `<table class="tbl"><tr><th>Quand</th><th>Clients</th><th>Sortis (payé)</th><th>Engag. mis à jour</th></tr>${imps.map((i) => `
        <tr><td>${U.fmtDateTime(i.le)}<br><small>${U.esc(i.par || "")}</small></td><td>${i.total ?? ""}</td><td>${i.sortis ?? 0} · ${U.money(i.montantSortis)}${typeof i.recupereRef === "number" ? `<br><small>${U.money(i.recupereRef)} récupéré depuis la référence</small>` : ""}</td><td>${i.engMaj ?? 0}</td></tr>`).join("")}</table>` : `<p class="muted small">Aucun import.</p>`);
    } catch (e) { console.error(e); this.toast("Une partie de l'écran Admin n'a pas pu se charger. " + U.messageErreur(e, ""), "err"); }
  }
  async _lireFichier(file) {
    const z = document.getElementById("imp-zone");
    if (!file) return;
    z.innerHTML = `<p class="muted">Lecture de « ${U.esc(file.name)} »…</p>`;
    try {
      const feuilles = await ImportService.lire(file);
      const bonnes = feuilles.filter((f) => f.ok && f.clients.length);
      if (!bonnes.length) {
        z.innerHTML = `<p class="banner warn">Ce fichier n'est pas l'export par facture attendu (UNPAID_FOR_DIVISION…). Colonnes obligatoires introuvables : SERVICE_NO, CUST_NAME, BILL_NO, DUE_AMT.</p>`;
        return;
      }
      this._imp = { file, bonnes, sel: 0 };
      this._renderImport();
    } catch (e) { console.error(e); z.innerHTML = `<p class="err">Lecture du fichier impossible. ${U.esc(U.messageErreur(e, "Vérifiez que c'est bien le fichier Excel des impayés."))}</p>`; }
  }
  /** Clients retenus pour l'import (feuille choisie, et agence pour un fichier par facture). */
  _impClients() {
    const f = this._imp.bonnes[this._imp.sel];
    if (f.type !== "factures") return f.clients;
    const a = f.agences.find((x) => x.nom === this._imp.agence) || f.agences[0];
    this._imp.agence = a.nom;
    return a.clients;
  }
  _renderImport() {
    const { bonnes, sel } = this._imp;
    const f = bonnes[sel];
    if (f.type === "factures" && !this._imp.agence) {
      const pref = localStorage.getItem("engage_agenceImport") || this.store.clientsMeta?.agence || "CSC_ESEKA";
      this._imp.agence = (f.agences.find((a) => a.nom === pref) || f.agences.find((a) => /ESEKA/i.test(a.nom)) || f.agences[0]).nom;
    }
    const clients = this._impClients();
    const nbFact = f.type === "factures" ? clients.reduce((n, c) => n + c.i.length, 0) : 0;
    const diff = ImportService.comparer(this.store.clients, clients);
    const engMaj = ImportService.majEngagements(this.store.engagements, clients);
    const solde = engMaj.filter((e) => e.statut === STATUT.SOLDE).length;
    document.getElementById("imp-zone").innerHTML = `
      ${bonnes.length > 1 ? `<label>Feuille à utiliser<select id="imp-sheet">${bonnes.map((b, i) => `<option value="${i}" ${i === sel ? "selected" : ""}>${U.esc(b.name)} (${b.type === "factures" ? "par facture" : b.clients.length + " clients"})</option>`).join("")}</select></label>` : ""}
      ${f.type === "factures" ? `
        <p class="banner ok">Fichier par facture : les paiements seront détectés facture par facture, sans confusion avec les nouvelles factures.</p>
        <label>Agence à importer<select id="imp-agence">${f.agences.map((a) => `<option value="${U.esc(a.nom)}" ${a.nom === this._imp.agence ? "selected" : ""}>${U.esc(a.nom)} (${a.clients.length} clients)</option>`).join("")}</select></label>` : ""}
      <div class="preview">
        <div><b>${diff.total}</b><span>clients en impayé${nbFact ? ` · ${nbFact} factures` : ""}</span></div>
        <div><b>${U.money(diff.montantTotal)}</b><span>montant total</span></div>
        ${this.store.clients.length ? `
        <div class="good"><b>${diff.sortis}</b><span>sortis du fichier (ont payé) · ${U.money(diff.montantSortis)}</span></div>
        <div class="good"><b>${diff.baisses}</b><span>dettes en baisse · ${U.money(diff.montantBaisses)}</span></div>
        <div><b>${diff.nouveaux}</b><span>nouveaux clients</span></div>` : ""}
        <div class="good"><b>${engMaj.length}</b><span>engagement(s) mis à jour, dont ${solde} soldé(s)</span></div>
        ${this.store.reference ? (() => { const R = Reference.comparer(this.store.reference, clients, this.store.engagements); return R ? `<div class="good"><b>${U.money(R.total.recupere)}</b><span>récupéré depuis la base de référence (${R.total.taux ?? 0} %)</span></div>` : ""; })() : ""}
      </div>
      ${this.store.clientsMeta && this.store.clientsMeta.agence && f.type === "factures" && this.store.clientsMeta.agence !== this._imp.agence ? `<p class="banner warn">Attention : la base actuelle est celle de ${U.esc(this.store.clientsMeta.agence)}. Importer une autre agence remplacera sa liste de clients.</p>` : ""}
      ${f.manquantesOpt?.length ? `<p class="small warn-t">Colonnes absentes (facultatives) : ${U.esc(f.manquantesOpt.join(", "))}</p>` : ""}
      <button class="btn primary block big" data-act="appliquerImport">Mettre à jour la base</button>`;
    document.getElementById("imp-sheet")?.addEventListener("change", (ev) => { this._imp.sel = Number(ev.target.value); this._imp.agence = null; this._renderImport(); });
    document.getElementById("imp-agence")?.addEventListener("change", (ev) => { this._imp.agence = ev.target.value; this._renderImport(); });
  }
  async act_appliquerImport(d, btn) {
    const { bonnes, sel, file } = this._imp;
    const f = bonnes[sel];
    btn.disabled = true; btn.textContent = "Mise à jour en cours…";
    try {
      const clients = this._impClients();
      const diff = ImportService.comparer(this.store.clients, clients);
      const engMaj = ImportService.majEngagements(this.store.engagements, clients);
      const meta = { count: clients.length, montantTotal: diff.montantTotal, importedAt: new Date().toISOString(), importedBy: this.store.user.nom,
                     fileName: file.name + " / " + f.name, type: f.type || "clients", agence: f.type === "factures" ? this._imp.agence : (clients[0]?.g || "") };
      await this.store.saveSnapshot(clients, meta);
      if (engMaj.length) await this.store.saveEngagements(engMaj);
      const R = this.store.reference ? Reference.comparer(this.store.reference, clients, this.store.engagements) : null;
      await this.store.addImport({ id: U.uid(), le: meta.importedAt, par: meta.importedBy, fichier: meta.fileName, agence: meta.agence, total: diff.total, sortis: diff.sortis, montantSortis: diff.montantSortis, baisses: diff.baisses, engMaj: engMaj.length,
        ...(R ? { recupereRef: R.total.recupere, tauxRef: R.total.taux } : {}) });
      if (f.type === "factures") localStorage.setItem("engage_agenceImport", this._imp.agence);
      this._imp = null;
      this.toast(`Base mise à jour : ${diff.total} clients, ${engMaj.length} engagement(s) mis à jour.`);
      this.renderView();
    } catch (e) { console.error(e); btn.disabled = false; btn.textContent = "Mettre à jour la base"; this.toast("La mise à jour n'a pas abouti. " + U.messageErreur(e), "err"); }
  }
  async act_addAgent() {
    const code = document.getElementById("ag-code").value.trim().padStart(2, "0");
    const nom = document.getElementById("ag-nom").value.trim();
    const pin = document.getElementById("ag-pin").value.trim();
    const err = document.getElementById("ag-err");
    if (!/^\d{2,4}$/.test(code) || code === ENGAGE_CONFIG.ADMIN_CODE) return (err.textContent = "Code de 2 à 4 chiffres, différent de " + ENGAGE_CONFIG.ADMIN_CODE + ".");
    if (!nom) return (err.textContent = "Indiquez le nom de l'agent.");
    if (!/^\d{4,6}$/.test(pin)) return (err.textContent = "PIN de 4 à 6 chiffres.");
    try { await this.store.createAgent(code, nom, pin); this.toast(`Accès créé pour ${nom} (code ${code}).`); this.renderView(); }
    catch (e) { err.textContent = U.messageErreur(e); }
  }
  async act_toggleAgent(d) { await this.store.setAgentActive(d.uid, d.on === "1"); this.renderView(); }
  async act_saveVapid() {
    const v = document.getElementById("cfg-vapid").value.trim();
    if (v && !/^[A-Za-z0-9_-]{60,120}$/.test(v)) return this.toast("Cette clé ne ressemble pas à une clé Web Push (elle commence souvent par B et fait environ 88 caractères).", "err");
    await this.store.saveConfig({ ...this._cfgBrute(), vapidKey: v }); this.toast(v ? "Clé enregistrée. Les agents peuvent activer les notifications." : "Clé retirée.");
  }
  /** Configuration à enregistrer (garde les réglages déjà présents, comme la clé Web Push). */
  _cfgBrute() { const { ...c } = this.store.config; return JSON.parse(JSON.stringify(c)); }
  async act_saveCfg() {
    const cfg = { ...this._cfgBrute(), agence: document.getElementById("cfg-agence").value.trim(), templates: {} };
    Object.keys(Messages.TYPES).forEach((k) => (cfg.templates[k] = document.getElementById("cfg-" + k).value.trim()));
    await this.store.saveConfig(cfg); this.toast("Messages enregistrés.");
  }
  act_resetDemo() {
    this.sheet(`<h3>Tout effacer ?</h3><p>Engagements, fichier importé et comptes de démo seront supprimés de ce navigateur.</p>
      <div class="row-btns"><button class="btn ghost" data-act="closeSheet">Annuler</button><button class="btn danger" data-act="resetOk">Effacer</button></div>`);
  }
  async act_resetOk() { await this.store.resetDemo(); location.reload(); }
}
