// Essai de l'import automatique avec deux exports fictifs et une base en mémoire (rien n'est envoyé).
// Lancer : node tests/import.test.js
const fs = require("fs"), os = require("os"), path = require("path");
const RACINE = path.join(__dirname, "..");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "engage-"));
process.env.APPDATA = TMP;
const { importer } = require(path.join(RACINE, "outils", "import-auto", "engage-import.js"));
const XLSX = require(path.join(RACINE, "vendor", "xlsx.full.min.js"));
const head = ["SERVICE_NO","CUST_NAME","BILL_NO","DUE_AMT","DUE_DATE","PHONE_NUMBER","AGENCE","METER_NUMBER"];
const make = (rows, f) => { const ws = XLSX.utils.aoa_to_sheet([head, ...rows]); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Feuil1"); require("fs").writeFileSync(f, XLSX.write(wb, { type: "buffer", bookType: "xlsx" })); };
make([["100000001","CLIENT FICTIF UN","F1",10000,"01/12/2026","677000001","CSC_ESEKA","M1"],
      ["100000001","CLIENT FICTIF UN","F2",5000,"05/12/2026","677000001","CSC_ESEKA","M1"],
      ["100000002","CLIENT FICTIF DEUX","F3",8000,"01/12/2026","699000002","CSC_ESEKA","M2"],
      ["100000009","AUTRE AGENCE","F9",1000,"01/12/2026","","CSC_AUTRE","M9"]], path.join(TMP, "UNPAID_FOR_DIVISION_DPC_ESEKA_J1.xlsx"));
// lendemain : F1 payée, client 2 sorti (tout payé)
make([["100000001","CLIENT FICTIF UN","F2",5000,"05/12/2026","677000001","CSC_ESEKA","M1"],
      ["100000003","CLIENT FICTIF TROIS","F4",4000,"06/12/2026","","CSC_ESEKA","M3"]], path.join(TMP, "UNPAID_FOR_DIVISION_DPC_ESEKA_J2.xlsx"));


const mem = { snapshot: {}, engagements: {}, imports: {} };
const db = {
  async lire(c, id) { return mem[c][id] ? { id, ...JSON.parse(JSON.stringify(mem[c][id])) } : null; },
  async lister(c) { return Object.entries(mem[c]).map(([id, d]) => ({ id, ...JSON.parse(JSON.stringify(d)) })); },
  async ecrire(ops) { for (const o of ops) { const [c, id, d] = o.ecrire; mem[c][id] = JSON.parse(JSON.stringify(d)); } }
};
const ok = (c, m) => { console.log((c ? "ok - " : "ÉCHEC - ") + m); if (!c) process.exitCode = 1; };
(async () => {
  await importer(db, path.join(TMP, "UNPAID_FOR_DIVISION_DPC_ESEKA_J1.xlsx"), { agence: "CSC_ESEKA" });
  ok(mem.snapshot.meta.count === 2 && mem.snapshot.meta.importedBy === "Import automatique", "1er import : 2 clients de l'agence, pas l'autre agence");
  const rows = JSON.parse(mem.snapshot.part_0.rows);
  ok(rows[0][4] === 15000 && rows[0][10].length === 2 && rows[0][3] === "237677000001", "factures regroupées par client, téléphone au bon format");
  // engagements pris au guichet avec la liste des factures du jour
  const now = new Date().toISOString();
  mem.engagements.e1 = { s: "100000001", n: "CLIENT FICTIF UN", p: "237677000001", detteInitiale: 15000, verseGuichet: 0, detteActuelle: 15000,
    factures: [{ n: "F1", a: 10000 }, { n: "F2", a: 5000 }], tranches: [{ id: "t1", date: "2026-12-14", montant: 10000, statut: "attente" }, { id: "t2", date: "2026-12-20", montant: 5000, statut: "attente" }],
    statut: "en_cours", relances: [], creeLe: now, majLe: now };
  mem.engagements.e2 = { s: "100000002", n: "CLIENT FICTIF DEUX", p: "", detteInitiale: 8000, verseGuichet: 0, detteActuelle: 8000,
    factures: [{ n: "F3", a: 8000 }], tranches: [{ id: "t3", date: "2026-12-14", montant: 8000, statut: "attente" }], statut: "en_cours", relances: [], creeLe: now, majLe: now };
  await importer(db, path.join(TMP, "UNPAID_FOR_DIVISION_DPC_ESEKA_J2.xlsx"), { agence: "CSC_ESEKA" });
  const e1 = mem.engagements.e1, e2 = mem.engagements.e2;
  ok(e1.tranches[0].statut === "paye" && e1.tranches[1].statut !== "paye" && e1.statut === "en_cours", "client 1 : facture F1 payée, 1re tranche payée, la 2e reste due");
  ok(e2.statut === "solde", "client 2 sorti du fichier : engagement soldé");
  ok(!("id" in e1), "le format des engagements reste celui de l'application");
  const imp = Object.values(mem.imports);
  ok(imp.length === 2 && imp[1].sortis === 1 && imp[1].engMaj === 2, "historique des imports : 1 client sorti, 2 engagements mis à jour");
})();
