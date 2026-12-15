// AirAlert service worker: makes the site installable and keeps the last
// forecast readable offline. Network first, cache as a fallback.
const CACHE = "airpulse-v3";
const SHELL = ["/", "/m", "/offline", "/static/site.css", "/static/icon.svg"];
const CACHE_API = ["/api/forecast", "/api/live", "/api/locations", "/api/ml/forecast", "/api/ml/metrics"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.startsWith("/admin") || url.pathname.startsWith("/me/") || url.pathname.startsWith("/api/") && !CACHE_API.includes(url.pathname)) return;

  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || (req.mode === "navigate" ? caches.match("/offline") : Response.error())))
  );
});
