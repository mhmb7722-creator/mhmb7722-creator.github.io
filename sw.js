/* ============================================================
   حِبْر (HIBR) — Service Worker
   Offline app shell + runtime cache for the storefront.
   Bump VERSION whenever runtime assets change.
   ============================================================ */
const VERSION = 'v1';
const CACHE = `hibr-shell-${VERSION}`;

const CORE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './assets/icons/favicon-32.png',
  './assets/icons/apple-touch-icon.png',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/icon-maskable-192.png',
  './assets/icons/icon-maskable-512.png',
  './assets/css/base.css',
  './assets/css/sections.css',
  './assets/css/overlays.css',
  './assets/css/responsive.css',
  './assets/fonts/fonts.css',
  './assets/fonts/alexandria-arabic.woff2',
  './assets/fonts/alexandria-latin.woff2',
  './assets/fonts/ibm-plex-sans-arabic-arabic.woff2',
  './assets/fonts/ibm-plex-sans-arabic-latin.woff2',
  './assets/js/data.js',
  './assets/js/app.js',
  './assets/images/stamp.svg',
  './assets/images/products/sun.jpg',
  './assets/images/products/coffee.jpg',
  './assets/images/products/wave.jpg',
  './assets/images/products/desert.jpg',
  './assets/images/products/black.jpg',
  './assets/images/products/olive.jpg',
  './assets/images/products/indigo.jpg',
  './assets/images/products/white.jpg',
  './assets/images/products/brick.jpg',
];

/* Cache each asset independently so one missing file never blocks install. */
const cacheAsset = (cache, url) =>
  fetch(new Request(url, { cache: 'reload' }))
    .then((response) => {
      if (response && response.ok) return cache.put(url, response);
      return undefined;
    })
    .catch(() => undefined);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => Promise.all(CORE_ASSETS.map((url) => cacheAsset(cache, url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.indexOf('hibr-shell-') === 0 && key !== CACHE)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  /* Pages: network first so fresh content arrives, offline falls back to the shell. */
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches
              .open(CACHE)
              .then((cache) => cache.put(request, copy))
              .catch(() => undefined);
          }
          return response;
        })
        .catch(() =>
          caches
            .match(request)
            .then((cached) => cached || caches.match('./index.html'))
            .then((cached) => cached || caches.match('./'))
        )
    );
    return;
  }

  /* Static assets: cache first for instant loads and offline use. */
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches
              .open(CACHE)
              .then((cache) => cache.put(request, copy))
              .catch(() => undefined);
          }
          return response;
        })
        .catch(() => cached);
    })
  );
});
