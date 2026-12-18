// Service Worker - PS. RaBek (Absensi Silat Putra Setia)
const CACHE_NAME = 'ps-rabek-v23';
const STATIC_ASSETS = [
  './',
  './index.html',
  './ortu.html',
  './css/style.css',
  './js/common.js',
  './js/charts.js',
  './js/app.js',
  './js/ortu.js',
  './js/pwa.js',
  './manifest.json',
  './img/logo.jpg',
  './img/logo-ps.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon.png'
];

// Install: Cache core assets dan aktifkan langsung tanpa menunggu tab ditutup
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('[SW] Pre-cache partial failure:', err);
      });
    })
  );
  self.skipWaiting();
});

// Activate: Bersihkan cache versi lama
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
          return null;
        })
      );
    })
  );
  self.clients.claim();
});

// Fetch: Network-First untuk HTML/CSS/JS/JSON agar update selalu langsung tampil; Cache-First untuk gambar/ikon
self.addEventListener('fetch', (event) => {
  const requestUrl = new URL(event.request.url);

  // Jangan cache POST request atau request ke Google Apps Script API
  if (event.request.method !== 'GET' || requestUrl.hostname.includes('script.google.com')) {
    return;
  }

  const isAppShell =
    event.request.mode === 'navigate' ||
    /\.(html|js|css|json)$/i.test(requestUrl.pathname) ||
    requestUrl.pathname.endsWith('/');

  if (isAppShell && requestUrl.origin === self.location.origin) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });
          }
          return networkResponse;
        })
        .catch(() => caches.match(event.request, { ignoreSearch: true }))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cachedResponse) => {
      const fetchPromise = fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
            const responseToCache = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseToCache);
            });
          }
          return networkResponse;
        })
        .catch(() => cachedResponse);

      return cachedResponse || fetchPromise;
    })
  );
});
