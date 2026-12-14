/* =========================================================
   Engagé — couche de données (programmation orientée objet)
   ---------------------------------------------------------
   Store        : classe de base (interface commune + événements)
   LocalStore   : mode démo, tout reste dans ce navigateur
   FirebaseStore: mode partagé, base Firestore en temps réel
   L'interface utilisateur ne parle qu'à « Store » : elle ne sait
   pas quel mode est utilisé (polymorphisme).
   ========================================================= */

/** Format compact d'un client dans l'instantané des impayés. */
const ClientCodec = {
  toRow: (c) => [c.s, c.n, c.m, c.p, c.a, c.f, c.d, c.z, c.g, c.mo, c.i || null, c.x || null],
  fromRow: (r) => ({ s: r[0], n: r[1], m: r[2], p: r[3], a: r[4], f: r[5], d: r[6], z: r[7], g: r[8], mo: r[9], i: r[10] || null, x: r[11] || null })
};

const DEFAULT_CONFIG = {
  agence: "l'agence d'Eseka",
  templates: {
    confirmation:
      "Bonjour {nom}, merci pour votre passage à {agence}. Vous vous êtes engagé(e) à régler {montant} le {date} (contrat {contrat}).{echeancier} Sans règlement à cette date, la coupure de votre électricité interviendra dans les heures qui suivent. Merci de votre compréhension.",
    rappel:
      "Bonjour {nom}, petit rappel : votre engagement de {montant} arrive à échéance le {date} (contrat {contrat}). Merci de passer régler à {agence} pour éviter la coupure.",
    jourj:
      "Bonjour {nom}, c'est aujourd'hui ({date}) la date de votre engagement de {montant} (contrat {contrat}). Sans règlement aujourd'hui, la coupure interviendra dans les heures qui suivent.",
    retard:
      "Bonjour {nom}, votre engagement de {montant} du {date} (contrat {contrat}) n'a pas été honoré. Votre dossier est transmis pour coupure. Régularisez au plus vite à {agence}.",
    reste:
      "Bonjour {nom}, merci : votre engagement sur le contrat {contrat} est respecté. Il reste {reste} de factures antérieures à régler. Merci de passer à {agence} pour les solder et éviter la coupure."
  }
};

/** Petit stockage local (IndexedDB) : garde la liste des clients sur l'appareil. */
const IDB = {
  _db: null,
  open() {
    return (this._db ||= new Promise((ok, ko) => {
      const r = indexedDB.open("engage", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
    }));
  },
  async get(k) {
    try { const db = await this.open(); return await new Promise((ok) => { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => ok(q.result ?? null); q.onerror = () => ok(null); }); }
    catch { return null; }
  },
  async set(k, v) {
    try { const db = await this.open(); return await new Promise((ok) => { const tx = db.transaction("kv", "readwrite"); tx.objectStore("kv").put(v, k); tx.oncomplete = () => ok(true); tx.onerror = () => ok(false); }); }
    catch { return false; }
  }
};

class Store {
  constructor() {
    this.user = null;          // { uid, code, nom, role }
    this.clients = [];         // instantané des impayés (liste de clients)
    this.clientsMeta = null;   // { count, importedAt, importedBy, fileName }
    this.engagements = [];     // tous les engagements
    this.drafts = [];          // engagements « à compléter » (numéro noté pendant la file d'attente)
    this.config = structuredClone(DEFAULT_CONFIG);
    this.referenceMeta = null; // base de référence : description (active ou non) et historique
    this.reference = null;     // base de référence active : { ...meta, rows } ou null
    this._listeners = {};
  }
  get mode() { return "abstract"; }
  get isAdmin() { return !!this.user && this.user.role === "admin"; }

  on(evt, cb) { (this._listeners[evt] ||= []).push(cb); }
  emit(evt, data) { (this._listeners[evt] || []).forEach((cb) => cb(data)); }

  /** Index des clients par numéro de contrat (SERVICE_NO). */
  clientMap() {
    if (this._mapFor !== this.clients) {
      this._map = new Map(this.clients.map((c) => [c.s, c]));
      this._mapFor = this.clients;
    }
    return this._map;
  }
  mergeConfig(cfg) {
    this.config = { ...DEFAULT_CONFIG, ...(cfg || {}), templates: { ...DEFAULT_CONFIG.templates, ...((cfg || {}).templates || {}) } };
  }
  /** Nouvelle base de référence active ; l'ancienne passe dans l'historique. */
  static metaReference(ancien, meta, user) {
    const historique = (ancien && ancien.historique) || [];
    const precedent = ancien && ancien.actif ? [{ le: ancien.le, par: ancien.par, fichier: ancien.fichier, count: ancien.count, montant: ancien.montant, finLe: new Date().toISOString() }] : [];
    return { ...meta, actif: true, le: new Date().toISOString(), par: user ? user.nom : "", version: U.uid(),
             historique: [...precedent, ...historique].slice(0, 20) };
  }
  static metaReferenceOff(ancien, user) {
    if (!ancien || !ancien.actif) return ancien || null;
    const fin = { le: ancien.le, par: ancien.par, fichier: ancien.fichier, count: ancien.count, montant: ancien.montant, finLe: new Date().toISOString(), finPar: user ? user.nom : "" };
    return { actif: false, desactiveLe: fin.finLe, desactivePar: fin.finPar, historique: [fin, ...(ancien.historique || [])].slice(0, 20) };
  }
  // Méthodes à redéfinir dans les classes filles
  async init() {}
  async restoreSession() { return null; }
  async login() { throw new Error("non implémenté"); }
  async logout() {}
  /** Notifications du matin : non disponibles par défaut (mode démo). */
  get notifPossible() { return false; }
  async enableNotifications() { throw new Error("Notifications disponibles seulement avec la base partagée."); }
}

/* ---------------------------------------------------------
   Mode démo : localStorage
   --------------------------------------------------------- */
class LocalStore extends Store {
  get mode() { return "demo"; }
  _get(k, def) { try { return JSON.parse(localStorage.getItem("engage_" + k)) ?? def; } catch { return def; } }
  _set(k, v) { localStorage.setItem("engage_" + k, JSON.stringify(v)); }

  async init() {
    this._loadAll();
    // Synchronisation entre onglets ouverts sur le même appareil
    window.addEventListener("storage", (e) => {
      if (!e.key || !e.key.startsWith("engage_")) return;
      this._loadAll();
      this.emit("engagements"); this.emit("clients"); this.emit("config"); this.emit("drafts"); this.emit("reference");
    });
  }
  _loadAll() {
    this.clients = this._get("clients", []).map(ClientCodec.fromRow);
    this.clientsMeta = this._get("clientsMeta", null);
    this.engagements = this._get("engagements", []);
    this.drafts = this._get("drafts", []);
    this.mergeConfig(this._get("config", null));
    this.referenceMeta = this._get("referenceMeta", null);
    const rows = this.referenceMeta && this.referenceMeta.actif ? this._get("referenceRows", null) : null;
    this.reference = rows ? { ...this.referenceMeta, rows } : null;
  }
  _agents() { return this._get("agents", []); }

  async hasAdmin() { return this._agents().some((a) => a.role === "admin"); }
  async setupAdmin(nom, pin) {
    const a = { uid: U.uid(), code: ENGAGE_CONFIG.ADMIN_CODE, nom, role: "admin", actif: true, pin: U.hash(pin) };
    this._set("agents", [a]);
    return this.login(a.code, pin);
  }
  async restoreSession() {
    const s = this._get("session", null);
    const a = s && this._agents().find((x) => x.uid === s && x.actif);
    this.user = a ? { uid: a.uid, code: a.code, nom: a.nom, role: a.role } : null;
    return this.user;
  }
  async login(code, pin) {
    const agents = this._agents();
    if (!agents.length) { const e = new Error("Aucun compte"); e.code = "NO_ACCOUNT"; throw e; }
    const a = agents.find((x) => x.code === code);
    if (!a || a.pin !== U.hash(pin)) throw new Error("Code agent ou PIN incorrect.");
    if (!a.actif) throw new Error("Ce compte est désactivé.");
    this._set("session", a.uid);
    this.user = { uid: a.uid, code: a.code, nom: a.nom, role: a.role };
    return this.user;
  }
  async logout() { localStorage.removeItem("engage_session"); this.user = null; }

  async saveSnapshot(clients, meta) {
    this._set("clients", clients.map(ClientCodec.toRow));
    this._set("clientsMeta", meta);
    this.clients = clients; this.clientsMeta = meta;
    this.emit("clients");
  }
  async saveEngagement(e) {
    const list = this._get("engagements", []);
    const i = list.findIndex((x) => x.id === e.id);
    if (i >= 0) list[i] = e; else list.push(e);
    this._set("engagements", list);
    this.engagements = list;
    this.emit("engagements");
  }
  async saveEngagements(arr) {
    const list = this._get("engagements", []);
    const idx = new Map(list.map((x, i) => [x.id, i]));
    arr.forEach((e) => (idx.has(e.id) ? (list[idx.get(e.id)] = e) : list.push(e)));
    this._set("engagements", list);
    this.engagements = list;
    this.emit("engagements");
  }
  async addRelance(id, r) {
    const e = this.engagements.find((x) => x.id === id);
    if (!e) return;
    e.relances = [...(e.relances || []), r];
    await this.saveEngagement(e);
  }
  async saveDraft(d) {
    const l = this._get("drafts", []).filter((x) => x.id !== d.id); l.push(d);
    this._set("drafts", l); this.drafts = l; this.emit("drafts");
  }
  async deleteDraft(id) {
    const l = this._get("drafts", []).filter((x) => x.id !== id);
    this._set("drafts", l); this.drafts = l; this.emit("drafts");
  }
  async listAgents() { return this._agents().map(({ pin, ...a }) => a); }
  async createAgent(code, nom, pin) {
    const agents = this._agents();
    if (agents.some((a) => a.code === code)) throw new Error("Ce code agent existe déjà.");
    agents.push({ uid: U.uid(), code, nom, role: "agent", actif: true, pin: U.hash(pin) });
    this._set("agents", agents);
  }
  async setAgentActive(uid, actif) {
    const agents = this._agents();
    const a = agents.find((x) => x.uid === uid);
    if (a && a.role !== "admin") { a.actif = actif; this._set("agents", agents); }
  }
  async changeMyPin(oldPin, newPin) {
    const agents = this._agents();
    const a = agents.find((x) => x.uid === this.user.uid);
    if (!a || a.pin !== U.hash(oldPin)) throw new Error("Ancien PIN incorrect.");
    a.pin = U.hash(newPin); this._set("agents", agents);
  }
  async saveConfig(cfg) { this._set("config", cfg); this.mergeConfig(cfg); this.emit("config"); }
  async activerReference(meta, rows) {
    const m = Store.metaReference(this.referenceMeta, meta, this.user);
    this._set("referenceRows", rows); this._set("referenceMeta", m);
    this.referenceMeta = m; this.reference = { ...m, rows };
    this.emit("reference");
  }
  async desactiverReference() {
    const m = Store.metaReferenceOff(this.referenceMeta, this.user);
    this._set("referenceMeta", m); localStorage.removeItem("engage_referenceRows");
    this.referenceMeta = m; this.reference = null;
    this.emit("reference");
  }
  async addImport(log) { const l = this._get("imports", []); l.unshift(log); this._set("imports", l.slice(0, 60)); }
  async listImports() { return this._get("imports", []); }
  async resetDemo() {
    Object.keys(localStorage).filter((k) => k.startsWith("engage_")).forEach((k) => localStorage.removeItem(k));
  }
}

/* ---------------------------------------------------------
   Mode partagé : Firebase (Auth + Firestore, temps réel)
   --------------------------------------------------------- */
class FirebaseStore extends Store {
  get mode() { return "firebase"; }
  static SDK = "https://www.gstatic.com/firebasejs/10.12.2/";
  static PART_SIZE = 800; // clients par document (limite Firestore : 1 Mo par document)

  email(code) { return "a" + code + ENGAGE_CONFIG.AUTH_SUFFIX; }
  secret(pin) { return "pin-" + pin + "-engage"; } // Firebase exige au moins 6 caractères

  async init() {
    const cache = IDB.get("snapshot"); // lu pendant le chargement des scripts
    await U.loadScript(FirebaseStore.SDK + "firebase-app-compat.js");
    await Promise.all(["firebase-auth-compat.js", "firebase-firestore-compat.js"].map((f) => U.loadScript(FirebaseStore.SDK + f)));
    const snap = await cache;
    if (snap && snap.meta && Array.isArray(snap.rows)) { this.clients = snap.rows.map(ClientCodec.fromRow); this.clientsMeta = snap.meta; }
    this.app = firebase.initializeApp(ENGAGE_CONFIG.FIREBASE_CONFIG);
    this.auth = firebase.auth();
    this.db = firebase.firestore();
    try { await this.db.enablePersistence({ synchronizeTabs: true }); } catch (e) { /* déjà active ou navigateur non compatible */ }
  }

  async restoreSession() {
    const fbUser = await new Promise((ok) => { const off = this.auth.onAuthStateChanged((u) => { off(); ok(u); }); });
    if (!fbUser) return null;
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem("engage_profil") || "null"); } catch {}
    if (cached && cached.uid === fbUser.uid) {
      // Ouverture immédiate avec le profil mémorisé ; vérification du compte en arrière-plan
      this.user = cached; this._subscribe();
      this._loadProfile(fbUser, false).catch(async (e) => {
        if (e.code === "ACCES") { await this.logout(); location.reload(); }
      });
      return this.user;
    }
    try { return await this._loadProfile(fbUser); } catch { await this.auth.signOut(); return null; }
  }
  async _loadProfile(fbUser, abonner = true) {
    const snap = await this.db.collection("agents").doc(fbUser.uid).get();
    const refus = (m) => { const e = new Error(m); e.code = "ACCES"; return e; };
    if (!snap.exists) throw refus("Compte inconnu. Demandez à l'administrateur de vous créer un accès.");
    const a = snap.data();
    if (!a.actif) throw refus("Ce compte est désactivé.");
    this.user = { uid: fbUser.uid, code: a.code, nom: a.nom, role: a.role };
    localStorage.setItem("engage_profil", JSON.stringify(this.user));
    if (abonner) this._subscribe();
    return this.user;
  }
  async login(code, pin) {
    try {
      const cred = await this.auth.signInWithEmailAndPassword(this.email(code), this.secret(pin));
      return await this._loadProfile(cred.user);
    } catch (e) {
      const c = e.code || "";
      if (code === ENGAGE_CONFIG.ADMIN_CODE && (c === "auth/user-not-found" || c === "auth/invalid-credential" || c === "auth/invalid-login-credentials")) {
        // Peut-être la toute première utilisation : on vérifiera à la création
        const err = new Error("Code agent ou PIN incorrect."); err.code = "MAYBE_SETUP"; throw err;
      }
      if (c.startsWith("auth/too-many")) throw new Error("Trop d'essais. Patientez quelques minutes.");
      if (c.startsWith("auth/network")) throw new Error("Pas de connexion internet pour la première connexion.");
      if (c.startsWith("auth/")) throw new Error("Code agent ou PIN incorrect.");
      throw e;
    }
  }
  async setupAdmin(nom, pin) {
    let cred;
    try {
      cred = await this.auth.createUserWithEmailAndPassword(this.email(ENGAGE_CONFIG.ADMIN_CODE), this.secret(pin));
    } catch (e) {
      if (e.code === "auth/email-already-in-use") throw new Error("L'administrateur existe déjà : vérifiez votre PIN.");
      throw e;
    }
    await this.db.collection("agents").doc(cred.user.uid).set({ code: ENGAGE_CONFIG.ADMIN_CODE, nom, role: "admin", actif: true, creeLe: new Date().toISOString() });
    return this._loadProfile(cred.user);
  }
  async logout() {
    (this._unsubs || []).forEach((f) => f()); this._unsubs = [];
    localStorage.removeItem("engage_profil");
    await this.auth.signOut(); this.user = null;
  }

  /** Écoute en temps réel : engagements, instantané des impayés, configuration. */
  _subscribe() {
    (this._unsubs || []).forEach((f) => f());
    this._unsubs = [
      this.db.collection("engagements").onSnapshot((qs) => {
        this.engagements = qs.docs.map((d) => ({ ...d.data(), id: d.id }));
        this.emit("engagements");
      }, (err) => this.emit("error", err)),
      this.db.collection("snapshot").doc("meta").onSnapshot(async (ds) => {
        const meta = ds.exists ? ds.data() : null;
        if (!meta) { this.clients = []; this.clientsMeta = null; this.emit("clients"); return; }
        if (this.clientsMeta && this.clientsMeta.version === meta.version && this.clients.length) return; // déjà à jour sur l'appareil
        const parts = await Promise.all(Array.from({ length: meta.parts }, (_, i) =>
          this.db.collection("snapshot").doc("part_" + i).get()));
        const rows = parts.flatMap((p) => (p.exists ? JSON.parse(p.data().rows) : []));
        this.clients = rows.map(ClientCodec.fromRow);
        this.clientsMeta = meta;
        IDB.set("snapshot", { meta, rows });
        this.emit("clients");
      }, (err) => this.emit("error", err)),
      this.db.collection("config").doc("app").onSnapshot((ds) => {
        this.mergeConfig(ds.exists ? ds.data() : null);
        this.emit("config");
      }),
      this.db.collection("reference").doc("meta").onSnapshot(async (ds) => {
        const meta = ds.exists ? ds.data() : null;
        this.referenceMeta = meta;
        if (!meta || !meta.actif) { this.reference = null; this.emit("reference"); return; }
        if (this.reference && this.reference.version === meta.version) return;
        try {
          const parts = await Promise.all(Array.from({ length: meta.parts || 0 }, (_, i) => this.db.collection("reference").doc("part_" + i).get()));
          const rows = parts.flatMap((p) => (p.exists ? JSON.parse(p.data().rows) : []));
          this.reference = { ...meta, rows };
        } catch (err) { this.reference = null; this.emit("error", err); }
        this.emit("reference");
      }, () => {}),
      this.db.collection("acompleter").onSnapshot((qs) => {
        this.drafts = qs.docs.map((d) => ({ ...d.data(), id: d.id }));
        this.emit("drafts");
      }, () => {})
    ];
  }

  async saveSnapshot(clients, meta) {
    const rows = clients.map(ClientCodec.toRow);
    // Découpe en blocs de moins de ~700 Ko (limite Firestore : 1 Mo par document)
    const parts = []; let cur = [], taille = 0;
    for (const r of rows) {
      const t = JSON.stringify(r).length + 1;
      if (cur.length && taille + t > 700000) { parts.push(cur); cur = []; taille = 0; }
      cur.push(r); taille += t;
    }
    if (cur.length) parts.push(cur);
    const col = this.db.collection("snapshot");
    for (let i = 0; i < parts.length; i++) await col.doc("part_" + i).set({ rows: JSON.stringify(parts[i]) });
    const version = U.uid();
    await col.doc("meta").set({ ...meta, parts: parts.length, version });
    this.clients = clients; this.clientsMeta = { ...meta, parts: parts.length, version };
    IDB.set("snapshot", { meta: this.clientsMeta, rows });
    this.emit("clients");
  }
  _clean(e) { const { id, ...rest } = e; return JSON.parse(JSON.stringify(rest)); }
  async saveEngagement(e) { await this.db.collection("engagements").doc(e.id).set(this._clean(e)); }
  async saveEngagements(arr) {
    for (let i = 0; i < arr.length; i += 400) {
      const b = this.db.batch();
      arr.slice(i, i + 400).forEach((e) => b.set(this.db.collection("engagements").doc(e.id), this._clean(e)));
      await b.commit();
    }
  }
  async addRelance(id, r) {
    await this.db.collection("engagements").doc(id).update({ relances: firebase.firestore.FieldValue.arrayUnion(r) });
  }
  async saveDraft(d) { await this.db.collection("acompleter").doc(d.id).set(this._clean(d)); }
  async deleteDraft(id) { await this.db.collection("acompleter").doc(id).delete(); }

  /* ---- Notifications du matin (Firebase Cloud Messaging, envoi par la tâche GitHub) ---- */
  get notifPossible() { return "Notification" in window && "serviceWorker" in navigator && "PushManager" in window; }
  /** Demande l'autorisation, récupère le jeton de l'appareil et l'enregistre (un jeton par agent). */
  async enableNotifications(vapidKey, { demander = true } = {}) {
    if (!this.notifPossible) throw new Error("Ce navigateur ne reçoit pas les notifications. Utilisez Chrome sur Android, appli installée.");
    if (!vapidKey) throw new Error("Réglage incomplet : l'administrateur doit coller la clé Web Push dans Admin.");
    const perm = demander ? await Notification.requestPermission() : Notification.permission;
    if (perm !== "granted") throw new Error(perm === "denied" ? "Notifications bloquées : autorisez-les dans les réglages de Chrome pour ce site." : "Notifications non autorisées.");
    await U.loadScript(FirebaseStore.SDK + "firebase-messaging-compat.js");
    if (firebase.messaging.isSupported && !(await firebase.messaging.isSupported())) throw new Error("Ce navigateur ne reçoit pas les notifications.");
    const reg = await navigator.serviceWorker.ready;
    const token = await firebase.messaging().getToken({ vapidKey, serviceWorkerRegistration: reg });
    if (!token) throw new Error("Jeton de notification introuvable. Réessayez.");
    await this.db.collection("tokens").doc(this.user.uid).set({ token, nom: this.user.nom, code: this.user.code, role: this.user.role,
      majLe: new Date().toISOString(), appareil: navigator.userAgent.slice(0, 120) });
    localStorage.setItem("engage_notif", "1");
    return token;
  }
  async listTokens() {
    const qs = await this.db.collection("tokens").get();
    return qs.docs.map((d) => ({ uid: d.id, ...d.data() }));
  }
  async disableNotifications() {
    try { await U.loadScript(FirebaseStore.SDK + "firebase-messaging-compat.js"); await firebase.messaging().deleteToken(); } catch {}
    await this.db.collection("tokens").doc(this.user.uid).delete().catch(() => {});
    localStorage.removeItem("engage_notif");
  }

  async listAgents() {
    const qs = await this.db.collection("agents").get();
    return qs.docs.map((d) => ({ uid: d.id, ...d.data() }));
  }
  /** Crée le compte d'un agent sans déconnecter l'administrateur (application secondaire). */
  async createAgent(code, nom, pin) {
    const exist = await this.db.collection("agents").where("code", "==", code).get();
    if (!exist.empty) throw new Error("Ce code agent existe déjà.");
    const second = firebase.apps.find((a) => a.name === "secondaire") || firebase.initializeApp(ENGAGE_CONFIG.FIREBASE_CONFIG, "secondaire");
    let cred;
    try {
      cred = await second.auth().createUserWithEmailAndPassword(this.email(code), this.secret(pin));
    } catch (e) {
      if (e.code === "auth/email-already-in-use") throw new Error("Un ancien compte utilise déjà ce code : choisissez un autre code.");
      throw e;
    }
    await second.auth().signOut();
    await this.db.collection("agents").doc(cred.user.uid).set({ code, nom, role: "agent", actif: true, creeLe: new Date().toISOString() });
  }
  async setAgentActive(uid, actif) { await this.db.collection("agents").doc(uid).update({ actif }); }
  async changeMyPin(oldPin, newPin) {
    const u = this.auth.currentUser;
    const cred = firebase.auth.EmailAuthProvider.credential(u.email, this.secret(oldPin));
    try { await u.reauthenticateWithCredential(cred); } catch { throw new Error("Ancien PIN incorrect."); }
    await u.updatePassword(this.secret(newPin));
  }
  async saveConfig(cfg) { await this.db.collection("config").doc("app").set(cfg); }
  /** Base de référence : les blocs d'abord, puis la description (qui la rend active pour tous). */
  async activerReference(meta, rows) {
    const parts = []; let cur = [], taille = 0;
    for (const r of rows) {
      const t = JSON.stringify(r).length + 1;
      if (cur.length && taille + t > 700000) { parts.push(cur); cur = []; taille = 0; }
      cur.push(r); taille += t;
    }
    if (cur.length) parts.push(cur);
    const col = this.db.collection("reference");
    for (let i = 0; i < parts.length; i++) await col.doc("part_" + i).set({ rows: JSON.stringify(parts[i]) });
    const m = { ...Store.metaReference(this.referenceMeta, meta, this.user), parts: parts.length };
    await col.doc("meta").set(JSON.parse(JSON.stringify(m)));
    this.referenceMeta = m; this.reference = { ...m, rows };
    this.emit("reference");
  }
  async desactiverReference() {
    const m = Store.metaReferenceOff(this.referenceMeta, this.user);
    if (m) await this.db.collection("reference").doc("meta").set(JSON.parse(JSON.stringify(m)));
    this.referenceMeta = m; this.reference = null;
    this.emit("reference");
  }
  async addImport(log) { await this.db.collection("imports").doc(log.id).set(log); }
  async listImports() {
    const qs = await this.db.collection("imports").orderBy("le", "desc").limit(60).get();
    return qs.docs.map((d) => d.data());
  }
}

/** Fabrique : choisit le bon mode selon la configuration. */
function createStore() {
  // Ajouter ?demo=1 à l'adresse pour essayer l'appli sans toucher à la vraie base
  const demo = new URLSearchParams(location.search).has("demo");
  return ENGAGE_CONFIG.FIREBASE_CONFIG && !demo ? new FirebaseStore() : new LocalStore();
}
