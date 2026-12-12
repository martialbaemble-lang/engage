#!/usr/bin/env node
/* Engagé — import automatique du fichier des impayés depuis le PC du bureau.

   Le script surveille le dossier où arrive l'export (UNPAID_FOR_DIVISION…).
   Dès qu'un nouveau fichier apparaît, il fait exactement ce que fait le bouton
   « Mettre à jour la base » de l'écran Admin : nouvelle liste de clients, paiements
   détectés sur les engagements, ligne dans l'historique des imports.

   Commandes :
     node engage-import.js --config            première fois : dossier, agence, PIN administrateur
     node engage-import.js --surveiller        tourne en continu (lancé au démarrage de Windows)
     node engage-import.js --une-fois          importe le fichier le plus récent puis s'arrête
     node engage-import.js --essai FICHIER     lit un fichier et affiche le résumé, sans rien envoyer

   Le PIN n'est jamais enregistré : seule une clé de session Firebase est gardée
   dans %APPDATA%\Engage (elle cesse de marcher si le PIN administrateur change).
*/
"use strict";
const fs = require("fs");
const os = require("os");
const path = require("path");
const vm = require("vm");
const readline = require("readline");
const { Firestore } = require("../commun/firestore-rest.js");
const { chargerApp } = require("../commun/charger-app.js");

const RACINE = path.join(__dirname, "..", "..");
const app = chargerApp(RACINE);
const { U, ImportService } = app;
const XLSX = require(path.join(RACINE, "vendor", "xlsx.full.min.js"));

/* ---------- Réglages de l'application (js/config.js) ---------- */
const CFG_APP = (() => {
  const ctx = vm.createContext({ window: {} });
  vm.runInContext(fs.readFileSync(path.join(RACINE, "js", "config.js"), "utf8"), ctx);
  return ctx.window.ENGAGE_CONFIG;
})();

/* ---------- Fichiers locaux ---------- */
const DOSSIER_LOCAL = path.join(process.env.APPDATA || path.join(os.homedir(), ".config"), "Engage");
const FICHIER_REGLAGES = path.join(DOSSIER_LOCAL, "import.json");
const FICHIER_JOURNAL = path.join(DOSSIER_LOCAL, "import.log");
const MOTIF = /UNPAID_FOR_DIVISION/i;
const EXTENSIONS = /\.(xlsx|xls|csv)$/i;

function journal(msg) {
  const ligne = `${new Date().toLocaleString("fr-FR")}  ${msg}`;
  console.log(ligne);
  try { fs.mkdirSync(DOSSIER_LOCAL, { recursive: true }); fs.appendFileSync(FICHIER_JOURNAL, ligne + os.EOL); } catch {}
}
function lireReglages() {
  try { return JSON.parse(fs.readFileSync(FICHIER_REGLAGES, "utf8")); } catch { return null; }
}
function ecrireReglages(r) {
  fs.mkdirSync(DOSSIER_LOCAL, { recursive: true });
  fs.writeFileSync(FICHIER_REGLAGES, JSON.stringify(r, null, 2));
}

/* ---------- Connexion Firebase (compte administrateur) ---------- */
async function connexion(pin) {
  const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${CFG_APP.FIREBASE_CONFIG.apiKey}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "a" + CFG_APP.ADMIN_CODE + CFG_APP.AUTH_SUFFIX, password: "pin-" + pin + "-engage", returnSecureToken: true })
  });
  const j = await r.json();
  if (!r.ok) throw new Error(/INVALID|PASSWORD|CREDENTIAL/.test(j.error && j.error.message) ? "PIN administrateur incorrect." : "Connexion refusée : " + (j.error && j.error.message));
  return j.refreshToken;
}
function fabriquerJeton(reglages) {
  let cache = null;
  return async () => {
    if (cache && cache.expire > Date.now() + 60000) return cache.jeton;
    const r = await fetch(`https://securetoken.googleapis.com/v1/token?key=${CFG_APP.FIREBASE_CONFIG.apiKey}`, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: reglages.session })
    });
    const j = await r.json();
    if (!r.ok) throw new Error("La session a expiré (PIN changé ?). Relancez : node engage-import.js --config");
    if (j.refresh_token && j.refresh_token !== reglages.session) { reglages.session = j.refresh_token; ecrireReglages(reglages); }
    cache = { jeton: j.id_token, expire: Date.now() + Number(j.expires_in) * 1000 };
    return cache.jeton;
  };
}

/* ---------- Lecture du fichier ---------- */
function lireFichier(chemin, agenceVoulue) {
  const wb = XLSX.read(fs.readFileSync(chemin), { type: "buffer", cellDates: true, dense: true });
  for (const name of wb.SheetNames) {
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: "" });
    const f = ImportService._analyserFactures(rows);
    if (!f.ok) continue;
    const a = f.agences.find((x) => x.nom === agenceVoulue) || f.agences.find((x) => U.norm(x.nom) === U.norm(agenceVoulue));
    if (!a) throw new Error(`Agence « ${agenceVoulue} » absente du fichier (agences trouvées : ${f.agences.map((x) => x.nom).join(", ")}).`);
    return { feuille: name, agence: a.nom, clients: a.clients };
  }
  throw new Error("Ce fichier n'est pas l'export par facture attendu (colonnes SERVICE_NO, CUST_NAME, BILL_NO, DUE_AMT).");
}

/* ---------- Envoi dans Engagé (même format que l'application) ---------- */
const versLigne = (c) => [c.s, c.n, c.m, c.p, c.a, c.f, c.d, c.z, c.g, c.mo, c.i || null, c.x || null];
const depuisLigne = (r) => ({ s: r[0], n: r[1], m: r[2], p: r[3], a: r[4], f: r[5], d: r[6], z: r[7], g: r[8], mo: r[9], i: r[10] || null, x: r[11] || null });

async function clientsActuels(db) {
  const meta = await db.lire("snapshot", "meta");
  if (!meta || !meta.parts) return [];
  const parts = await Promise.all(Array.from({ length: meta.parts }, (_, i) => db.lire("snapshot", "part_" + i)));
  return parts.flatMap((p) => (p ? JSON.parse(p.rows) : [])).map(depuisLigne);
}

async function importer(db, chemin, reglages) {
  const nomFichier = path.basename(chemin);
  const lu = lireFichier(chemin, reglages.agence);
  const [anciens, engagementsDocs] = await Promise.all([clientsActuels(db), db.lister("engagements")]);
  const engagements = engagementsDocs; // { id, ...données }
  const diff = ImportService.comparer(anciens, lu.clients);
  const engMaj = ImportService.majEngagements(engagements, lu.clients);

  // Liste des clients découpée en blocs de moins de 700 Ko (limite Firestore : 1 Mo par document)
  const lignes = lu.clients.map(versLigne);
  const parts = []; let cur = [], taille = 0;
  for (const r of lignes) {
    const t = JSON.stringify(r).length + 1;
    if (cur.length && taille + t > 700000) { parts.push(cur); cur = []; taille = 0; }
    cur.push(r); taille += t;
  }
  if (cur.length) parts.push(cur);

  const importedAt = new Date().toISOString();
  const meta = { count: lu.clients.length, montantTotal: diff.montantTotal, importedAt, importedBy: "Import automatique",
                 fileName: nomFichier + " / " + lu.feuille, type: "factures", agence: lu.agence, parts: parts.length, version: U.uid() };
  // Les blocs d'abord, la fiche « meta » en dernier : les téléphones ne rechargent qu'une liste complète.
  for (let i = 0; i < parts.length; i++) await db.ecrire([{ ecrire: ["snapshot", "part_" + i, { rows: JSON.stringify(parts[i]) }] }]);
  await db.ecrire([{ ecrire: ["snapshot", "meta", meta] }]);
  if (engMaj.length) {
    await db.ecrire(engMaj.map((e) => { const { id, ...reste } = JSON.parse(JSON.stringify(e)); return { ecrire: ["engagements", id, reste] }; }));
  }
  const log = { id: U.uid(), le: importedAt, par: "Import automatique", fichier: meta.fileName, agence: meta.agence,
                total: diff.total, sortis: diff.sortis, montantSortis: diff.montantSortis, baisses: diff.baisses, engMaj: engMaj.length };
  await db.ecrire([{ ecrire: ["imports", log.id, log] }]);
  const soldes = engMaj.filter((e) => e.statut === app.STATUT.SOLDE).length;
  journal(`Importé « ${nomFichier} » : ${diff.total} clients, ${diff.sortis} sortis (ont payé), ${engMaj.length} engagement(s) mis à jour dont ${soldes} soldé(s).`);
}

/* ---------- Recherche du nouveau fichier ---------- */
function plusRecent(dossier) {
  const fichiers = fs.readdirSync(dossier)
    .filter((f) => MOTIF.test(f) && EXTENSIONS.test(f) && !f.startsWith("~$"))
    .map((f) => { const p = path.join(dossier, f); const s = fs.statSync(p); return { p, mtime: s.mtimeMs, size: s.size }; })
    .sort((a, b) => b.mtime - a.mtime);
  return fichiers[0] || null;
}

async function surveiller(reglages, uneFois) {
  const db = new Firestore(CFG_APP.FIREBASE_CONFIG.projectId, fabriquerJeton(reglages));
  let attente = null; // fichier vu mais peut-être encore en cours de copie
  const tour = async () => {
    try {
      const f = plusRecent(reglages.dossier);
      if (!f) { if (uneFois) journal("Aucun fichier UNPAID_FOR_DIVISION dans " + reglages.dossier); return; }
      const deja = reglages.dernier && reglages.dernier.p === f.p && reglages.dernier.mtime === f.mtime;
      if (deja && !uneFois) return;
      // On attend que la taille ne bouge plus (téléchargement terminé)
      if (!uneFois && (!attente || attente.p !== f.p || attente.size !== f.size || attente.mtime !== f.mtime)) { attente = f; return; }
      await importer(db, f.p, reglages);
      reglages.dernier = { p: f.p, mtime: f.mtime };
      ecrireReglages(reglages);
      attente = null;
    } catch (e) { journal("Erreur : " + e.message); if (uneFois) process.exitCode = 1; }
  };
  if (uneFois) return tour();
  journal(`Surveillance de ${reglages.dossier} (agence ${reglages.agence}). Laissez cette fenêtre réduite.`);
  await tour();
  setInterval(tour, 60 * 1000);
}

/* ---------- Première configuration ---------- */
function question(rl, q, def = "") {
  return new Promise((ok) => rl.question(def ? `${q} [${def}] : ` : `${q} : `, (r) => ok(r.trim() || def)));
}
function questionCachee(q) {
  return new Promise((ok) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => { if (s.includes(q)) rl.output.write(s); else rl.output.write("*"); };
    rl.question(q, (r) => { rl.close(); process.stdout.write(os.EOL); ok(r.trim()); });
  });
}
async function configurer() {
  const ancien = lireReglages() || {};
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log("Engagé — réglage de l'import automatique\n");
  const dossier = await question(rl, "Dossier où arrive l'export des impayés", ancien.dossier || path.join(os.homedir(), "Downloads"));
  if (!fs.existsSync(dossier)) { rl.close(); throw new Error("Ce dossier n'existe pas : " + dossier); }
  const agence = await question(rl, "Agence à importer (comme dans le fichier)", ancien.agence || "CSC_ESEKA");
  rl.close();
  const pin = await questionCachee("PIN administrateur (code 00) : ");
  const session = await connexion(pin);
  ecrireReglages({ dossier, agence, session, dernier: ancien.dernier || null });
  journal("Réglages enregistrés. Le PIN n'est pas gardé.");
  console.log("\nC'est prêt. Pour lancer la surveillance : node engage-import.js --surveiller");
}

/* ---------- Démarrage ---------- */
module.exports = { importer, lireFichier };
if (require.main === module) (async () => {
  const a = process.argv.slice(2);
  if (a.includes("--config")) return configurer();
  if (a.includes("--essai")) {
    const chemin = a[a.indexOf("--essai") + 1];
    const agence = (lireReglages() || {}).agence || "CSC_ESEKA";
    const lu = lireFichier(chemin, agence);
    const total = lu.clients.reduce((s, c) => s + c.a, 0);
    console.log(`Feuille « ${lu.feuille} », agence ${lu.agence} : ${lu.clients.length} clients, ${lu.clients.reduce((n, c) => n + c.i.length, 0)} factures, ${U.money(total)}. Rien n'a été envoyé.`);
    return;
  }
  const reglages = lireReglages();
  if (!reglages || !reglages.session) throw new Error("Pas encore réglé. Lancez d'abord : node engage-import.js --config");
  if (a.includes("--une-fois")) return surveiller(reglages, true);
  return surveiller(reglages, false);
})().catch((e) => { journal("Erreur : " + e.message); process.exit(1); });
