/* ============================================================
   حِبْر (HIBR) — Service Worker
   Quick first load on mobile data + offline app shell.
   Only the light core is precached; product photos are cached
   on demand (and warmed in the background on capable connections).
   Bump VERSION whenever runtime assets change.
   ============================================================ */
const VERSION = 'v3';
const CACHE = `hibr-shell-${VERSION}`;
const NAV_TIMEOUT = 2500;

const CORE_ASSETS = [
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './assets/fonts/fonts.css?v=3',
  './assets/fonts/alexandria-arabic.woff2',
  './assets/fonts/ibm-plex-sans-arabic-arabic.woff2',
  './assets/css/base.css?v=3',
  './assets/css/sections.css?v=3',
  './assets/css/overlays.css?v=3',
  './assets/css/responsive.css?v=3',
  './assets/js/data.js?v=3',
  './assets/js/app.js?v=3',
  './assets/images/stamp.svg',
  './assets/images/products/sun.webp',
];

/* Cache each asset independently so one missing file never blocks install. */
const cacheAsset = (cache, url) =>
  fetch(url)
    .then((response) => {
      if (response && response.ok) return cache.put(url, response);
      return undefined;
    })
    .catch(() => undefined);

/* Fill the cache with extra photos after the page is interactive. */
const warmAssets = async (urls) => {
  if (!Array.isArray(urls) || !urls.length) return;
  const cache = await caches.open(CACHE);
  for (const raw of urls.slice(0, 30)) {
    try {
      const target = new URL(raw, self.registration.scope);
      if (target.origin !== self.location.origin) continue;
      const hit = await cache.match(target.href);
      if (hit) continue;
      const response = await fetch(target.href);
      if (response && response.ok) await cache.put(target.href, response);
    } catch (error) {
      /* A failed warm-up must never break the app. */
    }
  }
};

const storeResponse = (cache, request, response) => {
  if (response && response.ok && response.type === 'basic') {
    cache.put(request, response.clone()).catch(() => undefined);
  }
};

const handleNavigation = (event, request) => {
  const cacheReady = caches.open(CACHE);
  const network = fetch(request).then((response) => {
    if (response && response.ok) {
      cacheReady
        .then((cache) => cache.put('./index.html', response.clone()))
        .catch(() => undefined);
    }
    return response;
  });
  network.catch(() => undefined);

  event.respondWith(
    (async () => {
      const cache = await cacheReady;
      const cached = await cache.match('./index.html');
      if (!cached) {
        try {
          return await network;
        } catch (error) {
          return Response.error();
        }
      }
      const timeout = new Promise((resolve) => setTimeout(() => resolve(null), NAV_TIMEOUT));
      const fresh = await Promise.race([network.catch(() => null), timeout]);
      return fresh || cached;
    })()
  );
};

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
  const data = event.data || {};
  if (data === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (data && data.type === 'WARM_ASSETS') {
    event.waitUntil(warmAssets(data.urls));
  }
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  /* Pages: fresh HTML when the network is quick, cached shell if it is slow or offline. */
  if (request.mode === 'navigate') {
    handleNavigation(event, request);
    return;
  }

  /* Static assets: cache first for instant loads and offline use. */
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(request);
      if (cached) return cached;
      try {
        const response = await fetch(request);
        storeResponse(cache, request, response);
        return response;
      } catch (error) {
        return cached || Response.error();
      }
    })
  );
});
