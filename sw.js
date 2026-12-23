const CACHE_NAME = 'rimza-royal-v1';
const APP_SHELL = [
  './index.html',
  './styles.css',
  './manifest.json',
  './firebase-config.js',
  './js/app.js',
  './js/cards.js',
  './js/game.js',
  './js/bots.js',
  './js/audio.js',
  './js/storage.js',
  './js/firebase.js',
  './assets/icon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/apple-touch-icon.png',
  './assets/royal-banner.svg',
  './assets/arabesque-back.svg',
  './assets/joker_bw.svg',
  './assets/joker_color.svg',
  './assets/fonts/amiri-400-arabic.woff2',
  './assets/fonts/amiri-400-latin.woff2',
  './assets/fonts/amiri-700-arabic.woff2',
  './assets/fonts/amiri-700-latin.woff2',
  './assets/fonts/cairo-arabic.woff2',
  './assets/fonts/cairo-latin.woff2'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname.endsWith('/firebase-config.js')) {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then(response => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put('./index.html', copy));
          return response;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(cached => {
      if (cached) return cached;
      return fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
