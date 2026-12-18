const CACHE = "dilantv-ios-v17";
const SHELL = ["ios.html", "islamic.js", "sports.html", "watch.html", "manifest.webmanifest", "logo.png", "app-icon.png"];
const BYPASS = ["/v/", "/live/", "/movie/", "/series/", "/hlsproxy", "/player_api.php", "/panel_api.php",
  "/get.php", "/playlist.m3u", "/search.json", "/api/", "/panel.json", "/version.json", "/activate/", "/sports/"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  // Flux, API et médias : jamais de cache (sinon le lecteur reste en buffering).
  if (BYPASS.some((p) => url.pathname.startsWith(p))) return;
  if (req.destination === "video" || req.destination === "audio" || req.headers.has("range")) return;
  e.respondWith(
    fetch(req).then((resp) => {
      if (resp && resp.ok && resp.type === "basic") {
        const copy = resp.clone();
        caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
      }
      return resp;
    }).catch(() => caches.match(req).then((r) => r || caches.match("ios") || caches.match("ios.html")))
  );
});
