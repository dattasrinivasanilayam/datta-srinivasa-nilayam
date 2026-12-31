
/* Service worker: network-first for pages, images and assets.
   Cache-first for fonts, with offline fallback. */

const CACHE_VERSION = "dsn-v23";
const SHELL = "dsn-shell-" + CACHE_VERSION;
const RUNTIME = "dsn-runtime-" + CACHE_VERSION;

const PRECACHE = [
  "/",
  "/index.html",
  "/offline.html",
  "/assets/site.css",
  "/assets/app.js",
  "/assets/data.js",
  "/manifest.webmanifest",
  "/images/logo.webp",
  "/images/icon-192.png",
  "/images/icon-512.png",
  "/images/building.webp",
  "/images/building-sm.webp"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL).then((cache) => cache.addAll(PRECACHE))
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();

    await Promise.all(
      keys
        .filter((key) => key !== SHELL && key !== RUNTIME)
        .map((key) => caches.delete(key))
    );

    await self.clients.claim();
  })());
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("fetch", (event) => {
  const req = event.request;

  if (req.method !== "GET") return;

  const url = new URL(req.url);

  // External fonts: cache-first.
  if (url.origin !== self.location.origin) {
    if (
      url.hostname === "fonts.gstatic.com" ||
      url.hostname === "fonts.googleapis.com"
    ) {
      event.respondWith(cacheFirst(req, RUNTIME));
    }
    return;
  }

  // Website pages: network-first.
  if (req.mode === "navigate") {
    event.respondWith(networkFirst(req, SHELL));
    return;
  }

  // Images and assets: network-first.
  if (
    url.pathname.startsWith("/images/") ||
    url.pathname.startsWith("/assets/")
  ) {
    event.respondWith(networkFirst(req, RUNTIME));
  }
});

async function cacheFirst(req, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(req);

  if (cached) return cached;

  try {
    const response = await fetch(req);

    if (response.ok) {
      await cache.put(req, response.clone());
    }

    return response;
  } catch (error) {
    return new Response("", {
      status: 504,
      statusText: "Offline"
    });
  }
}

async function networkFirst(req, cacheName) {
  const cache = await caches.open(cacheName);

  try {
    const response = await fetch(req);

    if (response.ok) {
      await cache.put(req, response.clone());
    }

    return response;
  } catch (error) {
    const cached = await cache.match(req);

    if (cached) return cached;

    if (req.mode === "navigate") {
      return (
        await cache.match("/offline.html") ||
        new Response("Offline", { status: 503 })
      );
    }

    return new Response("", {
      status: 504,
      statusText: "Offline"
    });
  }
}
