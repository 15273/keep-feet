/* AVIVFIT offline shell — precache app shell; cache-first /assets/* + /media/exercises; network-first pages */
const CACHE = "avivfit-shell-v6";
const PRECACHE = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/logo.svg",
  "/exercises/oed/catalog.json",
  "/exercises/everkinetic/catalog.json",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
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
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api")) return;

  // Hashed Vite assets + OED/API exercise media — cache-first (offline-friendly)
  if (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/media/exercises/")) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
    return;
  }

  // App shell / navigation — network-first with offline fallback
  const isNav = req.mode === "navigate" || req.headers.get("accept")?.includes("text/html");
  if (isNav || url.pathname === "/" || url.pathname === "/index.html" || url.pathname.endsWith(".webmanifest")) {
    event.respondWith(
      fetch(req)
        .then(async (res) => {
          const cache = await caches.open(CACHE);
          if (res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE);
          return (await cache.match(req)) || (await cache.match("/index.html")) || (await cache.match("/"));
        }),
    );
    return;
  }

  // Icons and other same-origin static — stale-while-revalidate style
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const hit = await cache.match(req);
      const net = fetch(req)
        .then((res) => {
          if (res.ok) cache.put(req, res.clone());
          return res;
        })
        .catch(() => hit);
      return hit || net;
    }),
  );
});
