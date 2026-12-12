// Essai de l’interface dans un navigateur simulé (mode démo, données fictives).
// Lancer : npm install jsdom@24 puis node tests/interface.test.js
const { JSDOM } = require("jsdom");
const fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..");
const assert = (c, m) => { if (!c) { console.error("ÉCHEC :", m); process.exitCode = 1; } else console.log("ok -", m); };
const dom = new JSDOM(fs.readFileSync(path.join(ROOT, "index.html"), "utf8").replace(/<script[^>]*><\/script>/g, ""), { url: "http://localhost/?demo=1", runScripts: "outside-only", pretendToBeVisual: true });
const w = dom.window;
w.structuredClone = structuredClone; w.scrollTo = () => {}; w.HTMLElement.prototype.scrollIntoView = function () {};
const opened = []; w.open = (u) => { opened.push(u); return null; };
let clip = ""; Object.defineProperty(w.navigator, "clipboard", { value: { writeText: async (t) => { clip = t; } } });
w.eval(["js/config.js", "js/util.js", "js/store.js", "js/engine.js", "js/ui.js"].map((f) => fs.readFileSync(path.join(ROOT, f), "utf8")).join("\n;\n") + "\nwindow.EngageApp = EngageApp; window.createStore = typeof createStore !== 'undefined' ? createStore : undefined; window.Serie = Serie; window.Digest = Digest; window.U = U;");
const $ = (s) => w.document.querySelector(s), $$ = (s) => [...w.document.querySelectorAll(s)];
const click = (el) => { if (!el) throw new Error("élément absent"); el.dispatchEvent(new w.MouseEvent("click", { bubbles: true })); };
const type = (el, v) => { el.value = v; el.dispatchEvent(new w.Event("input", { bubbles: true })); };
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const app = w.eval("window.engage = new EngageApp(createStore()); engage");
  await app.start();
  const U = w.eval("U"), today = U.todayISO();
  // 1. compte administrateur
  type($("#lg-code"), "00"); for (const k of "1234") click($(`[data-k="${k}"]`)); click($('[data-k="ok"]')); await tick();
  assert($("#su-nom"), "écran de première utilisation");
  $("#su-nom").value = "Martial"; $("#su-pin").value = "1234"; $("#su-pin2").value = "1234"; click($('[data-act="setup"]')); await tick();
  assert(app.store.user && app.store.isAdmin, "admin connecté");
  // 2. fichier des impayés
  const cl = [
    { s: "200123456", n: "NGO BASSANGUEN MARIE", m: "M1", p: "237677111111", a: 25000, f: 2, d: "", z: "", g: "CSC_ESEKA", mo: "", i: [["F1", 10000, ""], ["F2", 15000, ""]] },
    { s: "200123457", n: "MBOCK PAUL", m: "M2", p: "237699222222", a: 12000, f: 1, d: "", z: "", g: "CSC_ESEKA", mo: "", i: [["F3", 12000, ""]] },
    { s: "2001234", n: "ESSOMBA JEAN", m: "M3", p: "237655333333", a: 8000, f: 1, d: "", z: "", g: "CSC_ESEKA", mo: "", i: [["F4", 8000, ""]] },
    { s: "20012345", n: "NJOCK ALICE", m: "M4", p: "", a: 5000, f: 1, d: "", z: "", g: "CSC_ESEKA", mo: "", i: [["F5", 5000, ""]] }
  ];
  await app.store.saveSnapshot(cl, { count: 4, importedAt: new Date().toISOString(), importedBy: "test", fileName: "x", agence: "CSC_ESEKA" });
  // 3. saisie au guichet par n° de contrat : 3 actions
  const t0 = Date.now();
  click($('[data-act="nouveau"]')); await tick();
  assert($("#ne-q").getAttribute("inputmode") === "numeric", "clavier numérique par défaut");
  type($("#ne-q"), "2001234"); await tick();
  assert(!$(".client-box"), "contrat ambigu (2001234 et 20012345…) : liste affichée, pas d'ouverture");
  assert($$("#ne-res .client-row").length >= 2 && $("#ne-res .client-row b").textContent.includes("Essomba"), "le contrat exact est en tête de liste");
  type($("#ne-q"), "200123456"); await tick();
  assert($(".client-box") && $(".client-box").textContent.includes("Ngo Bassanguen"), "contrat complet : fiche ouverte directement, nom et dette pré-remplis");
  assert($("#f-p").value === "677 11 11 11", "téléphone pré-rempli");
  type($("#f-v"), "5000"); await tick();
  assert($("#f-reste").textContent.replace(/\s/g, "") === "20000F", "reste calculé : 20 000 F");
  click($$('#f-dates [data-act="firstDate"]')[0]); await tick();
  assert($("#f-date-txt").textContent.includes(U.fmtDate(U.addDays(today, 3))), "date +3 jours en un appui");
  click($('[data-act="enregistrer"]')); await tick(60);
  const e1 = app.store.engagements.find((e) => e.s === "200123456");
  assert(e1 && e1.tranches.length === 1 && e1.tranches[0].montant === 20000 && e1.tranches[0].date === U.addDays(today, 3) && e1.verseGuichet === 5000, "engagement enregistré : 20 000 F à J+3, 5 000 F versés");
  assert($(".done"), "écran de confirmation");
  console.log("   (saisie simulée en", Date.now() - t0, "ms ; actions de l'agent : taper le contrat, le versé, 1 date, Enregistrer)");
  app.closeSheet();
  // déjà un engagement : bouton payé directement
  click($('[data-act="nouveau"]')); type($("#ne-q"), "200123456"); await tick();
  assert($('.banner [data-act="payeConfirm"]'), "client déjà engagé : bouton « il vient payer » proposé");
  app.closeSheet();
  // 4. à compléter
  click($('[data-act="nouveau"]')); type($("#ne-q"), "200123457"); app.act_nouveau(); type($("#ne-q"), "20012"); await tick();
  click($('[data-act="draftForm"]')); await tick();
  $("#dr-s").value = "200123457"; $("#dr-s").dispatchEvent(new w.Event("input")); $("#dr-v").value = "2000"; click($('[data-act="draftOk"]')); await tick();
  assert(app.store.drafts.length === 1 && app.store.drafts[0].verse === 2000, "numéro noté pour plus tard");
  click($('[data-act="tab"][data-t="relances"]')); await tick();
  assert($(".grp.acompleter") && $(".grp.acompleter").textContent.includes("Mbock Paul"), "liste « À compléter » sur Relances");
  click($('[data-act="completer"]')); await tick();
  assert($(".client-box").textContent.includes("Mbock") && $("#f-v").value === "2000", "compléter : fiche et versé pré-remplis");
  click($('[data-act="enregistrer"]')); await tick(60);
  assert(app.store.drafts.length === 0 && app.store.engagements.some((e) => e.s === "200123457"), "engagement complété, retiré de la liste");
  app.closeSheet();
  // 5. relance en série
  const now = new Date().toISOString();
  const mk = (id, s, n, p, date) => ({ id, s, n, p, detteInitiale: 9000, verseGuichet: 0, detteActuelle: 9000, tranches: [{ id: id + "t", date, montant: 9000, statut: "attente" }], statut: "en_cours", relances: [], creePar: { uid: "x", nom: "Martial" }, creeLe: now, majLe: now });
  await app.store.saveEngagements([mk("r1", "2001234", "ESSOMBA JEAN", "237655333333", U.addDays(today, -2)), mk("r2", "20012345", "NJOCK ALICE", "", today), mk("r3", "300", "TEST JOUR", "237677999999", today)]);
  app.renderMain(); await tick();
  const fileIds = w.eval("Serie.file(engage.store.engagements, U.todayISO())");
  assert(fileIds[0] === "r1" && fileIds.includes("r3") && !fileIds.includes("r2"), "file : retard d'abord, client sans numéro exclu");
  assert($(".serie-btn") && $(".serie-btn").textContent.includes(String(fileIds.length)), "bouton « Relancer en série » avec le nombre de clients");
  click($(".serie-btn")); await tick();
  assert($("#serie").textContent.includes("Essomba") && $(".msg-preview").textContent.includes("n'a pas été honoré"), "1er client : message de retard déjà écrit");
  const n0 = fileIds.length;
  for (let k = 0; k < n0; k++) { click($('[data-act="serieEnvoyer"]')); await tick(450); }
  assert(opened.length === n0 && opened[0].includes("wa.me/237655333333") && opened.some((u) => u.includes("237677999999")), "chaque WhatsApp part vers le numéro de son client");
  assert($("#serie").textContent.includes("Relance terminée"), "écran de fin de série");
  assert(app.store.engagements.find((e) => e.id === "r1").relances.length === 1, "relance notée sur la carte");
  app.closeSheet(); app.renderMain(); await tick();
  assert(!$(".serie-btn"), "plus de bouton série : tous relancés aujourd'hui");
  // 6. bouton Payé
  click($('[data-act="payeConfirm"][data-id="r3"]')); await tick(); click($('.sheet [data-act="payer"]')); await tick(60);
  assert(app.store.engagements.find((e) => e.id === "r3").statut === "solde", "bouton Payé : engagement soldé");
  // 7. bilan
  click($('[data-act="tab"][data-t="bilan"]')); await tick();
  assert($(".res") && $$(".bars .bar").length === 8, "bilan : résultats et 8 semaines");
  assert($(".res .tile.good b").textContent.replace(/\s/g, "").startsWith("16000"), "récupéré ce mois : 5 000 + 2 000 versés + 9 000 payés = 16 000 F");
  w.navigator.share = undefined; await app.act_partagerBilan();
  assert(clip.includes("Promesses tenues") && clip.includes("16 000 F"), "résumé partageable");
  // 8. admin : la clé ne fait pas perdre les messages
  click($('[data-act="tab"][data-t="admin"]')); await tick();
  $("#cfg-vapid").value = "B" + "x".repeat(86); await app.act_saveVapid();
  $("#cfg-agence").value = "l'agence d'Eseka"; await app.act_saveCfg();
  assert(app.store.config.vapidKey === "B" + "x".repeat(86) && app.store.config.templates.rappel.includes("rappel"), "clé Web Push et messages gardés ensemble");
  // 9. résumé du matin
  const D = w.eval("Digest.textes(Digest.calc(engage.store.engagements, U.addDays(U.todayISO(), 1)))");
  console.log("   notif agent :", JSON.stringify(D.agent)); console.log("   notif admin :", JSON.stringify(D.admin));
  assert(D.agent && /relance/.test(D.agent.title), "texte de notification pour les agents");
  const errs = []; w.addEventListener("error", (e) => errs.push(e.message));
  console.log(process.exitCode ? "\nDES TESTS ONT ÉCHOUÉ" : "\nTOUS LES TESTS PASSENT"); setTimeout(() => process.exit(), 50);
})().catch((e) => { console.error(e); process.exit(1); });
