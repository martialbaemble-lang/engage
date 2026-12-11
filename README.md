# Engagé

**Engagé** est une petite application Android (application web installable) pour le **recouvrement** à l'agence d'Eseka.

Quand un client en impayé passe au guichet sans pouvoir tout régler, on note **son engagement** en quelques secondes : on tape le début de son nom, on choisit la date (ou un échéancier) et le montant promis. Chaque engagement est ensuite **visible par tous les agents**. Le jour venu, ils savent quels clients relancer en priorité.

## Ce que fait l'application

| Écran | Rôle |
|---|---|
| **Relances** | Ce qu'il faut faire aujourd'hui : *en retard* (priorité, coupure), *échéance aujourd'hui*, *rappel J-2*, puis le reste de la semaine. WhatsApp ou appel en un appui. |
| **+ Engagement** | Recherche du client par nom, contrat ou compteur. Montant versé au guichet, échéancier en 1 à 4 fois, raccourcis de date. Envoi de la confirmation WhatsApp avec l'avertissement de coupure. |
| **Clients** | Fiche client : dette du fichier, téléphone, historique des engagements, nombre d'engagements tenus. |
| **Bilan** | Engagements en cours, taux de respect, montant récupéré, retards, tableau par agent, export Excel. |
| **Admin** | Import du fichier Excel des impayés du jour, comptes des agents (code + PIN), textes des messages WhatsApp. |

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

## Sécurité

- Accès seulement avec un **code agent + PIN**. Les comptes sont créés par l'administrateur, et un agent désactivé n'a plus accès.
- Les règles Firestore refusent tout accès à quelqu'un qui n'est pas un agent actif. Seul l'administrateur peut importer le fichier ou gérer les agents.
- **Aucune donnée client dans ce dépôt GitHub** : les données vivent dans Firebase (mode partagé) ou dans le navigateur (mode démo).
- Les messages WhatsApp partent du téléphone de l'agent : rien n'est envoyé automatiquement.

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
docs/                 dossier technique
```

Version 1.0.0, décembre 2026. Projet de Martial (agence d'Eseka).
