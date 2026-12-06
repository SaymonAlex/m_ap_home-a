const CACHE_NAME = 'esp-ui-v64-staircase-tile-hue';

const FILES_TO_CACHE = [
  './',
  './index.html',
  './loader.css',
  './style.css',
  './fonts.css',
  './ai.css',
  './ai.js',
  './app.js',
  './lighting.js',
  './staircase.js',
  './staircase.css',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(FILES_TO_CACHE))
  );
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys.map(key => key !== CACHE_NAME && caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

// 🔥 главное
self.addEventListener('fetch', e => {
  e.respondWith(
    caches.match(e.request).then(res => {
      return res || fetch(e.request);
    })
  );
});
