const CACHE_NAME = "clean-studio-v34";
const SHELL_ASSETS = [
  "/",
  "/index.html",
  "/styles.css",
  "/bug-report.css",
  "/bug-report.js",
  "/parent-allowlist.css",
  "/parent-allowlist.js",
  "/studio-sync.js",
  "/custom-skin.js",
  "/app.js",
  "/portal.js",
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/badge-96.png",
  "/icons/logo-suite.png",
  "/icons/logo-ai.png",
  "/icons/logo-music.png",
  "/icons/logo-browser.png",
  "/icons/logo-code.png",
  "/icons/logo-tv.png",
];
const ALLOWED_ICONS = new Set([
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/badge-96.png",
  "/icons/logo-suite.png",
  "/icons/logo-ai.png",
  "/icons/logo-music.png",
  "/icons/logo-browser.png",
  "/icons/logo-code.png",
  "/icons/logo-tv.png",
]);
const BLOCKED_DESTINATIONS = new Set(["image", "video", "audio", "object", "embed", "frame", "iframe"]);

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_ASSETS)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  const isAllowedIcon = request.destination === "image" && ALLOWED_ICONS.has(url.pathname);
  if (BLOCKED_DESTINATIONS.has(request.destination) && !isAllowedIcon) {
    event.respondWith(
      new Response("Media blocked by Clean Studio.", {
        status: 403,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      })
    );
    return;
  }

  if (request.method === "GET") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
  }
});

// Native Web Push Notifications for Parent Alerts
self.addEventListener("push", (event) => {
  let payload = {
    title: "Clean Studio Parent Alert",
    body: "New child activity to review in your Parent Portal.",
    tag: "clean-studio-alert",
    url: "/?portal=alerts",
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    if (event.data) payload.body = event.data.text();
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/logo-suite.png",
      badge: "/icons/badge-96.png",
      tag: payload.tag || "clean-studio-alert",
      data: { url: payload.url || "/?portal=alerts" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || "/?portal=alerts";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.startsWith(self.location.origin)) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      return self.clients.openWindow(targetUrl);
    })
  );
});
