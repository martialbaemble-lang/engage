/* Engagé — fonctionnement hors connexion (cache de l'application) */
const CACHE = "engage-v1.0.0";
const FILES = ["./", "index.html", "css/style.css", "js/config.js", "js/util.js", "js/store.js", "js/engine.js", "js/ui.js", "js/app.js",
  "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "vendor/xlsx.full.min.js"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// Réseau d'abord pour nos fichiers (mises à jour rapides), cache si pas de réseau.
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET") return;
  const own = url.origin === location.origin;
  const lib = /gstatic\.com\/firebasejs/.test(url.href);
  if (!own && !lib) return; // Firestore gère lui-même son hors connexion
  e.respondWith(
    fetch(e.request).then((r) => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
