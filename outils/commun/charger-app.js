/* Engagé — charge les règles de l'application (js/util.js, js/engine.js) dans Node,
   pour que les outils calculent exactement comme l'application. */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

function chargerApp(racine = path.join(__dirname, "..", "..")) {
  const ctx = vm.createContext({ console, structuredClone, setTimeout, Intl, Date, Math, JSON });
  const code = ["js/util.js", "js/engine.js"].map((f) => fs.readFileSync(path.join(racine, f), "utf8")).join("\n;\n");
  vm.runInContext(code + "\n;this.__app = { U, STATUT, ImportService, Digest, Resultats, Serie, Stats, EngagementRules, Messages, DEFAULT_TEMPLATES, Volet, ResteDu, Reference, Rapport };", ctx, { filename: "engage-app.js" });
  return ctx.__app;
}
module.exports = { chargerApp };
