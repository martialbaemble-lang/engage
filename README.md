# Engagé

**Engagé** est une petite application Android (application web installable) pour le **recouvrement** à l'agence d'Eseka.

Quand un client en impayé passe au guichet sans pouvoir tout régler, on note **son engagement** en moins de 10 secondes : on tape son numéro de contrat, le montant versé, un appui sur la date, Enregistrer. Chaque engagement est ensuite **visible par tous les agents**. Le jour venu, ils savent quels clients relancer en priorité.

## Ce que fait l'application

| Écran | Rôle |
|---|---|
| **Relances** | Ce qu'il faut faire aujourd'hui : *en retard* (priorité, coupure), *échéance aujourd'hui*, *rappel J-2*, puis le reste de la semaine. **Relancer en série** : un appui par client, message WhatsApp déjà écrit. Bouton **Payé**. Liste **À compléter**. |
| **+ Engagement** | Clavier chiffré : on tape le **numéro de contrat**, la fiche s'ouvre avec nom, dette et téléphone. Montant versé, date en un appui (**+3 jours, +7 jours, fin du mois**), reste calculé. File d'attente longue : **noter juste le numéro** et compléter plus tard. Options (pénalité, échéancier, note) repliées. |
| **Clients** | Fiche client : dette du fichier, téléphone, historique des engagements, nombre d'engagements tenus. |
| **Bilan** | En tête, pour la hiérarchie : **récupéré ce mois** grâce aux engagements, **part des promesses tenues**, récupéré par semaine sur 8 semaines, bouton **Partager**. Puis le détail : en cours, retards, tableau par agent, export Excel. |
| **Admin** | Import du fichier Excel des impayés du jour, comptes des agents (code + PIN), textes des messages WhatsApp, **notifications du matin**. |

**Notifications du matin** (7 h 30) : chaque agent reçoit sur son téléphone les relances du jour et les échéances de demain ; un appui ouvre la liste. L'administrateur reçoit en plus les promesses non tenues la veille (clients à traiter en coupure).

**Import automatique** : un petit programme sur le PC du bureau envoie chaque nouvel export à Engagé dès qu'il arrive (voir plus bas).

**Mise à jour automatique** : à chaque import du fichier *actual unpaid csc Eseka*,
- un client **absent du fichier** a tout payé : son engagement passe en **soldé** ;
- une **dette en baisse** marque les tranches couvertes comme **payées** ;
- on ne relance donc pas un client qui a déjà payé.

## Modèle du fichier Excel (ne pas changer les en-têtes)

Source unique : l export par facture **UNPAID_FOR_DIVISION_DPC_ESEKA** (dossier depot). Colonnes obligatoires : `SERVICE_NO`, `CUST_NAME`, `BILL_NO`, `DUE_AMT`. L agence est choisie à l import.  
Colonnes utilisées si présentes : `METER_NUMBER`, `PHONE_NUMBER`, `nb factures impayees`, `date echeance la plus recente`, `zone`, `AGENCE`, `MORATORIUM_STATUS`.  
Si le classeur contient plusieurs feuilles au bon modèle, l'application demande laquelle utiliser.

## Deux modes

1. **Mode démo** (par défaut, `FIREBASE_CONFIG: null` dans `js/config.js`) : tout reste dans le navigateur de l'appareil. Pratique pour essayer.
2. **Mode partagé** (Firebase) : une seule base en ligne, en temps réel, pour tous les agents. Elle marche aussi hors connexion et se synchronise au retour du réseau.

## Activer le mode partagé (une seule fois, gratuit)

1. Aller sur <https://console.firebase.google.com> avec le compte Google, puis **Ajouter un projet** (nom : `engage-eseka`). Google Analytics n'est pas utile.
2. **Build > Authentication > Commencer** : activer **E-mail/Mot de passe**.
3. **Build > Firestore Database > Créer une base de données** : emplacement `eur3` (Europe), mode **production**.
4. Onglet **Règles** de Firestore : coller le contenu de `firestore.rules`, puis **Publier**.
5. **Paramètres du projet > Vos applications > Web (</>)** : enregistrer l'application, copier l'objet `firebaseConfig` et le coller dans `js/config.js` à la place de `null`.
6. **Authentication > Paramètres > Domaines autorisés** : ajouter `martialbaemble-lang.github.io`.
7. Ouvrir l'application, puis se connecter avec le code **00** et un PIN : l'écran *Première utilisation* crée le compte administrateur.
8. **Admin** : importer le fichier des impayés, puis créer les agents (code 01, 02… avec un PIN de départ).

> La formule gratuite Spark suffit largement : un import d'environ 1 800 clients ne fait que quelques écritures, car le fichier est stocké en un seul bloc.

## Installer sur un téléphone Android

Ouvrir **https://engage-4a66c.web.app** dans **Chrome**, puis menu **⋮ > Ajouter à l'écran d'accueil** (ou **Installer l'application**). L'icône *Engagé* apparaît comme une vraie appli.

## Notifications du matin (une seule fois, gratuit)

L'envoi est fait chaque matin par GitHub (gratuit), sans ordinateur allumé et sans formule payante Firebase.

1. Console Firebase > **Paramètres du projet > Cloud Messaging > Configuration Web > Certificats Web Push > Générer une paire de clés**. Copier la clé affichée (elle est publique).
2. Dans Engagé : **Admin > 4. Notifications du matin**, coller la clé, **Enregistrer**.
3. Console Firebase > **Paramètres du projet > Comptes de service > Générer une nouvelle clé privée**. Un fichier `.json` est téléchargé. **Ne l'envoyer à personne.**
4. GitHub, dépôt `engage` > **Settings > Secrets and variables > Actions > New repository secret** : nom `FIREBASE_SERVICE_ACCOUNT`, valeur = tout le contenu du fichier `.json`. Enregistrer, puis supprimer le fichier du PC.
5. GitHub > onglet **Actions > Notifications du matin > Run workflow** pour un essai immédiat.
6. Sur chaque téléphone (application installée depuis Chrome) : bandeau **Activer les notifications** sur l'écran Relances.

> GitHub peut lancer l'envoi avec quelques minutes de retard. Sur un dépôt public sans aucune modification pendant 60 jours, GitHub met la tâche en pause : il suffit de la réactiver dans l'onglet Actions.

Essai sans rien envoyer : `ENGAGE_DATE=2026-12-15 node outils/notifications/envoyer.js --essai --donnees outils/notifications/exemple.json`

## Import automatique (PC du bureau)

Dossier `outils/import-auto` (voir `LISEZMOI.txt`). Il faut Node.js sur le PC. Double-cliquer sur `installer.bat`, indiquer le dossier où arrive l'export, l'agence et le PIN administrateur (le PIN n'est pas gardé). Ensuite, à chaque nouvel export `UNPAID_FOR_DIVISION…`, la base est mise à jour toute seule, exactement comme le bouton *Mettre à jour la base*. Journal : `%APPDATA%\Engage\import.log`.

## Sécurité

- Accès seulement avec un **code agent + PIN**. Les comptes sont créés par l'administrateur, et un agent désactivé n'a plus accès.
- Les règles Firestore refusent tout accès à quelqu'un qui n'est pas un agent actif. Seul l'administrateur peut importer le fichier ou gérer les agents.
- **Aucune donnée client dans ce dépôt GitHub** : les données vivent dans Firebase (mode partagé) ou dans le navigateur (mode démo).
- Les messages WhatsApp partent du téléphone de l'agent, avec son numéro : la relance en série ouvre WhatsApp client par client, et l'agent appuie sur Envoyer. Aucun outil non officiel d'envoi automatique (risque de blocage du numéro).
- Les jetons de notification et la liste « À compléter » sont protégés par les mêmes règles. La clé du compte de service reste dans les secrets GitHub, jamais dans le code.

## Essais

Données fictives uniquement. Depuis le dossier du projet :

```
npm install --no-save jsdom@24
node tests/interface.test.js     # écrans principaux (29 contrôles)
node tests/import.test.js        # import du fichier Excel
node tests/parcours.test.js      # agent de test : environ 3 minutes
```

L'**agent de test** joue l'administrateur puis un agent, sur un écran de téléphone, en mode démo : création du compte, import de deux exports fictifs (60 clients), saisies au guichet par contrat, « Noter juste le numéro », À compléter, Payé, relance en série, Bilan, Admin (agents, messages, clé Web Push, historique), passage rapide d'un onglet à l'autre pendant les chargements. Il clique sur chaque bouton de chaque écran et de chaque fenêtre (jusqu'à trois fenêtres l'une dans l'autre) et échoue sur toute erreur JavaScript, tout message d'erreur technique ou tout texte cassé à l'écran (« undefined », « NaN »…). GitHub le relance à chaque envoi (onglet **Actions > Essais**).

## Structure du code

```
index.html            page unique
css/style.css         styles (mobile d'abord)
js/config.js          configuration (Firebase, code admin)
js/util.js            dates, montants, texte, téléphone
js/store.js           données : Store (classe de base) -> LocalStore / FirebaseStore
js/engine.js          règles métier : priorités, import Excel, messages, statistiques
js/ui.js              interface (classe EngageApp)
js/app.js             démarrage
sw.js                 fonctionnement hors connexion
vendor/xlsx...        lecture des fichiers Excel (SheetJS, licence Apache 2.0)
firestore.rules       règles de sécurité Firebase
outils/commun/        accès Firestore sans dépendance, chargement des règles de l'appli dans Node
outils/notifications/ résumé du matin (lancé par .github/workflows/notifications.yml)
outils/import-auto/   import automatique depuis le PC du bureau
tests/                essais (voir « Essais » ; lancés par .github/workflows/tests.yml à chaque envoi)
docs/                 dossier technique
```

Version 1.5.2, décembre 2026. Projet de Martial (agence d'Eseka).
