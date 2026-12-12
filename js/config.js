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
  // Projet Firebase « engage » (créé le 11/12/2026). Ces valeurs ne sont pas
  // secrètes : la protection vient des règles firestore.rules.
  FIREBASE_CONFIG: {
    apiKey: "AIzaSyAD8vooMutoWM3ey5ZlwdXSJXtR68ERzmo",
    authDomain: "engage-4a66c.firebaseapp.com",
    projectId: "engage-4a66c",
    storageBucket: "engage-4a66c.firebasestorage.app",
    messagingSenderId: "1053090060987",
    appId: "1:1053090060987:web:21ea6d1e18fc27c8df279e"
  },

  // Code de l'administrateur (Martial). Doit rester "00" : les règles
  // de sécurité Firebase le reconnaissent par ce code.
  ADMIN_CODE: "00",

  // Domaine technique des comptes (aucun e-mail n'est jamais envoyé).
  AUTH_SUFFIX: "@engage-eseka.example.com",

  // Clé publique Web Push (notifications). Peut aussi être collée dans Admin > Notifications.
  VAPID_KEY: "",

  // Version affichée et utilisée pour le cache hors connexion.
  VERSION: "1.5.1"
};
