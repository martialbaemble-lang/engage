// Règles de la version 1.6 vérifiées une par une, sans écran (données fictives).
// Lancer : node tests/regles.test.js
const path = require("path");
const { chargerApp } = require(path.join(__dirname, "..", "outils", "commun", "charger-app.js"));
const { U, EngagementRules: R, Messages, Volet, Reference, Rapport, ImportService } = chargerApp();
const ok = (c, m) => { console.log((c ? "ok - " : "ÉCHEC - ") + m); if (!c) process.exitCode = 1; };
const cfg = { agence: "Eseka", templates: { rappel: "Bonjour {nom}, versez {montant} le {date}." } };
const sans = (x) => String(x).replace(/\s/g, "");

// Client fictif : une facture de consommation et une de fraude
const client = (s, factures) => ({ s, n: "CLIENT FICTIF", p: "237677000001", a: factures.reduce((t, f) => t + f[1], 0), i: factures });
const c = client("400000001", [["C1", 600000, "", "", "", "CONSO"], ["C2", 400000, "", "", "", "CONSO"], ["F1", 500000, "", "", "", "FRAUD"]]);

ok(Volet.typeFacture(c.i[2]) === "fraude" && Volet.typeFacture(c.i[0]) === "conso" && Volet.typeFacture(["X", 1, "", "", "", ""]) === "conso", "volet : FRAUD = fraude, CONSO ou vide = conso");
ok(Volet.client(c, "fraude").a === 500000 && Volet.client(c, "conso").a === 1000000 && Volet.client(c, "tout").a === 1500000, "volet : la dette ne compte que les factures du volet choisi");

// Montant actualisé : promesse 1 000 000, le fichier montre 500 000 déjà payés
const e = { s: c.s, n: c.n, detteInitiale: 1000000, verseGuichet: 0, tranches: [{ id: "t1", date: "2026-12-20", montant: 1000000, statut: "attente" }], statut: "en_cours" };
R.repartir(e, 500000, "2026-12-14T10:00:00Z", "import");
ok(e.tranches[0].verse === 500000 && R.du(e.tranches[0]) === 500000, "paiement partiel : il reste 500 000 à verser sur la tranche");
const msg = Messages.texte("rappel", e, cfg);
ok(msg.startsWith("Bonjour Mme (M.) Client Fictif") && sans(msg).includes(sans(U.money(500000))) && !sans(msg).includes(sans(U.money(1000000))), "message : « Mme (M.) » et le montant actualisé, jamais l'ancien");
R.repartir(e, 1200000, "2026-12-15T10:00:00Z", "import");
ok(e.tranches[0].statut === "paye" && (e.plus || []).reduce((t, x) => t + x.montant, 0) === 200000, "paiement au-delà de la promesse : tranche payée et 200 000 notés en plus");
R.recalculerStatut(e);
ok(e.statut === "solde", "paiement au-delà de la promesse : engagement tenu (soldé), il sort des relances");
e.detteActuelle = 300000;
const reste = Messages.texte("reste", e, cfg);
ok(/respecté/.test(reste) && sans(reste).includes(sans(U.money(300000))) && reste.includes("Mme (M.)"), "message pour le reste des factures antérieures, sans ambiguïté");
ok(Messages.texte("rappel", e, { ...cfg, templates: { rappel: "Bonjour M. {nom}" } }) === "Bonjour Mme (M.) Client Fictif", "pas de double politesse (« M. {nom} »)");

// Deux tranches : le paiement remplit la première puis la deuxième
const e2 = { tranches: [{ id: "a", date: "2026-12-16", montant: 300, statut: "attente" }, { id: "b", date: "2026-12-30", montant: 700, statut: "attente" }], statut: "en_cours" };
R.repartir(e2, 500, "2026-12-14T10:00:00Z", "import");
ok(e2.tranches[0].statut === "paye" && e2.tranches[1].verse === 200 && R.reste(e2) === 500, "deux tranches : 300 payés puis 200 sur la deuxième");
const enc = R.encaissements({ ...e2, creeLe: "2026-12-14T09:00:00Z", verseGuichet: 0 });
ok(enc.reduce((t, x) => t + x.montant, 0) === 500, "encaissements : 500 comptés une seule fois");

// Base de référence
const ref = { le: "2026-12-01T08:00:00Z", rows: Reference.construire([c]) };
const apres = [client("400000001", [["C2", 400000, "", "", "", "CONSO"], ["F1", 500000, "", "", "", "FRAUD"]])];
const cmp = Reference.comparer(ref, apres, []);
ok(cmp.total.recupere === 600000 && cmp.total.resteAujourdhui === 900000, "base de référence : 600 000 récupérés depuis le point de départ");
const cmpF = Reference.comparer(ref, apres, [], "fraude");
ok(cmpF.total.recupere === 0 && cmpF.total.montantRef === 500000, "base de référence filtrée sur la fraude");

// Rapport
const p = Rapport.periode("mois", "2026-12-14");
ok(p.du === "2026-12-01" && p.au === "2026-12-14", "rapport : période du mois");
const r = Rapport.calc([{ ...e2, id: "x", s: "1", n: "A", creeLe: "2026-12-14T09:00:00Z", verseGuichet: 1000, relances: [{ le: "2026-12-14T09:30:00Z", par: { nom: "Agent Fictif" }, type: "rappel" }] }], p);
ok(r.encaissements.total === 1500 && r.encaissements.guichet === 1000, "rapport : guichet + paiements vus dans le fichier");
ok(typeof Rapport.texte(r, "Ce mois", "Eseka") === "string" && !/undefined|NaN/.test(Rapport.texte(r, "Ce mois", "Eseka")), "rapport : texte à partager propre");
if (!process.exitCode) console.log("\nTOUS LES TESTS PASSENT");
