// Engagé — « agent de test » : parcourt toute l'application comme le feraient l'administrateur
// et un agent (mode démo, données fictives, écran de téléphone) et clique sur chaque bouton
// de chaque écran et de chaque fenêtre. Il échoue sur toute erreur JavaScript, tout message
// d'erreur technique et tout texte cassé à l'écran (« undefined », « NaN », « [object Object] »).
//
// Lancer : npm install jsdom@24   puis   node tests/parcours.test.js
"use strict";
const { JSDOM, VirtualConsole } = require("jsdom");
const fs = require("fs"), path = require("path");
const RACINE = path.join(__dirname, "..");
const XLSXN = require(path.join(RACINE, "vendor", "xlsx.full.min.js"));

const problemes = [];
let etape = "démarrage";
const noter = (quoi) => { if (!problemes.some((p) => p.quoi === quoi && p.etape === etape)) problemes.push({ etape, quoi }); };
process.on("unhandledRejection", (e) => noter("Promesse rejetée : " + (e && e.message || e)));

/* ---------- Navigateur simulé ---------- */
const html = fs.readFileSync(path.join(RACINE, "index.html"), "utf8").replace(/<script[^>]*><\/script>/g, "");
const vc = new VirtualConsole();
vc.on("jsdomError", (e) => { if (!/Not implemented: (navigation|window\.(alert|scrollTo))/.test(e.message)) noter("Erreur du navigateur : " + e.message.slice(0, 200)); });
const dom = new JSDOM(html, { url: "http://localhost/?demo=1", runScripts: "outside-only", pretendToBeVisual: true, virtualConsole: vc });
const w = dom.window;
Object.defineProperty(w, "innerWidth", { value: 390 }); Object.defineProperty(w, "innerHeight", { value: 844 });
w.structuredClone = structuredClone;
w.scrollTo = () => {}; w.HTMLElement.prototype.scrollIntoView = function () {};
w.HTMLInputElement.prototype.showPicker = function () {};
const ouverts = []; w.open = (u) => { ouverts.push(u); return null; };
Object.defineProperty(w.navigator, "clipboard", { value: { writeText: async () => {} } });
if (!w.Blob.prototype.arrayBuffer) w.Blob.prototype.arrayBuffer = function () {
  return new Promise((ok) => { const r = new w.FileReader(); r.onload = () => ok(r.result); r.readAsArrayBuffer(this); });
};
// Le simulateur ne sait pas télécharger : on garde le nom et le classeur des fichiers « téléchargés ».
const telecharges = [];
w.XLSX = { ...XLSXN, writeFile: (wb, nom) => { XLSXN.write(wb, { type: "array", bookType: "xlsx" }); telecharges.push({ nom, feuilles: wb.SheetNames }); } };
const sx = w.document.createElement("script"); sx.setAttribute("src", "vendor/xlsx.full.min.js"); w.document.head.appendChild(sx);
w.addEventListener("error", (e) => noter("Erreur JavaScript : " + (e.error && e.error.message || e.message)));
const consoleErr = w.console.error;
let pannesVoulues = false; // pendant les pannes simulées, l'erreur est attendue dans la console ; seul compte ce que voit l'agent
w.console.error = (...a) => { const t = a.map(String).join(" "); if (!pannesVoulues && !/Not implemented: (navigation|window\.(alert|scrollTo))/.test(t)) noter("console.error : " + t.slice(0, 200)); };
w.eval(["js/config.js", "js/util.js", "js/store.js", "js/engine.js", "js/ui.js"]
  .map((f) => fs.readFileSync(path.join(RACINE, f), "utf8")).join("\n;\n") +
  "\nwindow.EngageApp = EngageApp; window.createStore = createStore; window.U = U; Object.assign(window, { Messages, Volet, EngagementRules, Serie, Reference, Rapport });");

const $ = (s) => w.document.querySelector(s), $$ = (s) => [...w.document.querySelectorAll(s)];
const pause = (ms = 25) => new Promise((r) => setTimeout(r, ms));
const clic = async (el, ms) => { el.dispatchEvent(new w.MouseEvent("click", { bubbles: true })); await pause(ms); };
const saisir = (el, v) => { el.value = v; el.dispatchEvent(new w.Event("input", { bubbles: true })); el.dispatchEvent(new w.Event("change", { bubbles: true })); };
const TECHNIQUE = /Cannot |undefined|is not a function|is not defined|TypeError|ReferenceError|SyntaxError|FirebaseError|Missing or insufficient|permission-denied|Error:|https?:\/\/|\bat [\w.<>]+ \(|\.js\b|null \(|of null|NaN|\[object/;

function controlerEcran() {
  const txt = (w.document.getElementById("app") || w.document.body).textContent;
  for (const mot of ["undefined", "NaN", "[object Object]", "Invalid Date", "FirebaseError", "TypeError", "ReferenceError", "Missing or insufficient", "Mme (M.) Mme", "M. Mme (M.)"]) if (txt.includes(mot)) noter(`Texte cassé à l'écran : « ${mot} »`);
  if (/Pénalités? de fraude/i.test(txt)) noter("L'écran parle encore de « pénalité de fraude »");
  const toast = w.document.querySelector(".toast.err");
  if (toast && TECHNIQUE.test(toast.textContent)) noter("Message d'erreur technique affiché : " + toast.textContent.slice(0, 120));
}

/* ---------- Données fictives ---------- */
const U = w.U;
const today = U.todayISO();
function exportFictif(nbClients, jour) {
  // Une facture B sur quatre est une facture de fraude (TYPE_FACT = FRAUD), les autres de la consommation.
  const lignes = [["SERVICE_NO", "CUST_NAME", "BILL_NO", "DUE_AMT", "DUE_DATE", "PHONE_NUMBER", "AGENCE", "METER_NUMBER", "MORATORIUM_STATUS", "TYPE_FACT"]];
  for (let i = 0; i < nbClients; i++) {
    if (jour === 2 && i % 5 === 0) continue; // le lendemain, un client sur cinq a tout payé
    const s = String(300000000 + i);
    lignes.push([s, `CLIENT FICTIF ${i}`, `F${i}A`, 5000 + i * 10, "01/12/2026", i % 7 ? `6770${String(i).padStart(5, "0")}` : "", "CSC_ESEKA", `M${i}`, "", "CONSO"]);
    if (!(jour === 2 && i % 3 === 0)) lignes.push([s, `CLIENT FICTIF ${i}`, `F${i}B`, 2000, "05/12/2026", "", "CSC_ESEKA", `M${i}`, "", i % 4 === 0 ? "FRAUD" : "CONSO"]);
  }
  lignes.push(["999999999", "AUTRE AGENCE", "FX", 1000, "01/12/2026", "", "CSC_AUTRE", "MX", "", "CONSO"]);
  const wb = XLSXN.utils.book_new(); XLSXN.utils.book_append_sheet(wb, XLSXN.utils.aoa_to_sheet(lignes), "Feuil1");
  const buf = XLSXN.write(wb, { type: "array", bookType: "xlsx" });
  const f = new w.File(["x"], `UNPAID_FOR_DIVISION_DPC_ESEKA_J${jour}.xlsx`);
  f.arrayBuffer = async () => buf; // le simulateur ne transmet pas les octets d'un fichier construit en Node
  return f;
}
async function importerFichier(file) {
  await app._lireFichier(file); await pause(50);
  const b = $('[data-act="appliquerImport"]');
  if (!b) return noter("Import : bouton « Mettre à jour la base » absent");
  await clic(b, 120);
}

/* ---------- Robot qui clique partout ---------- */
// Boutons qui quittent la session ou effacent tout : testés à part.
const EXCLUS = new Set(["logout", "resetDemo", "resetOk", "toLogin", "key", "setup"]);
const signature = (el) => el.dataset.act + JSON.stringify(Object.fromEntries(Object.entries(el.dataset).filter(([k]) => k !== "act")));
const boutons = (racine) => [...racine.querySelectorAll("[data-act]")].filter((el) => !EXCLUS.has(el.dataset.act) && !el.disabled);
const trouver = (racine, sig) => boutons(racine).find((el) => signature(el) === sig);
const fermerFenetre = () => { if (app.closeSheet) app.closeSheet(); };
const sheet = () => $("#sheet-root .sheet") || $(".sheet");
let nbClics = 0;

// Chaque passage repart du même volet, sinon un clic sur « Fraude » cacherait la moitié des boutons pour la suite.
let voletDepart = "tout";
async function allerA(onglet) { fermerFenetre(); app._serie = null; if (app.volet !== voletDepart) { app.volet = voletDepart; app._search = null; } app.tab = onglet; app.renderMain(); await pause(40); }

// Rejoue un chemin de clics depuis l'onglet ; renvoie faux si un bouton du chemin a disparu.
async function rejouer(onglet, chemin) {
  await allerA(onglet);
  for (const sig of chemin) {
    const racine = sheet() || w.document.body;
    const el = trouver(racine, sig) || trouver(w.document.body, sig);
    if (!el) return false;
    await clic(el, 50);
  }
  return true;
}
// Clique chaque bouton, puis chaque bouton de la fenêtre qui s'ouvre, jusqu'à 3 niveaux.
async function explorer(onglet, chemin = [], niveau = 1) {
  if (!(await rejouer(onglet, chemin))) return;
  const racine = chemin.length ? sheet() : w.document.body;
  if (!racine) return;
  const sigs = [...new Set(boutons(racine).map(signature))].filter((x) => !chemin.includes(x)).slice(0, chemin.length ? 20 : 60);
  const avant = chemin.length ? racine.innerHTML : null;
  for (const sig of sigs) {
    if (!(await rejouer(onglet, chemin))) return;
    const r = chemin.length ? sheet() : w.document.body; if (!r) return;
    const el = trouver(r, sig); if (!el) continue;
    etape = [onglet, ...chemin, sig].map((x) => x.slice(0, 40)).join(" > ");
    await clic(el, 60); nbClics++; controlerEcran();
    // on descend seulement si une fenêtre est ouverte et qu'elle a changé
    const s2 = sheet();
    if (s2 && niveau < 3 && s2.innerHTML !== avant && !["closeSheet", "tab"].includes(sig.split("{")[0])) await explorer(onglet, [...chemin, sig], niveau + 1);
  }
  if (process.env.DETAIL && niveau === 1) console.log(`  ${onglet} : ${nbClics} clics au total, ${sigs.length} boutons, volet ${app.volet}`);
  fermerFenetre();
}

/* ---------- Scénario ---------- */
let app;
(async () => {
  app = w.eval("window.engage = new EngageApp(createStore()); engage");
  const toastOrig = app.toast.bind(app);
  app.toast = (m, k) => { if (k === "err" && TECHNIQUE.test(m)) noter("Message d'erreur technique : " + m); return toastOrig(m, k); };
  await app.start(); await pause();

  etape = "connexion administrateur";
  saisir($("#lg-code"), "00"); for (const k of "1234") await clic($(`[data-k="${k}"]`), 5); await clic($('[data-k="ok"]'), 60);
  $("#su-nom").value = "Administrateur"; $("#su-pin").value = "1234"; $("#su-pin2").value = "1234"; await clic($('[data-act="setup"]'), 80);
  if (!app.store.isAdmin) { noter("Connexion administrateur impossible"); return fin(); }

  etape = "écrans vides"; for (const o of ["relances", "clients", "bilan", "admin"]) { await allerA(o); controlerEcran(); }

  etape = "import Excel (1er fichier)";
  await allerA("admin"); await importerFichier(exportFictif(60, 1));
  if (app.store.clients.length !== 60) noter(`Import : ${app.store.clients.length} clients au lieu de 60`);

  etape = "base de référence : jamais automatique, activée à la main";
  if (app.store.reference) noter("Une base de référence s'est activée toute seule");
  await allerA("admin");
  if (!$('[data-act="refActiver"]')) noter("Admin : bouton « Activer le fichier actuel comme point de départ » absent");
  else { await clic($('[data-act="refActiver"]')); await clic($('[data-act="refActiverOk"]'), 80); }
  if (!app.store.reference || app.store.reference.count !== 60) noter("La base de référence n'est pas active après activation");

  etape = "saisie au guichet";
  const c = app.store.clients[3];
  for (const [i, cl] of app.store.clients.slice(1, 9).entries()) {
    await allerA("relances"); await clic($('[data-act="nouveau"]'));
    saisir($("#ne-q"), cl.s); await pause(30);
    if (!$("#f-v")) { noter("Saisie : la fiche ne s'ouvre pas pour le contrat " + cl.s); continue; }
    saisir($("#f-v"), String(i * 500));
    const chips = $$('#f-dates [data-act="firstDate"]'); if (chips[i % 3]) await clic(chips[i % 3]);
    await clic($('[data-act="enregistrer"]'), 80);
  }
  if (app.store.engagements.length < 8) noter(`Saisie : ${app.store.engagements.length} engagements au lieu de 8`);
  // dates variées pour remplir toutes les catégories (retard, jour, rappel, semaine)
  const ecarts = [-5, -1, 0, 1, 2, 4, 6, 12];
  await app.store.saveEngagements(app.store.engagements.map((e, i) => ({ ...e, tranches: e.tranches.map((t) => ({ ...t, date: U.addDays(today, ecarts[i % ecarts.length]) })) })));
  // nom tapé à la main, contrat inconnu, et « noter juste le numéro »
  await allerA("relances"); await clic($('[data-act="nouveau"]'));
  await clic($('[data-act="modeNe"]')); saisir($("#ne-q"), "fictif 1"); await pause(30);
  await clic($('[data-act="modeNe"]')); saisir($("#ne-q"), "123"); await pause(30);
  const man = $('[data-act="manuel"]'); if (man) await clic(man);
  fermerFenetre();
  await allerA("relances"); await clic($('[data-act="nouveau"]')); await clic($('[data-act="draftForm"]'));
  if ($("#dr-s")) { saisir($("#dr-s"), c.s); saisir($("#dr-v"), "1000"); await clic($('[data-act="draftOk"]')); }
  else noter("« Noter juste le numéro » : fenêtre absente");

  etape = "messages : « Mme (M.) » devant le nom";
  {
    const e = app.store.engagements.find((x) => x.statut === "en_cours");
    for (const type of ["confirmation", "rappel", "jourj", "retard"]) {
      const t = w.Messages.texte(type, e, app.store.config);
      if (!t.includes("Bonjour Mme (M.) " + U.title(e.n))) noter(`Message ${type} sans « Bonjour Mme (M.) Nom » : ${t.slice(0, 60)}`);
    }
    const t2 = w.Messages.texte("rappel", e, { ...app.store.config, templates: { rappel: "Bonjour M. {nom}, test" } });
    if (t2 !== "Bonjour Mme (M.) " + U.title(e.n) + ", test") noter("« M. {nom} » donne : " + t2);
  }

  etape = "volet Fraude : on ne travaille que sur les fraudes";
  {
    // client 4 : facture B de fraude (2 000 F) ; client 2 : aucune fraude
    await allerA("relances");
    await clic($('[data-act="volet"][data-v="fraude"]'));
    if (app.volet !== "fraude") noter("Le choix du volet Fraude ne s'applique pas");
    const vus = $$("article.card .row1").map((x) => x.dataset.s);
    const horsVolet = vus.filter((s) => { const e = app.store.engagements.find((x) => x.s === s && x.statut === "en_cours"); return e && w.Volet.deEngagement(e, app.store.clientMap().get(s)) !== "fraude"; });
    if (horsVolet.length) noter("Volet Fraude : des engagements conso restent visibles : " + horsVolet.join(", "));
    await clic($('[data-act="nouveau"]'));
    saisir($("#ne-q"), "300000002"); await pause(30);
    if ($("#f-v")) noter("Volet Fraude : la fiche s'ouvre pour un client sans facture de fraude");
    saisir($("#ne-q"), "300000012"); await pause(30);
    if (!$("#f-v")) noter("Volet Fraude : la fiche ne s'ouvre pas pour un client avec une fraude");
    else {
      if (!$(".client-box").textContent.includes("2 000 F")) noter("Volet Fraude : la dette affichée n'est pas celle des fraudes");
      await clic($('[data-act="enregistrer"]'), 80);
      const e = app.store.engagements.find((x) => x.s === "300000012" && x.statut === "en_cours");
      if (!e || e.volet !== "fraude" || e.detteInitiale !== 2000) noter("Volet Fraude : engagement mal noté " + JSON.stringify(e && { volet: e.volet, dette: e.detteInitiale }));
    }
    fermerFenetre();
    await allerA("bilan"); controlerEcran();
    await clic($('[data-act="volet"][data-v="conso"]'));
    if (app.store.engagements.some((x) => x.s === "300000012") && $$("#view .client-row").some((b) => b.dataset.s === "300000012")) noter("Volet Conso : l'engagement fraude reste dans le bilan");
    await clic($('[data-act="volet"][data-v="tout"]'));
  }

  etape = "ajouter le numéro d'un client noté sans numéro, puis WhatsApp";
  {
    const e = app.store.engagements.find((x) => x.statut === "en_cours" && !x.p);
    if (!e) noter("Aucun engagement sans numéro pour le test");
    else {
      await allerA("relances");
      const b = $(`[data-act="telForm"][data-id="${e.id}"]`) || (app.act_telForm({ id: e.id }), null);
      if (b) await clic(b); else await pause();
      saisir($("#tel-new"), "699 11 22 33"); await clic($('[data-act="telOk"]'), 60);
      const wa = $(`.sheet [data-act="wa"][data-id="${e.id}"]`);
      if (!wa) noter("Après l'ajout du numéro, le bouton WhatsApp n'est pas proposé");
      else { const n = ouverts.length; await clic(wa, 60); if (ouverts.length !== n + 1 || !ouverts[n].includes("237699112233")) noter("WhatsApp ne s'ouvre pas sur le nouveau numéro"); }
      fermerFenetre();
    }
  }

  etape = "modifier un engagement déjà enregistré (même soldé)";
  {
    const e = app.store.engagements.find((x) => x.statut === "en_cours" && x.s !== "300000012");
    app.act_modifier({ id: e.id }); await pause();
    const inMontant = $('#m-tranches input[data-f="du"]');
    if (!inMontant) noter("Fenêtre « Modifier l'engagement » incomplète");
    else {
      saisir(inMontant, "4321"); await clic($('[data-act="modAjout"]'));
      const ins = $$('#m-tranches input[data-f="du"]'); saisir(ins[ins.length - 1], "1000");
      saisir($("#m-note"), "oubli corrigé"); await clic($('[data-act="modOk"]'), 80);
      const e2 = app._eng(e.id);
      if (e2.tranches.length !== e.tranches.length + 1 || !e2.tranches.some((t) => t.montant === 4321) || e2.note !== "oubli corrigé" || !(e2.modifs || []).length) noter("Modification non enregistrée correctement");
      // tout payé => soldé ; puis on revient en arrière
      app.act_modifier({ id: e.id }); await pause();
      for (const cb of $$('#m-tranches input[data-f="paye"]')) { cb.checked = true; cb.dispatchEvent(new w.Event("change", { bubbles: true })); }
      await clic($('[data-act="modOk"]'), 80);
      if (app._eng(e.id).statut !== "solde") noter("Toutes les tranches payées : l'engagement devrait être soldé");
      app.act_modifier({ id: e.id }); await pause();
      const cb = $('#m-tranches input[data-f="paye"]'); cb.checked = false; cb.dispatchEvent(new w.Event("change", { bubbles: true }));
      await clic($('[data-act="modOk"]'), 80);
      if (app._eng(e.id).statut !== "en_cours") noter("Une tranche décochée : l'engagement soldé devrait revenir en cours");
      // saisie invalide : message simple
      app.act_modifier({ id: e.id }); await pause();
      saisir($("#m-p"), "12"); await clic($('[data-act="modOk"]'), 40);
      if (!/Numéro de téléphone invalide/.test($("#m-err").textContent)) noter("Numéro invalide : pas de message clair");
      fermerFenetre();
    }
  }

  etape = "engagement dépassé par les paiements (préparation)";
  {
    const c9 = app.store.clientMap().get("300000009");
    const now = new Date().toISOString();
    await app.store.saveEngagement({ id: "test-plus", s: c9.s, n: c9.n, p: U.phone(c9.p), z: "", detteInitiale: c9.a, verseGuichet: 0, detteActuelle: c9.a,
      tranches: [{ id: "t1", date: U.addDays(today, 3), montant: 1500, statut: "attente" }], statut: "en_cours", note: "", relances: [],
      factures: c9.i.map((x) => ({ n: String(x[0]), a: x[1], t: w.Volet.typeFacture(x) })), volet: "conso", penalite: null,
      creePar: { uid: "x", nom: "Administrateur" }, creeLe: now, majLe: now, manuel: false });
  }

  etape = "import Excel (lendemain)";
  await allerA("admin"); await importerFichier(exportFictif(60, 2));

  etape = "montants actualisés après le fichier du lendemain";
  {
    // client 3 : 1 000 F versés au guichet, puis sa facture B (2 000 F) payée => 1 000 F de plus sur la tranche
    const e = app.store.engagements.find((x) => x.s === "300000003" && x.statut === "en_cours");
    const t = e && w.EngagementRules.focus(e);
    if (!t) noter("Client 3 : engagement introuvable");
    else {
      if (t.verse !== 1000) noter(`Client 3 : acompte ${t.verse} au lieu de 1 000`);
      const msg = w.Messages.texte("rappel", e, app.store.config);
      if (!msg.includes(U.money(w.EngagementRules.du(t))) || msg.includes(U.money(t.montant))) noter("Le message reprend l'ancien montant : " + msg.slice(0, 120));
      await allerA("relances");
      const carte = $$("article.card").find((a) => a.querySelector(".row1")?.dataset.s === "300000003");
      const norm = (x) => x.replace(/\s/g, "");
      if (carte && !norm(carte.textContent).includes(norm(U.money(w.EngagementRules.du(t))))) noter("La carte n'affiche pas le montant actualisé");
    }
    // engagement de 1 500 F dépassé (2 000 F payés) : il disparaît des relances et le reste est proposé à part
    const ep = app._eng("test-plus");
    if (!ep || ep.statut !== "solde") noter("Paiement au-delà de la promesse : l'engagement devrait être soldé (" + (ep && ep.statut) + ")");
    else {
      if (w.Serie.file(app.store.engagements, today).includes("test-plus")) noter("Engagement tenu encore dans la relance en série");
      if (!(ep.plus || []).some((x) => x.montant === 500)) noter("Le surplus de 500 F n'est pas noté");
      app.act_fiche({ s: "300000009" }); await pause();
      const b = $('.sheet [data-act="wa"][data-type="reste"]');
      if (!b) noter("Fiche : pas de message pour le reste dû après un engagement tenu");
      else {
        const n = ouverts.length; await clic(b, 60);
        const txt = decodeURIComponent(ouverts[n] || "");
        if (!txt.includes("Mme (M.)") || !txt.replace(/\s/g, "").includes(U.money(5090).replace(/\s/g, ""))) noter("Message pour le reste incorrect : " + txt.slice(0, 160));
      }
      fermerFenetre();
    }
  }

  etape = "rapport détaillé et base de référence";
  {
    await allerA("bilan"); await clic($('[data-act="bilanVue"][data-v="rapport"]'));
    for (const k of ["jour", "semaine", "mois", "reference", "tout"]) { const b = $(`[data-act="rapportPeriode"][data-v="${k}"]`); if (!b) { noter("Rapport : période absente " + k); continue; } await clic(b, 40); controlerEcran(); }
    const txt = $("#view").textContent;
    for (const mot of ["Encaissements", "Montants épongés", "Qui a relancé", "Relancés ou seulement enregistrés", "Depuis la base de référence"]) if (!txt.includes(mot)) noter("Rapport : partie absente « " + mot + " »");
    const R = w.Reference.comparer(app.store.reference, app.store.clients, app.store.engagements);
    if (!R || !(R.total.recupere > 0)) noter("Base de référence : rien de récupéré alors que des clients ont payé");
    await clic($('[data-act="rapportExport"]'), 80); await clic($('[data-act="rapportPartager"]'), 40);
    const dernier = telecharges[telecharges.length - 1];
    if (!dernier || !/^Rapport Engage/.test(dernier.nom) || !dernier.feuilles.includes("Encaissements") || !dernier.feuilles.includes("Base de référence")) noter("Export du rapport détaillé incomplet : " + JSON.stringify(dernier));
    app.bilanVue = "resume";
    await allerA("admin"); await clic($('[data-act="refDesactiver"]')); await clic($('[data-act="refDesactiverOk"]'), 60);
    if (app.store.reference) noter("La base de référence ne se désactive pas");
    await clic($('[data-act="refActiver"]')); await clic($('[data-act="refActiverOk"]'), 80);
    if (!app.store.reference || !(app.store.referenceMeta.historique || []).length) noter("Nouvelle base de référence : historique absent");
  }

  etape = "erreurs imprévues : jamais de code à l'écran";
  {
    const save = app.store.saveEngagement;
    pannesVoulues = true;
    const pannes = [
      Object.assign(new Error("Missing or insufficient permissions."), { name: "FirebaseError", code: "permission-denied" }),
      new TypeError("Cannot read properties of undefined (reading 'tranches')"),
      Object.assign(new Error("Failed to get document because the client is offline."), { code: "unavailable" })
    ];
    for (const p of pannes) {
      app.store.saveEngagement = async () => { throw p; };
      const e = app.store.engagements.find((x) => x.statut === "en_cours");
      await allerA("relances");
      const b = $(`[data-act="payeConfirm"][data-id="${e.id}"]`); if (b) await clic(b);
      const ok = $('.sheet [data-act="payer"]'); if (ok) await clic(ok, 80);
      const t = w.document.querySelector(".toast");
      if (!t) noter("Panne « " + p.message.slice(0, 30) + " » : aucun message pour l'agent");
      else if (TECHNIQUE.test(t.textContent)) noter("Panne : message technique affiché : " + t.textContent);
      controlerEcran();
    }
    app.store.saveEngagement = save;
    pannesVoulues = false;
  }

  etape = "relance en série complète";
  await allerA("relances");
  const sb = $(".serie-btn");
  if (sb) { await clic(sb); for (let k = 0; k < 15 && $('[data-act="serieEnvoyer"]'); k++) await clic($('[data-act="serieEnvoyer"]'), 450); controlerEcran(); }

  etape = "navigation rapide pendant les chargements";
  const lent = (f) => async (...a) => { await pause(40); return f(...a); };
  app.store.listAgents = lent(app.store.listAgents.bind(app.store));
  app.store.listImports = lent(app.store.listImports.bind(app.store));
  for (let k = 0; k < 3; k++) for (const o of ["admin", "relances", "admin", "clients", "admin", "bilan"]) await clic($(`[data-act="tab"][data-t="${o}"]`), 5);
  await pause(300);

  for (const o of ["relances", "clients", "bilan", "admin"]) await explorer(o);
  voletDepart = "fraude"; for (const o of ["relances", "clients", "bilan"]) await explorer(o);
  voletDepart = "conso"; for (const o of ["relances", "bilan"]) await explorer(o);
  voletDepart = "tout";
  etape = "fenêtre « compte »"; await allerA("relances"); await clic($('[data-act="compte"]')); controlerEcran();

  etape = "agent";
  await allerA("admin");
  if ($("#ag-code")) { saisir($("#ag-code"), "01"); saisir($("#ag-nom"), "Agent Test"); saisir($("#ag-pin"), "5678"); await clic($('[data-act="addAgent"]'), 80); }
  fermerFenetre(); await app.store.logout(); app.renderLogin(); await pause();
  saisir($("#lg-code"), "01"); for (const k of "5678") await clic($(`[data-k="${k}"]`), 5); await clic($('[data-k="ok"]'), 80);
  if (!app.store.user || app.store.isAdmin) noter("Connexion de l'agent impossible");
  else {
    if ($('[data-act="tab"][data-t="admin"]')) noter("L'agent voit l'onglet Admin");
    for (const o of ["relances", "clients", "bilan"]) await explorer(o);
  }
  etape = "déconnexion"; fermerFenetre(); const lo = (await allerA("relances"), $('[data-act="compte"]')); if (lo) { await clic(lo); const b = $('[data-act="logout"]'); if (b) await clic(b, 80); }
  fin();
})().catch((e) => { noter("Le test s'est arrêté : " + e.stack); fin(); });

function fin() {
  console.log("Étapes jouées jusqu'à : " + etape + " ; fichiers Excel produits : " + telecharges.length);
  console.log(`Agent de test : ${nbClics} clics sur ${["relances", "clients", "bilan", "admin"].length} écrans, ${ouverts.length} liens WhatsApp ou SMS ouverts.`);
  if (problemes.length) {
    console.log(`\n${problemes.length} PROBLÈME(S) :`);
    problemes.forEach((p) => console.log(`- [${p.etape}] ${p.quoi}`));
    process.exitCode = 1;
  } else console.log("AUCUNE ERREUR");
  setTimeout(() => process.exit(), 50);
}
