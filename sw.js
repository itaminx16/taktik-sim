const APP_CACHE = "taktik-app-v8";
const TILE_CACHE = "taktik-tiles-v1";
const MAX_TILES = 2500;

const APP_ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./css/style.css",
  "./vendor/leaflet/leaflet.css",
  "./vendor/leaflet/leaflet.js",
  "./js/config.js",
  "./js/audio.js",
  "./js/terrain.js",
  "./js/map.js",
  "./js/ai.js",
  "./js/sandbox.js",
  "./js/combat.js",
  "./js/cqb/cqb-config.js",
  "./js/cqb/cqb-geo.js",
  "./js/cqb/cqb-engine.js",
  "./js/cqb/cqb-render.js",
  "./js/cqb/cqb-input-ui.js",
  "./js/ui.js"
];

const TILE_HOSTS = [
  "mt0.google.com",
  "mt1.google.com",
  "mt2.google.com",
  "mt3.google.com",
  "server.arcgisonline.com",
  "tile.openstreetmap.org",
  "a.tile.openstreetmap.org",
  "b.tile.openstreetmap.org",
  "c.tile.openstreetmap.org"
];

function isTileHost(hostname) {
  return TILE_HOSTS.includes(hostname);
}

async function trimTileCache() {
  try {
    const cache = await caches.open(TILE_CACHE);
    const keys = await cache.keys();
    if (keys.length > MAX_TILES) {
      const removeCount = keys.length - MAX_TILES;
      for (let i = 0; i < removeCount; i++) {
        await cache.delete(keys[i]);
      }
    }
  } catch (e) {}
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(APP_CACHE).then((cache) => cache.addAll(APP_ASSETS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((names) =>
      Promise.all(
        names
          .filter((name) => name.startsWith("taktik-app-") && name !== APP_CACHE)
          .map((name) => caches.delete(name))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (!req || req.method !== "GET") return;

  let url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  if (isTileHost(url.hostname)) {
    event.respondWith(
      caches.open(TILE_CACHE).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        try {
          const resp = await fetch(req);
          if (resp && (resp.ok || resp.type === "opaque")) {
            cache.put(req, resp.clone()).then(() => trimTileCache()).catch(() => {});
          }
          return resp;
        } catch (err) {
          return cached || new Response("", { status: 504, statusText: "Offline tile miss" });
        }
      })
    );
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(req)
        .then((resp) => {
          if (resp && resp.ok) {
            const copy = resp.clone();
            caches.open(APP_CACHE).then((cache) => cache.put(req, copy)).catch(() => {});
          }
          return resp;
        })
        .catch(async () => {
          const cached = await caches.match(req);
          if (cached) return cached;
          if (req.mode === "navigate") {
            return (await caches.match("./index.html")) || Response.error();
          }
          return Response.error();
        })
    );
  }
});
