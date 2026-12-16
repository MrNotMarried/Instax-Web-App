// Service worker: cache-first app shell so the camera works offline.
const VERSION = 'pocket-instant-v53';
// Older Android installs can request icon paths from the original manifest.
// Share the new cached PNGs so those requests never retrieve old HTTP cache entries.
const LEGACY_ICONS = new Map([
  ['icons/icon-192.png', './icons/instant-192.png?v=19'],
  ['icons/icon-512.png', './icons/instant-512.png?v=19'],
  ['icons/icon-maskable-512.png', './icons/instant-maskable-512.png?v=19'],
  ['icons/apple-touch-icon.png', './icons/instant-180.png?v=19'],
]);
const SHELL = [
  './',
  './index.html',
  './open52.html',
  './camera.html',
  './sample.webp',
  './manifest.webmanifest',
  './css/app.css',
  './js/main.js',
  './js/presets.js',
  './js/renderer.js',
  './js/camera.js',
  './js/print.js',
  './js/reframe.js',
  './js/stock.js',
  './js/india.js',
  './js/nashik.js',
  './js/wrapped.js',
  './js/numbered.js',
  './js/doomsday.js',
  './js/newyear.js',
  './js/wedding.js',
  './js/concert.js',
  './js/cinema.js',
  './js/dump.js',
  './frames/dump/art.png',
  './js/meme.js', './frames/meme/art.png',
  './js/y2k.js', './frames/y2k/art.png',
  './js/cafe.js', './frames/cafe/art.png',
  './js/racing.js', './frames/racing/art.png',
  './js/football.js', './frames/football/art.png',
  './js/food.js', './frames/food/art.png',
  './js/passport.js',
  './js/music.js',
  './frames/cinema/art.png',
  './frames/concert/art.png',
  './frames/wedding/art.png',
  './frames/newyear/art.png',
  './frames/doomsday/art.png',
  './frames/wrapped/art.png',
  './frames/nashik/art.png',
  './frames/nashik/title.png',
  './frames/india/watercolours.png',
  './frames/india/borders.png',

  './js/album.js',
  './js/zine.js',
  './js/zine-covers.js',
  './js/cover-art.js',
  './js/zine-social.js',
  './js/zine-pdf.js',
  './js/sound.js',
  './js/video.js',
  './fonts/PocketPrint54-Regular.woff2',
  './fonts/OFL.txt',
  './fonts/caveat-latin.woff2',
  './fonts/caveat-latin-ext.woff2',
  './icons/icon.svg',
  './icons/instant-32.png?v=19',
  './icons/instant-192.png?v=19',
  './icons/instant-512.png?v=19',
  './icons/instant-maskable-512.png?v=19',
  './icons/instant-180.png?v=19',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map(path => new Request(/\.(js|css)$/.test(path) ? path + '?v=51' : path, { cache: 'reload' })))).then(() => self.skipWaiting()));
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
  const path = req.url.slice(self.registration.scope.length).split('?')[0];
  const asset = LEGACY_ICONS.get(path) || req;
  // Android checks the original manifest URL for installed app updates.
  // Revalidate it even when an older copy already exists in Cache Storage.
  const manifest = path === 'manifest.webmanifest';
  // Serve the HTML installed with these modules, even on a stalled connection.
  // The browser checks for a new worker independently on navigation.
  if (req.mode === 'navigate' && (path === '' || path === 'index.html' || path === 'camera.html')) {
    e.respondWith(caches.open(VERSION).then(cache => cache.match('./index.html'))
      .catch(() => undefined).then(hit => hit || fetch(req)));
    return;
  }
  if (manifest) {
    const key = './manifest.webmanifest';
    e.respondWith((async () => {
      const cache = await caches.open(VERSION);
      let response;
      try {
        response = await fetch(req, { cache: 'no-cache' });
      } catch (error) {
        const fallback = await cache.match(key);
        if (fallback) return fallback;
        throw error;
      }
      if (!response.ok) return (await cache.match(key)) || response;
      try { await cache.put(key, response.clone()); } catch { /* Keep the online response usable. */ }
      return response;
    })());
    return;
  }
  // Assets: cache first, then network (and cache what we fetch).
  e.respondWith(
    caches.match(asset, { cacheName: VERSION, ignoreSearch: !req.url.includes('?') }).then((hit) => hit || fetch(asset).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(asset, copy)); }
      return res;
    }))
  );
});
