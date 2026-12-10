/* Engagé — point d'entrée */
(async function main() {
  // Hors connexion : mise en cache de l'application (seulement en https ou localhost)
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  const app = new EngageApp(createStore());
  window.engage = app; // utile pour le dépannage depuis la console
  await app.start();
})();
