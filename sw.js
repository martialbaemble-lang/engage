/* Engagé — fonctionnement hors connexion et ouverture rapide
   - fichiers de l'appli : servis depuis l'appareil (cache de la version en cours)
   - bibliothèques Firebase (adresses versionnées, qui ne changent jamais) : téléchargées une seule fois
   Chaque nouvelle version de l'appli change le nom du cache : elle est installée
   en arrière-plan et utilisée à l'ouverture suivante. */
const CACHE = "engage-v1.5.2";
const FILES = ["./", "index.html", "css/style.css", "js/config.js", "js/util.js", "js/store.js", "js/engine.js", "js/ui.js", "js/app.js",
  "manifest.webmanifest", "icons/icon-192.png", "icons/icon-512.png", "vendor/xlsx.full.min.js"];
const LIBS = "engage-libs-1";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== LIBS).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (/gstatic\.com\/firebasejs\//.test(url.href)) {
    e.respondWith(caches.open(LIBS).then((c) => c.match(e.request).then((hit) => hit || fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; }))));
    return;
  }
  if (url.origin !== location.origin || url.pathname.endsWith("/sw.js")) return; // Firestore gère son propre hors connexion
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request)));
});

/* Notifications du matin (envoyées par Firebase Cloud Messaging depuis la tâche GitHub).
   Le message arrive sous forme de données : on construit la notification ici. */
self.addEventListener("push", (e) => {
  let j = {};
  try { j = e.data ? e.data.json() : {}; } catch { j = { data: { body: e.data && e.data.text() } }; }
  const d = { ...(j.notification || {}), ...(j.data || {}) };
  e.waitUntil(self.registration.showNotification(d.title || "Engagé", {
    body: d.body || "", icon: "icons/icon-192.png", badge: "icons/icon-192.png",
    tag: d.tag || "engage-matin", renotify: true, data: { url: d.url || "./?tab=relances" }
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => {
    const c = cs.find((x) => x.url.startsWith(self.registration.scope));
    if (c) { c.navigate(url).catch(() => {}); return c.focus(); }
    return self.clients.openWindow(url);
  }));
});
