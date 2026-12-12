#!/usr/bin/env node
/* Engagé — résumé du matin envoyé sur les téléphones (7 h 30, heure de Douala).
   Lancé chaque jour par GitHub Actions (.github/workflows/notifications.yml).

   - Chaque agent actif qui a activé les notifications reçoit : relances du jour,
     échéances de demain. Un appui ouvre la liste des relances.
   - L'administrateur reçoit en plus les promesses non tenues hier (clients à couper).

   Le compte de service Firebase est lu dans la variable FIREBASE_SERVICE_ACCOUNT
   (secret GitHub, jamais dans le dépôt).

   Essai sans rien envoyer :  node envoyer.js --essai --donnees exemple.json
*/
"use strict";
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { Firestore } = require("../commun/firestore-rest.js");
const { chargerApp } = require("../commun/charger-app.js");

const args = process.argv.slice(2);
const ESSAI = args.includes("--essai") || process.env.DRY_RUN === "1";
const fichierDonnees = args.includes("--donnees") ? args[args.indexOf("--donnees") + 1] : null;
const app = chargerApp();

/* ---------- Jeton Google à partir du compte de service ---------- */
function compteDeService() {
  const brut = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!brut) throw new Error("Le secret FIREBASE_SERVICE_ACCOUNT est absent. Voir le README, section « Notifications du matin ».");
  const c = JSON.parse(brut);
  if (!c.client_email || !c.private_key || !c.project_id) throw new Error("Le secret FIREBASE_SERVICE_ACCOUNT n'est pas un fichier de compte de service complet.");
  return c;
}
function fabriquerJeton(compte) {
  let cache = null;
  return async () => {
    if (cache && cache.expire > Date.now() + 60000) return cache.jeton;
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
    const now = Math.floor(Date.now() / 1000);
    const corps = b64({ alg: "RS256", typ: "JWT" }) + "." + b64({
      iss: compte.client_email, aud: compte.token_uri || "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600,
      scope: "https://www.googleapis.com/auth/datastore https://www.googleapis.com/auth/firebase.messaging"
    });
    const sig = crypto.createSign("RSA-SHA256").update(corps).sign(compte.private_key, "base64url");
    const r = await fetch(compte.token_uri || "https://oauth2.googleapis.com/token", {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: corps + "." + sig })
    });
    const j = await r.json();
    if (!r.ok) throw new Error("Connexion du compte de service refusée : " + (j.error_description || j.error || r.status));
    cache = { jeton: j.access_token, expire: Date.now() + j.expires_in * 1000 };
    return cache.jeton;
  };
}

/* ---------- Construction des messages (sans réseau, testable) ---------- */
/**
 * @returns [{ uid, nom, token, title, body, tag }]
 */
function preparerEnvois({ engagements, agents, tokens }, today = app.U.todayISO()) {
  const d = app.Digest.calc(engagements, today);
  const t = app.Digest.textes(d);
  const parUid = new Map(agents.map((a) => [a.id || a.uid, a]));
  const envois = [];
  for (const tk of tokens) {
    const uid = tk.id || tk.uid;
    const a = parUid.get(uid);
    if (!a || a.actif === false || !tk.token) continue;
    if (t.agent) envois.push({ uid, nom: a.nom, token: tk.token, ...t.agent, tag: "engage-matin" });
    if (a.role === "admin" && t.admin) envois.push({ uid, nom: a.nom, token: tk.token, ...t.admin, tag: "engage-non-tenus" });
  }
  return { digest: d, textes: t, envois };
}

/* ---------- Envoi par Firebase Cloud Messaging ---------- */
async function envoyerFCM(projet, jeton, e) {
  const r = await fetch(`https://fcm.googleapis.com/v1/projects/${projet}/messages:send`, {
    method: "POST",
    headers: { Authorization: "Bearer " + (await jeton()), "Content-Type": "application/json" },
    body: JSON.stringify({ message: {
      token: e.token,
      data: { title: e.title, body: e.body, tag: e.tag, url: "./?tab=relances" },
      webpush: { headers: { Urgency: "high", TTL: "43200" } }
    } })
  });
  if (r.ok) return { ok: true };
  const j = await r.json().catch(() => ({}));
  const code = j.error && (j.error.details || []).map((x) => x.errorCode).find(Boolean);
  return { ok: false, perime: r.status === 404 || code === "UNREGISTERED" || code === "INVALID_ARGUMENT", msg: (j.error && j.error.message) || String(r.status) };
}

async function principal() {
  let donnees, db = null, compte = null, jeton = null;
  if (fichierDonnees) {
    donnees = JSON.parse(fs.readFileSync(path.resolve(fichierDonnees), "utf8"));
  } else {
    compte = compteDeService();
    jeton = fabriquerJeton(compte);
    db = new Firestore(compte.project_id, jeton);
    const [engagements, agents, tokens] = await Promise.all([db.lister("engagements"), db.lister("agents"), db.lister("tokens")]);
    donnees = { engagements, agents, tokens };
  }
  const today = process.env.ENGAGE_DATE || app.U.todayISO();
  const { digest, envois } = preparerEnvois(donnees, today);
  console.log(`Résumé du ${today} : ${digest.retard} en retard, ${digest.jour} du jour, ${digest.rappel} rappels, ${digest.demain} pour demain, ${digest.nonTenusHier.length} non tenus hier.`);
  console.log(`${donnees.tokens.length} téléphone(s) inscrit(s), ${envois.length} notification(s) à envoyer.`);
  if (ESSAI || !db) {
    envois.forEach((e) => console.log(`  [essai] ${e.nom} : ${e.title} — ${e.body}`));
    return;
  }
  let ok = 0; const perimes = new Set();
  for (const e of envois) {
    const r = await envoyerFCM(compte.project_id, jeton, e);
    if (r.ok) ok++;
    else { console.log(`  Échec pour ${e.nom} : ${r.msg}`); if (r.perime) perimes.add(e.uid); }
  }
  for (const uid of perimes) await db.supprimer("tokens", uid);
  console.log(`${ok} envoyée(s).${perimes.size ? ` ${perimes.size} téléphone(s) désinscrit(s) (application désinstallée ou notifications retirées).` : ""}`);
  if (envois.length && !ok) process.exitCode = 1;
}

if (require.main === module) principal().catch((e) => { console.error("Erreur : " + e.message); process.exit(1); });
module.exports = { preparerEnvois };
