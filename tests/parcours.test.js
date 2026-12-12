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
w.XLSX = XLSXN;
const sx = w.document.createElement("script"); sx.setAttribute("src", "vendor/xlsx.full.min.js"); w.document.head.appendChild(sx);
w.addEventListener("error", (e) => noter("Erreur JavaScript : " + (e.error && e.error.message || e.message)));
const consoleErr = w.console.error;
w.console.error = (...a) => { const t = a.map(String).join(" "); if (!/Not implemented: (navigation|window\.(alert|scrollTo))/.test(t)) noter("console.error : " + t.slice(0, 200)); };
w.eval(["js/config.js", "js/util.js", "js/store.js", "js/engine.js", "js/ui.js"]
  .map((f) => fs.readFileSync(path.join(RACINE, f), "utf8")).join("\n;\n") +
  "\nwindow.EngageApp = EngageApp; window.createStore = createStore; window.U = U;");

const $ = (s) => w.document.querySelector(s), $$ = (s) => [...w.document.querySelectorAll(s)];
const pause = (ms = 25) => new Promise((r) => setTimeout(r, ms));
const clic = async (el, ms) => { el.dispatchEvent(new w.MouseEvent("click", { bubbles: true })); await pause(ms); };
const saisir = (el, v) => { el.value = v; el.dispatchEvent(new w.Event("input", { bubbles: true })); el.dispatchEvent(new w.Event("change", { bubbles: true })); };
const TECHNIQUE = /Cannot |undefined|is not a function|is not defined|TypeError|ReferenceError|null \(|of null|NaN|\[object/;

function controlerEcran() {
  const txt = (w.document.getElementById("app") || w.document.body).textContent;
  for (const mot of ["undefined", "NaN", "[object Object]", "Invalid Date"]) if (txt.includes(mot)) noter(`Texte cassé à l'écran : « ${mot} »`);
}

/* ---------- Données fictives ---------- */
const U = w.U;
const today = U.todayISO();
function exportFictif(nbClients, jour) {
  const lignes = [["SERVICE_NO", "CUST_NAME", "BILL_NO", "DUE_AMT", "DUE_DATE", "PHONE_NUMBER", "AGENCE", "METER_NUMBER", "MORATORIUM_STATUS"]];
  for (let i = 0; i < nbClients; i++) {
    if (jour === 2 && i % 5 === 0) continue; // le lendemain, un client sur cinq a tout payé
    const s = String(300000000 + i);
    lignes.push([s, `CLIENT FICTIF ${i}`, `F${i}A`, 5000 + i * 10, "01/12/2026", i % 7 ? `6770${String(i).padStart(5, "0")}` : "", "CSC_ESEKA", `M${i}`, ""]);
    if (!(jour === 2 && i % 3 === 0)) lignes.push([s, `CLIENT FICTIF ${i}`, `F${i}B`, 2000, "05/12/2026", "", "CSC_ESEKA", `M${i}`, ""]);
  }
  lignes.push(["999999999", "AUTRE AGENCE", "FX", 1000, "01/12/2026", "", "CSC_AUTRE", "MX", ""]);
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

async function allerA(onglet) { fermerFenetre(); app._serie = null; app.tab = onglet; app.renderMain(); await pause(40); }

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

  etape = "import Excel (lendemain)";
  await allerA("admin"); await importerFichier(exportFictif(60, 2));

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
  console.log(`Agent de test : ${nbClics} clics sur ${["relances", "clients", "bilan", "admin"].length} écrans, ${ouverts.length} liens WhatsApp ou SMS ouverts.`);
  if (problemes.length) {
    console.log(`\n${problemes.length} PROBLÈME(S) :`);
    problemes.forEach((p) => console.log(`- [${p.etape}] ${p.quoi}`));
    process.exitCode = 1;
  } else console.log("AUCUNE ERREUR");
  setTimeout(() => process.exit(), 50);
}
