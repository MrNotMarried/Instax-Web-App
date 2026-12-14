// Service worker: cache-first app shell so the camera works offline.
const VERSION = 'pocket-instant-v12';
const SHELL = [
  './',
  './index.html',
  './sample.webp',
  './manifest.webmanifest',
  './css/app.css',
  './js/main.js',
  './js/presets.js',
  './js/renderer.js',
  './js/camera.js',
  './js/print.js',
  './js/album.js',
  './js/sound.js',
  './js/video.js',
  './fonts/SquarePeg.ttf',
  './fonts/SquarePeg-OFL.txt',
  './fonts/OFL.txt',
  './fonts/caveat-latin.woff2',
  './fonts/caveat-latin-ext.woff2',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map(path => new Request(path, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      // Other GitHub Pages projects on the same origin share CacheStorage.
      .then((keys) => Promise.all(keys.filter((k) => /^pocket-instant-v\d+$/.test(k) && k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;
  // Navigations: network first (fresh deploys), fall back to the cached shell offline.
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put('./index.html', copy));
        return res;
      }).catch(() => caches.match('./index.html', { cacheName: VERSION }))
    );
    return;
  }
  // Assets: cache first, then network (and cache what we fetch).
  e.respondWith(
    caches.match(req, { cacheName: VERSION, ignoreSearch: true }).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }))
  );
});
