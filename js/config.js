/* =========================================================
   Engagé — configuration
   ---------------------------------------------------------
   Laisser FIREBASE_CONFIG à null = MODE DÉMO (données gardées
   uniquement dans ce navigateur, pratique pour tester).

   Pour le mode partagé entre agents : coller ici la
   configuration donnée par la console Firebase
   (Paramètres du projet > Vos applications > Config).
   ========================================================= */
window.ENGAGE_CONFIG = {
  FIREBASE_CONFIG: null,
  /* exemple :
  FIREBASE_CONFIG: {
    apiKey: "AIza...",
    authDomain: "engage-eseka.firebaseapp.com",
    projectId: "engage-eseka",
    storageBucket: "engage-eseka.appspot.com",
    messagingSenderId: "000000000000",
    appId: "1:000000000000:web:xxxxxxxx"
  },
  */

  // Code de l'administrateur (Martial). Doit rester "00" : les règles
  // de sécurité Firebase le reconnaissent par ce code.
  ADMIN_CODE: "00",

  // Domaine technique des comptes (aucun e-mail n'est jamais envoyé).
  AUTH_SUFFIX: "@engage-eseka.example.com",

  // Version affichée et utilisée pour le cache hors connexion.
  VERSION: "1.0.0"
};
