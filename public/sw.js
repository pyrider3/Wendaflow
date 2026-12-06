// Wendaflow lightweight PWA Service Worker.
// - Network-first for HTML navigations and unversioned shell files (manifest & icons) so updates apply immediately online while keeping offline fallback.
// - Cache-first only for content-hashed ./assets/ bundles.
// - Never intercepts /api/, /cloud/, /v1/, archives, or non-GET requests.

const CACHE_NAME = "wendaflow-shell-v2";

function networkFirst(request, fallbackUrl = null) {
  return fetch(request)
    .then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
      }
      return response;
    })
    .catch(() =>
      caches.match(request).then((hit) => hit || (fallbackUrl ? caches.match(fallbackUrl) : Response.error())),
    );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      cache.addAll(["./", "./manifest.webmanifest", "./wonderful-mark.svg"]).catch(() => {}),
    ),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
    ),
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (/\/(api|cloud|v1)\b|\.tar\.gz$/.test(url.pathname)) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, "./"));
    return;
  }

  // Unversioned PWA metadata and icons: prefer fresh network copy, fall back to cache offline.
  if (/\/icons\//.test(url.pathname) || /manifest\.webmanifest$|wonderful-mark\.svg$/.test(url.pathname)) {
    event.respondWith(networkFirst(request));
    return;
  }

  // Vite build outputs under /assets/ carry content hashes and are safe to serve cache-first.
  if (/\/assets\//.test(url.pathname)) {
    event.respondWith(
      caches.match(request).then((hit) => {
        if (hit) return hit;
        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        });
      }),
    );
  }
});
