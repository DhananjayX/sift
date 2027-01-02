const CACHE_PREFIX = 'sift-pwa-';
const CACHE = `${CACHE_PREFIX}v10`;
const ASSETS = [
  './',
  './index.html',
  './privacy.html',
  './manifest.json',
  './versions.json',
  './icon.svg',
  './logos/whatsapp.svg',
  './logos/facebook.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE)
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  // Strictly stay within this app's own scope so sibling GitHub Pages apps are never intercepted or cached.
  if (!event.request.url.startsWith(self.registration.scope)) return;

  event.respondWith(
    caches.open(CACHE).then((cache) =>
      cache.match(event.request).then((cached) => {
        const network = fetch(event.request)
          .then((res) => {
            if (res && res.ok) {
              cache.put(event.request, res.clone());
            }
            return res;
          })
          .catch(() => cached);
        return cached || network;
      })
    )
  );
});
