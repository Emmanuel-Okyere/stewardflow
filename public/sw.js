/*
 * Shows a friendly page when there is no connection. Nothing else is kept:
 * church records are always loaded fresh and never stored on the device.
 */
const CACHE = "stewardflow-offline-1";
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(["/offline.html", "/icon.svg"])).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("stewardflow-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});
self.addEventListener("fetch", (e) => {
  if (e.request.mode === "navigate" && e.request.method === "GET") {
    e.respondWith(fetch(e.request).catch(() => caches.match("/offline.html")));
  }
});
