// Udhaar Khata - Offline-First Service Worker (Network-First with Cache Fallback)
// Always serves the latest files when online (so local server & live deploys stay in sync)
// and falls back seamlessly to the local cache when offline or in Airplane Mode.

const CACHE_NAME = 'udhaar-khata-v18';

const PRECACHE_URLS = [
  './',
  './index.html',
  './styles.css',
  './js/app.js',
  './js/motion.js',
  './js/hooks/useLedger.js',
  './js/hooks/useOfflineSync.js',
  './js/hooks/useNaturalLanguageParser.js',
  './manifest.webmanifest',
  './icon.svg',
  './assets/logo.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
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
            .filter((key) => key !== CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Only handle same-origin GET requests (never cache /api/* sync endpoints)
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // Network-First: get fresh assets when online, fall back to cache when offline
  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        if (
          networkResponse &&
          networkResponse.status === 200 &&
          networkResponse.type === 'basic'
        ) {
          const responseClone = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, responseClone);
          });
        }
        return networkResponse;
      })
      .catch(() =>
        caches.match(request, { ignoreSearch: true }).then((cachedResponse) => {
          if (cachedResponse) {
            return cachedResponse;
          }
          if (request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return new Response('Offline', {
            status: 503,
            statusText: 'Service Unavailable',
          });
        })
      )
  );
});
