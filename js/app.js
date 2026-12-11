/* Engagé — point d'entrée */
(async function main() {
  // Hors connexion : mise en cache de l'application (seulement en https ou localhost)
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("sw.js").catch(() => {});
    // Une nouvelle version vient de s'installer : elle sera utilisée à la prochaine ouverture
    let premiere = !navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (premiere) { premiere = false; return; }
      window.engage?.toast("Nouvelle version d'Engagé installée : elle s'affichera à la prochaine ouverture.");
    });
  }
  const app = new EngageApp(createStore());
  window.engage = app; // utile pour le dépannage depuis la console
  await app.start();
})();
