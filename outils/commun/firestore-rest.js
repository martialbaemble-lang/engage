/* Engagé — accès à Firestore par l'API REST, sans dépendance (Node 18 ou plus).
   Utilisé par l'envoi des notifications (GitHub) et par l'import automatique (PC du bureau).
   Le jeton d'accès vient soit d'un compte de service (GitHub), soit de la connexion
   de l'administrateur (PC du bureau) : dans ce cas les règles de sécurité s'appliquent. */
"use strict";

/** Valeur JavaScript -> valeur Firestore (même codage que le SDK web). */
function versFirestore(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") return Number.isSafeInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) {
    if (v.some(Array.isArray)) throw new Error("Firestore refuse les listes de listes.");
    return { arrayValue: { values: v.map(versFirestore) } };
  }
  if (typeof v === "object") return { mapValue: { fields: champs(v) } };
  throw new Error("Type non pris en charge : " + typeof v);
}
function champs(obj) {
  const f = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined) f[k] = versFirestore(v);
  return f;
}
/** Valeur Firestore -> valeur JavaScript. */
function depuisFirestore(v) {
  if (!v || "nullValue" in v) return null;
  if ("booleanValue" in v) return v.booleanValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number(v.doubleValue);
  if ("stringValue" in v) return v.stringValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(depuisFirestore);
  if ("mapValue" in v) return objet(v.mapValue.fields || {});
  return null;
}
function objet(fields) {
  const o = {};
  for (const [k, v] of Object.entries(fields || {})) o[k] = depuisFirestore(v);
  return o;
}

class Firestore {
  /** @param {string} projet  identifiant du projet Firebase
   *  @param {() => Promise<string>} jeton  fonction qui rend un jeton d'accès valide */
  constructor(projet, jeton) {
    this.projet = projet;
    this.jeton = jeton;
    this.racine = `projects/${projet}/databases/(default)/documents`;
    this.url = `https://firestore.googleapis.com/v1/${this.racine}`;
  }
  async _req(methode, url, corps) {
    const r = await fetch(url, {
      method: methode,
      headers: { Authorization: "Bearer " + (await this.jeton()), "Content-Type": "application/json" },
      body: corps ? JSON.stringify(corps) : undefined
    });
    if (r.status === 404 && methode === "GET") return null;
    const txt = await r.text();
    if (!r.ok) {
      let msg = txt;
      try { msg = JSON.parse(txt).error.message; } catch {}
      const e = new Error(`Firestore ${r.status} : ${msg}`); e.status = r.status; throw e;
    }
    return txt ? JSON.parse(txt) : {};
  }
  /** Tous les documents d'une collection : [{ id, ...données }]. */
  async lister(collection) {
    const out = []; let page = "";
    do {
      const j = await this._req("GET", `${this.url}/${collection}?pageSize=300${page ? "&pageToken=" + encodeURIComponent(page) : ""}`);
      for (const d of (j && j.documents) || []) out.push({ id: d.name.split("/").pop(), ...objet(d.fields) });
      page = j && j.nextPageToken;
    } while (page);
    return out;
  }
  async lire(collection, id) {
    const d = await this._req("GET", `${this.url}/${collection}/${encodeURIComponent(id)}`);
    return d ? { id, ...objet(d.fields) } : null;
  }
  /** Écritures groupées : [{ ecrire: [collection, id, données] } | { supprimer: [collection, id] }]. 500 au plus par lot. */
  async ecrire(ops) {
    for (let i = 0; i < ops.length; i += 450) {
      const writes = ops.slice(i, i + 450).map((o) => o.supprimer
        ? { delete: `${this.racine}/${o.supprimer[0]}/${o.supprimer[1]}` }
        : { update: { name: `${this.racine}/${o.ecrire[0]}/${o.ecrire[1]}`, fields: champs(o.ecrire[2]) } });
      await this._req("POST", `${this.url}:commit`, { writes });
    }
  }
  async supprimer(collection, id) { await this.ecrire([{ supprimer: [collection, id] }]); }
}

module.exports = { Firestore, versFirestore, depuisFirestore, champs, objet };
