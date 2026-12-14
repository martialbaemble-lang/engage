#!/usr/bin/env python3
"""Engagé — génère docs/Dossier technique Engage.pdf (ReportLab).
Lancer : python3 docs/generer-dossier.py"""
import os
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_CENTER
from reportlab.platypus import (BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer, Table,
                                TableStyle, Preformatted, PageBreak, KeepTogether, NextPageTemplate)
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont

VERSION = "1.6.0"
DATE = "14 décembre 2026"
ICI = os.path.dirname(os.path.abspath(__file__))
SORTIE = os.path.join(ICI, "Dossier technique Engage.pdf")

F = "/usr/share/fonts/truetype/dejavu/"
pdfmetrics.registerFont(TTFont("Sans", F + "DejaVuSans.ttf"))
pdfmetrics.registerFont(TTFont("Sans-B", F + "DejaVuSans-Bold.ttf"))
pdfmetrics.registerFont(TTFont("Sans-I", F + ("DejaVuSans-Oblique.ttf" if os.path.exists(F + "DejaVuSans-Oblique.ttf") else "DejaVuSans.ttf")))
pdfmetrics.registerFont(TTFont("Mono", F + "DejaVuSansMono.ttf"))
from reportlab.pdfbase.pdfmetrics import registerFontFamily
registerFontFamily("Sans", normal="Sans", bold="Sans-B", italic="Sans-I", boldItalic="Sans-B")

VERT = colors.HexColor("#0E7C66"); ENCRE = colors.HexColor("#1F2A30"); GRIS = colors.HexColor("#5F6B72")
FOND = colors.HexColor("#EEF5F3"); TRAIT = colors.HexColor("#C9D6D2"); NEUF = colors.HexColor("#FFF4D6")

st = {
    "p": ParagraphStyle("p", fontName="Sans", fontSize=10, leading=14.5, textColor=ENCRE, spaceAfter=6),
    "h1": ParagraphStyle("h1", fontName="Sans-B", fontSize=15, leading=19, textColor=VERT, spaceBefore=14, spaceAfter=8),
    "h2": ParagraphStyle("h2", fontName="Sans-B", fontSize=11.5, leading=15, textColor=ENCRE, spaceBefore=9, spaceAfter=5),
    "li": ParagraphStyle("li", fontName="Sans", fontSize=10, leading=14, textColor=ENCRE, leftIndent=14, bulletIndent=3, spaceAfter=3),
    "cell": ParagraphStyle("cell", fontName="Sans", fontSize=8.8, leading=11.5, textColor=ENCRE),
    "cellb": ParagraphStyle("cellb", fontName="Sans-B", fontSize=8.8, leading=11.5, textColor=colors.white),
    "code": ParagraphStyle("code", fontName="Mono", fontSize=8, leading=10.5, textColor=ENCRE, backColor=FOND,
                           borderPadding=6, leftIndent=6, rightIndent=6, spaceBefore=4, spaceAfter=10),
    "note": ParagraphStyle("note", fontName="Sans-I", fontSize=9, leading=12.5, textColor=GRIS, spaceAfter=6),
}
P = lambda t, s="p": Paragraph(t, st[s])
H1 = lambda t: P(t, "h1"); H2 = lambda t: P(t, "h2")
def L(items): return [Paragraph(i, st["li"], bulletText="•") for i in items]
def CODE(t): return Preformatted(t.strip("\n"), st["code"])
def TAB(rows, widths, neuf_col=None):
    data = [[Paragraph(str(c), st["cellb"]) for c in rows[0]]] + [[Paragraph(str(c), st["cell"]) for c in r] for r in rows[1:]]
    t = Table(data, colWidths=[w * mm for w in widths], repeatRows=1)
    s = [("BACKGROUND", (0, 0), (-1, 0), VERT), ("VALIGN", (0, 0), (-1, -1), "TOP"),
         ("LINEBELOW", (0, 1), (-1, -1), 0.4, TRAIT), ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4)]
    if neuf_col is not None:
        for i, r in enumerate(rows[1:], start=1):
            if "1.6" in str(r[neuf_col]): s.append(("BACKGROUND", (0, i), (-1, i), NEUF))
    t.setStyle(TableStyle(s)); return t

def pied(c, doc):
    c.saveState(); c.setFont("Sans", 8); c.setFillColor(GRIS)
    c.drawString(20 * mm, 12 * mm, f"Engagé · dossier technique v{VERSION}")
    c.drawRightString(190 * mm, 12 * mm, f"page {doc.page}"); c.restoreState()
def couverture(c, doc):
    c.saveState(); c.setFillColor(VERT); c.rect(0, 200 * mm, 210 * mm, 97 * mm, fill=1, stroke=0)
    c.setFillColor(colors.white); c.roundRect(20 * mm, 255 * mm, 22 * mm, 22 * mm, 4 * mm, fill=1, stroke=0)
    c.setFillColor(VERT); c.setFont("Sans-B", 20); c.drawCentredString(31 * mm, 262.5 * mm, "E")
    c.setFillColor(colors.white); c.setFont("Sans-B", 30); c.drawString(20 * mm, 232 * mm, "Engagé")
    c.setFont("Sans", 13); c.drawString(20 * mm, 222 * mm, "Suivi des promesses de paiement des clients")
    c.drawString(20 * mm, 214 * mm, "Recouvrement · agence d'Eseka")
    c.setFillColor(ENCRE); c.setFont("Sans-B", 18); c.drawString(20 * mm, 175 * mm, "DOSSIER TECHNIQUE")
    c.setFont("Sans", 11); c.setFillColor(GRIS)
    for i, t in enumerate(["Cahier des charges · architecture · langages",
                           "Paradigme orienté objet · modèle de données",
                           "Saisie rapide · relance en série · notifications · import automatique",
                           "Version 1.6 : volets, modification, montants actualisés, rapport, base de référence",
                           "Sécurité · tests · mise en service · évolutions"]):
        c.drawString(20 * mm, (163 - 7 * i) * mm, t)
    c.setFillColor(ENCRE); c.setFont("Sans-B", 11); c.drawString(20 * mm, 40 * mm, f"Version {VERSION}, {DATE}")
    c.setFont("Sans", 10); c.setFillColor(GRIS)
    c.drawString(20 * mm, 33 * mm, "Projet de Martial · code : github.com/martialbaemble-lang/engage")
    c.drawString(20 * mm, 27 * mm, "Application : engage-4a66c.web.app"); c.restoreState()

doc = BaseDocTemplate(SORTIE, pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=18 * mm, bottomMargin=20 * mm,
                      title="Engagé — dossier technique", author="Martial")
cadre = Frame(doc.leftMargin, doc.bottomMargin, doc.width, doc.height, id="f")
doc.addPageTemplates([PageTemplate("cover", [cadre], onPage=couverture), PageTemplate("normal", [cadre], onPage=pied)])

E = [NextPageTemplate("normal"), PageBreak()]

E += [H1("1. Le problème et l'objectif"),
      P("Au guichet, beaucoup de clients en impayé ne peuvent pas tout régler. Ils promettent de « venir finir tel jour ». Ces promesses étaient rarement notées de façon exploitable : le jour venu, personne ne savait plus de quel client il s'agissait, et l'argent promis ne rentrait pas."),
      P("<b>Engagé</b> transforme chaque promesse en un engagement daté, visible de toute l'équipe. Le jour de l'échéance, les agents savent quels clients relancer en priorité. Si la promesse n'est pas tenue, le dossier part en coupure."),
      H2("Objectifs mesurables"),
      *L(["Noter un engagement en <b>moins de 10 secondes</b> au guichet, sans retarder l'encaissement (version 1.5).",
          "Ne jamais relancer un client qui a déjà payé : la base est mise à jour à chaque import du fichier des impayés, désormais automatiquement.",
          "Montrer à la hiérarchie le <b>montant récupéré</b> grâce aux engagements et la <b>part des promesses tenues</b>.",
          "Prévenir chaque agent le matin des relances du jour, sans qu'il ait à ouvrir l'appli pour le savoir.",
          "Aucun coût : pas de SMS payants, pas de formule payante, relances WhatsApp depuis le téléphone de l'agent."])]

E += [H1("2. Cahier des charges"), H2("2.1 Acteurs"),
      TAB([["Acteur", "Ce qu'il fait"],
           ["Administrateur (Martial, code 00)", "Crée et désactive les agents, règle les messages WhatsApp et les notifications. L'import du fichier des impayés se fait tout seul depuis le PC du bureau (ou à la main dans Admin)."],
           ["Agent (codes 01, 02…)", "Note les engagements au guichet, relance en série, marque les paiements, les reports et les engagements non tenus. Reçoit le résumé du matin."],
           ["Client", "Reçoit la confirmation de son engagement, un rappel avant l'échéance, un message le jour J, puis un avertissement de coupure en cas de retard."]],
          [48, 122]),
      H2("2.2 Exigences fonctionnelles"),
      P("Les lignes surlignées sont nouvelles en version 1.6.", "note"),
      TAB([["N°", "Exigence", "Version"],
           ["F1", "Retrouver un client par nom, contrat ou compteur (sans accents ni majuscules).", "1.0"],
           ["F2", "Saisir le montant versé au guichet ; reste à payer calculé.", "1.0"],
           ["F3", "Échéancier en 1 à 4 tranches.", "1.0"],
           ["F4", "Message WhatsApp de confirmation avec l'avertissement de coupure.", "1.0"],
           ["F5", "Écran « Relances » : en retard, aujourd'hui, rappel J-2, reste de la semaine.", "1.0"],
           ["F6", "Relance WhatsApp, SMS ou appel en un appui, avec historique.", "1.0 / 1.3"],
           ["F7", "Actions : payé, report, relance terrain, non tenu (coupure), remise en cours.", "1.0"],
           ["F8", "Import de l'export par facture UNPAID_FOR_DIVISION, choix de l'agence, aperçu.", "1.2"],
           ["F9", "Paiements détectés facture par facture : client sorti = soldé ; factures payées = tranches payées.", "1.2"],
           ["F10", "Fiche client, bilan, tableau par agent, export Excel, pénalité (due aux factures de consommation impayées).", "1.0 / 1.3"],
           ["F11", "Ouverture rapide et hors connexion (liste des clients gardée sur l'appareil).", "1.4"],
           ["F12", "Saisie au guichet par numéro de contrat : clavier chiffré, fiche ouverte dès que le contrat est complet, nom, dette et téléphone pré-remplis.", "1.5"],
           ["F13", "Date en un appui : +3 jours, +7 jours, fin du mois, autre date. Options (pénalité, échéancier, note) repliées.", "1.5"],
           ["F14", "« À compléter » : noter juste le numéro (et le versé) quand la file est longue, compléter plus tard.", "1.5"],
           ["F15", "Bouton « Payé » sur chaque carte, avec confirmation.", "1.5"],
           ["F16", "Relance en série : file des clients à relancer, message déjà écrit, un appui par client sur WhatsApp, depuis le numéro de l'agent.", "1.5"],
           ["F17", "Résumé du matin à 7 h 30 sur le téléphone (relances du jour, échéances de demain) ; promesses non tenues la veille pour l'administrateur.", "1.5"],
           ["F18", "Import automatique depuis le PC du bureau dès que l'export arrive.", "1.5"],
           ["F19", "Tableau des résultats : récupéré ce mois, promesses tenues, récupéré par semaine (8 semaines), partage du bilan.", "1.5"],
           ["F20", "Modifier un engagement déjà enregistré, même soldé : numéro (puis WhatsApp tout de suite), montants, dates, tranches, pénalité, note. Historique des corrections.", "1.6"],
           ["F21", "Volet Tout / Conso / Fraude : on ne voit et on ne travaille que sur les factures du volet choisi (colonne TYPE_FACT).", "1.6"],
           ["F22", "Montant actualisé : après un paiement partiel vu dans le fichier, la carte et le message donnent ce qui reste à verser, jamais le montant promis au départ.", "1.6"],
           ["F23", "Paiements au-delà de la promesse : engagement tenu, il sort des relances ; message dédié pour les factures antérieures encore dues.", "1.6"],
           ["F24", "Messages : « Bonjour Mme (M.) » suivi du nom du client.", "1.6"],
           ["F25", "Rapport détaillé : encaissements, montants épongés, qui a relancé et ce que ça a rapporté, clients relancés ou seulement enregistrés ; jour, semaine, mois, depuis la référence ; partage et Excel.", "1.6"],
           ["F26", "Base de référence : un fichier activé à la main comme point de départ (jamais automatique), désactivable ; les fichiers suivants lui sont comparés.", "1.6"],
           ["F27", "Aucune erreur technique à l'écran : chaque panne donne une phrase simple en français.", "1.6"],
           ["F28", "Extension « choisir une agence et voir tous ses clients ».", "plus tard"]],
          [12, 133, 25], neuf_col=2),
      H2("2.3 Exigences non fonctionnelles"),
      *L(["<b>Ergonomie</b> : gros boutons, une action principale par écran, clavier chiffré pour le contrat et les montants, bouton Enregistrer toujours visible.",
          "<b>Rapidité au guichet</b> : la saisie ne doit pas retarder l'encaissement. Quatre gestes : contrat, versé, date, Enregistrer.",
          "<b>Hors connexion</b> : l'appli s'ouvre sans réseau ; les saisies se synchronisent au retour du réseau.",
          "<b>Téléphones modestes</b> : pas de framework ; le lecteur Excel (880 Ko) n'est chargé qu'à l'import.",
          "<b>Coût nul</b> : formule gratuite Firebase, tâche planifiée GitHub gratuite, WhatsApp de l'agent.",
          "<b>Neutralité</b> : aucun nom d'entreprise dans l'application ; on parle de « l'agence d'Eseka »."])]

E += [H1("3. Architecture"),
      P("Engagé est une application web installable (PWA). On l'ouvre dans Chrome, puis « Installer l'application » : elle s'installe avec son icône et s'ouvre en plein écran comme une appli Android. Deux petits programmes s'ajoutent en version 1.5 : l'envoi des notifications (sur GitHub) et l'import automatique (sur le PC du bureau). Tous deux réutilisent les mêmes règles métier que l'appli (engine.js), pour calculer exactement pareil."),
      KeepTogether(CODE("""
 Téléphones des agents                         PC du bureau
 ┌──────────────────────────────────┐          ┌─────────────────────────────┐
 │ Interface (EngageApp, ui.js)     │          │ engage-import.js            │
 │ Règles métier (engine.js)        │          │ surveille le dossier export │
 │  EngagementRules ImportService   │          │ + engine.js (mêmes règles)  │
 │  Serie Digest Resultats Stats    │          └──────────────┬──────────────┘
 │ Store → Local / FirebaseStore    │                        │ API REST
 │ sw.js : hors connexion + notifs  │                         │ (compte admin)
 └───────────────┬──────────────────┘                         │
                 │ temps réel                                 │
        Firebase Authentication + Cloud Firestore ◄───────────┘
                 ▲ lecture (compte de service)
                 │
 GitHub Actions, chaque jour 7 h 30 : envoyer.js + engine.js (Digest)
                 │ Firebase Cloud Messaging (Web Push)
                 ▼
        Notification sur les téléphones  →  appui : écran Relances
""")),
      H2("Langages et outils"),
      TAB([["Élément", "Choix", "Pourquoi"],
           ["Structure, présentation", "HTML5, CSS3", "Une seule page, mobile d'abord, sans bibliothèque."],
           ["Logique", "JavaScript ES2022, sans framework", "Léger sur un petit téléphone ; aucune compilation."],
           ["Lecture Excel", "SheetJS 0.18.5 (Apache 2.0)", "Lit le .xlsx dans le navigateur et dans Node."],
           ["Hors connexion, notifications", "Service Worker + manifeste", "Installation, ouverture sans réseau, réception des notifications."],
           ["Base partagée", "Firebase Auth + Cloud Firestore", "Temps réel, hors connexion intégré, gratuit à cette échelle."],
           ["Notifications", "Firebase Cloud Messaging (Web Push)", "Gratuit, sans formule payante."],
           ["Tâche planifiée", "GitHub Actions (Node 20)", "Gratuit, tourne sans ordinateur allumé."],
           ["Import automatique", "Node.js sur le PC du bureau", "Aucune dépendance à installer en plus de Node."],
           ["Hébergement, code", "Firebase Hosting, Git + GitHub", "engage-4a66c.web.app ; historique des versions."]],
          [40, 52, 78])]

E += [H1("4. Paradigmes de programmation"),
      P("Le projet mélange volontairement trois styles, chacun là où il est le plus clair."),
      H2("4.1 Orienté objet (POO) : la couche de données"),
      P("<b>Store</b> est une classe de base : elle définit ce que toute source de données doit savoir faire (connexion, engagements, liste « à compléter », notifications…) et gère les événements. <b>LocalStore</b> et <b>FirebaseStore</b> héritent de Store et redéfinissent ces méthodes. L'interface appelle <i>store.saveDraft(d)</i> ou <i>store.enableNotifications()</i> sans savoir quel mode tourne : c'est le polymorphisme. En mode démo, la notification est simplement déclarée impossible (<i>notifPossible</i> renvoie faux)."),
      CODE("""
class Store {                               // classe de base
  get notifPossible() { return false; }
  async enableNotifications() { throw new Error("Indisponible en mode démo"); }
  on(evt, cb) { ... }  emit(evt) { ... }    // événements
}
class LocalStore extends Store {            // héritage
  async saveDraft(d) { /* localStorage */ this.emit("drafts"); }
}
class FirebaseStore extends Store {
  get notifPossible() { return "PushManager" in window; }
  async enableNotifications(cle) { /* jeton FCM -> tokens/{uid} */ }
  async saveDraft(d) { /* Firestore acompleter/{id} */ }
}
"""),
      P("Côté outils, <b>Firestore</b> (outils/commun) est une petite classe qui parle à la base par l'API REST : <i>lister</i>, <i>lire</i>, <i>ecrire</i>. Le même objet sert à l'envoi des notifications (jeton du compte de service) et à l'import automatique (jeton de l'administrateur) : seule la fonction qui fournit le jeton change."),
      H2("4.2 Fonctionnel : les règles métier"),
      P("Les nouveaux modules sont des fonctions pures : elles prennent des données et renvoient un résultat, sans toucher à l'écran ni au réseau. Elles sont donc testables et réutilisables partout."),
      TAB([["Module", "Entrée → sortie"],
           ["Serie.file(engagements, aujourd'hui)", "→ liste ordonnée des clients à relancer : en retard d'abord, puis le jour même, puis les rappels ; sans numéro ou déjà relancés aujourd'hui exclus."],
           ["Digest.calc / Digest.textes", "→ compteurs du matin (retard, jour, rappels, demain, non tenus hier) puis textes des notifications."],
           ["Resultats.calc(engagements, aujourd'hui)", "→ récupéré ce mois, par semaine sur 8 semaines, taux de promesses tenues et tenues à temps."],
           ["ClientSearch.parContrat(q)", "→ contrat exact et contrats qui commencent par les chiffres tapés."],
           ["ImportService.majEngagements", "→ engagements modifiés après un nouvel export (inchangé, réutilisé par l'import automatique)."]],
          [62, 108]),
      H2("4.3 Événementiel"),
      P("Un seul écouteur de clics lit l'attribut <i>data-act</i> du bouton touché et appelle la méthode <i>act_…</i> correspondante. La base émet des événements (« engagements », « drafts ») qui redessinent l'écran. Le service worker réagit à deux événements : <i>push</i> (afficher la notification) et <i>notificationclick</i> (ouvrir l'écran Relances).")]

E += [H1("5. Modèle de données"), H2("5.1 Client (issu de l'export par facture)"),
      TAB([["Champ", "Colonne Excel", "Rôle"],
           ["s", "SERVICE_NO", "Contrat (clé de recherche au guichet)"],
           ["n", "CUST_NAME", "Nom"],
           ["m", "METER_NUMBER", "Compteur"],
           ["p", "PHONE_NUMBER", "Téléphone normalisé 2376…"],
           ["a, f", "somme de DUE_AMT, nombre de BILL_NO", "Dette totale, nombre de factures"],
           ["i", "BILL_NO, DUE_AMT, DUE_DATE…", "Liste des factures impayées du client"],
           ["g, mo", "AGENCE, MORATORIUM_STATUS", "Agence, moratoire"]],
          [18, 62, 90]),
      P("Les clients sont stockés en quelques gros blocs (snapshot/part_N, moins de 700 Ko chacun) et non un document par client : un import ne coûte que quelques écritures."),
      H2("5.2 Engagement"),
      CODE("""
{ s, n, p, detteInitiale, verseGuichet, detteActuelle,
  factures: [ { n: "F1", a: 10000 }, ... ],     // factures du jour de l'engagement
  tranches: [ { date, montant, statut: "attente"|"paye", payeLe, source } ],
  statut: "en_cours" | "solde" | "non_tenu" | "annule",
  relances: [ { le, par, type: "whatsapp"|"sms"|"appel", msg, serie: true } ],
  penalite, creePar: { uid, nom }, creeLe, majLe, note,
  // 1.6
  volet: "conso" | "fraude" | "mixte",          // factures: [{ n, a, t: "conso"|"fraude" }]
  tranches[i].verse,                            // déjà payé sur une tranche pas encore couverte
  acomptes: [ { le, montant } ],                // paiements partiels vus dans le fichier
  plus: [ { le, montant } ],                    // payé au-delà de la promesse
  modifs: [ { le, par, quoi } ] }               // corrections faites à la main
"""),
      H2("5.3 Collections Firestore"),
      TAB([["Collection", "Contenu", "Qui écrit"],
           ["agents/{uid}", "Code, nom, rôle, actif", "Administrateur"],
           ["snapshot/meta + part_N", "Liste des impayés et infos d'import", "Administrateur, import automatique"],
           ["engagements/{id}", "Engagements", "Agents actifs, import automatique"],
           ["acompleter/{id}  (1.5)", "Numéros notés pendant la file d'attente", "Agents actifs (le leur)"],
           ["tokens/{uid}  (1.5)", "Jeton de notification de chaque téléphone", "Chaque agent, pour lui seul"],
           ["config/app", "Agence, messages, clé publique Web Push", "Administrateur"],
           ["imports/{id}", "Historique des imports", "Administrateur, import automatique"],
           ["reference/meta + part_N  (1.6)", "Base de référence activée à la main, et l'historique des bases", "Administrateur seulement"]],
          [44, 70, 56])]

E += [H1("6. Les améliorations de la version 1.5"),
      H2("6.1 Saisie au guichet en moins de 10 secondes"),
      P("Le vrai frein était le moment de la saisie : l'agent encaisse, puis doit s'arrêter pour tout taper. La nouvelle saisie demande quatre gestes :"),
      *L(["<b>Taper le numéro de contrat</b> sur un clavier chiffré. Dès que le numéro correspond à un seul contrat, la fiche s'ouvre : nom, dette, factures et téléphone viennent de l'export.",
          "<b>Taper le montant versé</b> : le reste est calculé.",
          "<b>Un appui sur la date</b> : +3 jours, +7 jours (choisi par défaut), fin du mois, ou autre date.",
          "<b>Enregistrer</b> (bouton toujours visible en bas)."]),
      P("Le paiement de la promesse n'est plus à saisir : il est détecté dans l'export du lendemain, facture par facture. Quand la file est longue, « Noter juste le numéro » garde le contrat et le versé dans la liste <b>À compléter</b> de l'écran Relances ; un appui sur Compléter rouvre la fiche pré-remplie. Si le client a déjà un engagement, la fiche propose directement « Il vient payer cette somme : marquer payé »."),
      H2("6.2 Relance en série par WhatsApp"),
      P("Un bouton « Relancer en série · N clients » ouvre une file : en retard d'abord, puis le jour même, puis les rappels. Pour chaque client, le message adapté est déjà écrit ; un appui ouvre WhatsApp sur la conversation, l'agent appuie sur Envoyer, revient, et le client suivant s'affiche. La relance est notée sur la carte. Android ne permet pas d'ouvrir WhatsApp sans un appui de l'utilisateur : un appui par client est donc le minimum, et c'est aussi ce qui protège le numéro."),
      P("Choix écarté : les outils non officiels qui envoient automatiquement depuis un numéro WhatsApp. Ils exposent le numéro à un blocage définitif. L'API officielle WhatsApp Business est payante et demande un numéro dédié.", "note"),
      H2("6.3 Notifications du matin"),
      P("Chaque jour à 7 h 30 (heure de Douala), une tâche GitHub Actions lit les engagements, calcule le résumé avec <i>Digest</i> (le même code que l'appli) et envoie par Firebase Cloud Messaging :"),
      *L(["à chaque agent actif inscrit : « 3 relances aujourd'hui — 1 en retard, 1 aujourd'hui (8 000 F), 1 rappel avant échéance. Demain : 1 échéance (12 000 F). »",
          "à l'administrateur, en plus : « 2 promesses non tenues hier — noms… : à traiter en coupure si rien n'est arrivé. »"]),
      P("Un appui ouvre l'écran Relances. Les téléphones dont l'appli a été désinstallée sont retirés tout seuls de la liste. Aucun ordinateur allumé, aucune formule payante. Prérequis : l'appli installée depuis Chrome sur Android, et les notifications acceptées (bandeau « Activer » sur l'écran Relances)."),
      H2("6.4 Import automatique depuis le PC du bureau"),
      P("Un programme Node.js (outils/import-auto) surveille le dossier où arrive l'export <i>UNPAID_FOR_DIVISION…</i>. Quand un nouveau fichier est apparu et que sa taille ne bouge plus (téléchargement terminé), il fait exactement ce que fait le bouton « Mettre à jour la base » : nouvelle liste de clients pour l'agence choisie, paiements détectés, engagements soldés, ligne dans l'historique (« Import automatique »). Il démarre avec Windows. Le PIN administrateur est demandé une seule fois et n'est jamais enregistré ; seule une clé de session Firebase est gardée sur le PC, et elle cesse de marcher si le PIN change."),
      H2("6.5 Tableau des résultats"),
      P("En tête du Bilan, pour la hiérarchie : <b>récupéré ce mois</b> grâce aux engagements (versé au guichet + tranches payées), <b>part des promesses tenues</b>, et un graphique du récupéré par semaine sur 8 semaines (un appui sur une barre donne le montant). Le bouton « Partager ce bilan » envoie un résumé texte par WhatsApp ou le copie."),
      H2("6.6 Règle de calcul du récupéré"),
      CODE("""
récupéré du mois = Σ versé au guichet des engagements créés ce mois
                 + Σ tranches marquées payées ce mois (manuel ou fichier)
promesses tenues = tranches payées / tranches arrivées à échéance
tenues à temps   = tranches payées au plus tard à leur date / tranches échues
""")]

E += [H1("7. Les nouveautés de la version 1.6"),
      H2("7.1 Modifier un engagement déjà enregistré"),
      P("Un engagement noté sans numéro, ou clôturé trop vite, peut être corrigé : bouton « + Ajouter le numéro » sur la carte, « ✏️ Modifier cet engagement » dans la fiche et dans le menu ⋯, « ✏️ Corriger cet engagement » juste après l'enregistrement. Après l'ajout d'un numéro, WhatsApp est proposé tout de suite avec le bon message. On peut changer les montants et les dates, ajouter ou retirer une tranche, cocher ou décocher une tranche payée (un engagement soldé revient alors en cours), la pénalité et la note. Chaque correction est gardée (qui, quand, quoi)."),
      H2("7.2 Volet Tout / Conso / Fraude"),
      P("La colonne TYPE_FACT de l'export classe chaque facture : FRAUD en fraude, tout le reste (CONSO, vide ou inconnu) en consommation. Le choix du volet, gardé sur le téléphone, filtre tout : dette du client, saisie, relances, relance en série, clients, bilan, rapport et export. Un engagement pris en volet Fraude ne porte que sur les factures de fraude, et sa mise à jour ne regarde que ces factures. Les anciens engagements prennent le volet de leurs factures, sinon la consommation."),
      H2("7.3 Montants actualisés et engagements dépassés"),
      CODE("""
payé d'après le fichier = dette au départ − versé au guichet − dette du jour − pénalité payée
réparti sur les tranches dans l'ordre :
  tranche couverte          → payée
  tranche couverte en partie → verse = partie payée ; reste à verser = montant − verse
  surplus après la dernière  → noté dans « plus » ; engagement tenu (soldé)
"""),
      P("La carte, la relance en série et tous les messages donnent le reste à verser. Quand le client a payé plus que ce qu'il avait promis, l'engagement sort des relances ; si des factures plus anciennes restent dues, la fiche du client propose le message « Engagement tenu, reste à payer », qui remercie le client et lui demande clairement de solder le reste pour éviter la coupure. La pénalité n'est plus comptée comme paiement d'une tranche."),
      H2("7.4 Rapport détaillé et base de référence"),
      P("Le Bilan a deux vues : Résumé et Rapport détaillé. Le rapport, pour la période choisie (aujourd'hui, 7 jours, ce mois, depuis la référence, depuis le début), donne les encaissements (guichet, tranches, pénalités, au-delà de la promesse), les montants épongés (engagements soldés), les relances par agent avec ce qu'elles ont rapporté (paiement attribué au dernier agent qui a relancé avant), et la comparaison des clients relancés avec ceux seulement enregistrés. Il se partage en texte ou s'exporte en Excel (une feuille par partie)."),
      P("La base de référence est activée à la main par l'administrateur dans Admin > 2, sur le fichier du moment. Elle n'est jamais choisie automatiquement. Chaque import suivant affiche ce qui a été récupéré depuis ce point de départ. Désactiver puis activer une nouvelle base garde l'ancienne dans l'historique."),
      H2("7.5 Jamais de code devant l'utilisateur"),
      P("Toutes les erreurs passent par U.messageErreur, qui traduit les codes de la base (accès refusé, réseau coupé, quota…) en phrases simples et remplace tout texte technique par « Une erreur s'est produite. Réessayez dans un instant. ». Les erreurs imprévues de toute la page sont rattrapées de la même façon.")]

E += [H1("8. Sécurité"),
      *L(["Connexion par code agent + PIN, vérifiée par Firebase Authentication (limite automatique des tentatives).",
          "Les règles Firestore refusent tout accès à quelqu'un qui n'est pas un agent actif. <b>Vérifié</b> : une lecture anonyme des engagements est refusée (erreur 403).",
          "Version 1.5 : la liste « À compléter » n'accepte que les agents actifs, et chacun signe ses entrées ; un téléphone n'écrit que son propre jeton de notification.",
          "La clé du compte de service (envoi des notifications) vit uniquement dans les secrets GitHub, jamais dans le code. La clé Web Push collée dans Admin est publique par nature.",
          "Le PIN administrateur n'est jamais enregistré sur le PC du bureau.",
          "Aucune donnée client sur GitHub : .gitignore exclut .xlsx, .xls et .csv ; les essais utilisent des données fictives.",
          "Le texte venant du fichier Excel est échappé avant affichage (pas d'injection de code).",
          "Aucun envoi WhatsApp automatique : chaque message part du téléphone de l'agent, après son appui.",
          "Version 1.6 : la base de référence se lit par tout agent actif, mais seul l'administrateur peut l'activer ou la désactiver (règle Firestore)."])]

E += [H1("9. Tests réalisés"),
      P("Les essais sont dans le dossier <i>tests</i> et utilisent uniquement des données fictives."),
      TAB([["Scénario", "Résultat"],
           ["Saisie par contrat : contrat ambigu → liste ; contrat complet → fiche pré-remplie (nom, dette, téléphone)", "OK"],
           ["Versé 5 000 F sur 25 000 F → reste 20 000 F ; « +3 jours » en un appui ; engagement enregistré", "OK"],
           ["Client déjà engagé → bouton « il vient payer » proposé", "OK"],
           ["Noter juste le numéro → liste À compléter → fiche pré-remplie → enregistrée et retirée", "OK"],
           ["Relance en série : retard d'abord, client sans numéro exclu, un WhatsApp par client vers le bon numéro, relance notée, bouton masqué ensuite", "OK"],
           ["Bouton Payé → engagement soldé", "OK"],
           ["Bilan : 8 semaines, récupéré du mois exact (16 000 F dans l'essai), partage", "OK"],
           ["Clé Web Push enregistrée sans effacer les messages WhatsApp", "OK"],
           ["Résumé du matin à blanc (données fictives) : textes agent et administrateur, agent désactivé exclu", "OK"],
           ["Import automatique avec deux exports fictifs : agence filtrée, factures regroupées, facture payée → tranche payée, client sorti → soldé, historique", "OK"],
           ["Codage des données Firestore (aller-retour) et signature du jeton du compte de service", "OK"]],
          [145, 25]),
      H2("Agent de test"),
      P("Le fichier <i>tests/parcours.test.js</i> joue l'administrateur puis un agent sur un écran de téléphone simulé, en mode démo avec 60 clients fictifs : saisies au guichet, À compléter, Payé, relance en série, Bilan, Admin, import de deux exports, changements rapides d'onglet pendant les chargements. Il clique sur chaque bouton de chaque écran et de chaque fenêtre, jusqu'à trois niveaux. Il échoue sur toute erreur JavaScript, tout message d'erreur technique et tout texte cassé à l'écran. GitHub le relance à chaque envoi (Actions > Essais)."),
      TAB([["Contrôle", "Résultat"],
           ["1 308 clics sur 4 écrans (Relances, Clients, Bilan, Admin) et leurs fenêtres, dans les volets Tout, Fraude et Conso", "0 erreur"],
           ["Ancienne version 1.5.0 : l'erreur « Chargement admin » (quitter Admin pendant le chargement) est bien détectée", "Détectée"],
           ["Version 1.5.1 : chargement de l'Admin protégé si l'écran a changé entre-temps", "Corrigé"],
           ["Version 1.5.2 : une erreur dans un bouton affiche un message au lieu de passer inaperçue", "Ajouté"],
           ["Version 1.6 : base de référence activée à la main puis remplacée ; « Mme (M.) » dans tous les messages ; volets Conso et Fraude ; ajout d'un numéro puis WhatsApp ; modification d'un engagement soldé ; montant actualisé ; engagement dépassé hors relances ; rapport sur toutes les périodes", "OK"],
           ["Version 1.6 : pannes simulées (accès refusé, réseau coupé, erreur de programme) : toujours une phrase simple, jamais de code", "OK"],
           ["Version 1.6 : tests/regles.test.js, 15 contrôles des règles de calcul", "OK"],
           ["Mise en ligne : les fichiers .bat et les outils sont exclus de l'hébergement (refus de la formule gratuite)", "Corrigé"]],
          [145, 25]),
      P("Non testable avant la mise en ligne : la réception réelle d'une notification sur un téléphone (il faut la clé Web Push et le secret GitHub) et l'import sur le PC du bureau (accès réseau du bureau). Ces deux points se vérifient en quelques minutes une fois la configuration faite.", "note")]

E += [H1("10. Mise en service"),
      TAB([["Étape", "Qui", "Comment"],
           ["1. Publier l'appli et les règles", "Martial", "git pull, puis npx firebase-tools deploy --only hosting,firestore:rules depuis l'ordinateur."],
           ["2. Clé Web Push", "Martial", "Console Firebase > Paramètres > Cloud Messaging > Certificats Web Push > Générer. Coller dans Admin > Notifications."],
           ["3. Secret GitHub", "Martial", "Console Firebase > Comptes de service > Générer une clé privée. Coller son contenu dans GitHub > Settings > Secrets > Actions, nom FIREBASE_SERVICE_ACCOUNT. Supprimer le fichier."],
           ["4. Essai des notifications", "Martial", "GitHub > Actions > Notifications du matin > Run workflow."],
           ["5. Téléphones", "Chaque agent", "Bandeau « Activer » sur l'écran Relances."],
           ["6. Import automatique", "Martial", "Sur le PC du bureau : installer Node.js, décompresser le dossier, lancer installer.bat."]],
          [42, 24, 104])]

E += [H1("11. Évolutions possibles"),
      *L(["Extension « agence » : choisir une agence et consulter tous ses clients à partir de l'export complet de la clientèle.",
          "Lien avec le suivi des versements sans reçu : exclure ces clients des relances.",
          "Résultats par agent et par zone dans le tableau de la hiérarchie.",
          "Version APK (Flutter) si le besoin d'une appli « native » se confirme."])]

doc.build(E)
print("Écrit :", SORTIE)
