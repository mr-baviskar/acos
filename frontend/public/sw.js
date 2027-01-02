/*
 * Aravanta CloudOS service worker.
 *
 * Purpose: make the console installable and openable on mobile (home-screen
 * app) and resilient to flaky mobile networks, WITHOUT ever serving stale
 * infrastructure data.
 *
 * API traffic is never cached — resource state must always come live from the
 * backend so the console never displays cached (potentially fabricated-looking)
 * status. Only the static app shell is cached.
 */
const CACHE = "aravanta-shell-v1";
const SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icon-192.png",
  "/icon-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Never cache API or cross-origin traffic (auth, live state, providers).
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api")) return;

  // App navigation: network first, fall back to the cached shell offline.
  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match("/index.html")));
    return;
  }

  // Static assets: cache first, then network (and cache the fresh copy).
  event.respondWith(
    caches.match(req).then(
      (cached) =>
        cached ||
        fetch(req)
          .then((res) => {
            if (res && res.ok && res.type === "basic") {
              const copy = res.clone();
              caches.open(CACHE).then((cache) => cache.put(req, copy));
            }
            return res;
          })
          .catch(() => cached),
    ),
  );
});
