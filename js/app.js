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
  // Filet de sécurité : une erreur imprévue ne montre jamais de code à l'agent, seulement une phrase simple.
  let derniere = 0;
  const signaler = (e) => {
    console.error(e);
    if (Date.now() - derniere < 4000) return; // pas de cascade de messages
    derniere = Date.now();
    window.engage?.toast(U.messageErreur(e, "Un petit souci est survenu. Si l'écran semble bloqué, rouvrez l'appli."), "err");
  };
  window.addEventListener("unhandledrejection", (ev) => { ev.preventDefault(); signaler(ev.reason); });
  window.addEventListener("error", (ev) => { if (ev.error) signaler(ev.error); });
  window.engage = app; // utile pour le dépannage depuis la console
  await app.start();
})();
