/* Dilan TV — reseller portal service worker
 * Keeps the sidebar shell available offline. API calls are NEVER cached: the
 * portal stores the last profile itself and shows an offline state.          */
const CACHE = "dilantv-reseller-v1";
const SHELL = [
  "reseller.html", "reseller.webmanifest",
  "assets/css/landing.css", "assets/css/reseller.css",
  "assets/js/config.js", "assets/js/i18n.js", "assets/js/reseller-portal.js",
  "app-icon.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;      // never touch cross-origin
  if (url.pathname.indexOf("/api/") !== -1) return; // API: always live, never cached
  e.respondWith(
    fetch(req).then((resp) => {
      const copy = resp.clone();
      caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      return resp;
    }).catch(() => caches.match(req).then((r) => r || caches.match("reseller.html")))
  );
});
