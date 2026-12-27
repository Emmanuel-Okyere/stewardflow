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

// Notifications: show the message, and open its page when tapped
self.addEventListener("push", (e) => {
  let m = {};
  try { m = e.data.json(); } catch { /* shown with the app's name */ }
  e.waitUntil(self.registration.showNotification(m.title || "StewardFlow", {
    body: m.body || "",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    tag: m.tag || undefined,
    renotify: !!m.tag,
    data: { url: m.url || "/dashboard" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  let to = new URL(e.notification.data?.url || "/dashboard", self.location.origin);
  if (to.origin !== self.location.origin) to = new URL("/dashboard", self.location.origin);
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: "window" });
    // reuse a window already on that page; otherwise open a new one, so nothing half-typed is lost
    const same = open.find((c) => new URL(c.url).pathname === to.pathname);
    return same ? same.focus() : self.clients.openWindow(to.href);
  })());
});
