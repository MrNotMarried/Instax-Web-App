// Service worker: cache-first app shell so the camera works offline.
const VERSION = 'pocket-instant-v62';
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
  './js/creator.js',
  './js/creator-art.js',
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
  './js/media-save.js',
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

// The Pages homepage contains the complete camera bundle. Artwork is optional.
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    const page = await fetch('./index.html', {cache:'reload'});
    const version = VERSION.split('-').at(-1);
    if (!page.ok || !(await page.clone().text()).includes('Pocket Instant · ' + version + '<')) {
      throw new Error('Incomplete update. Keep the last working camera.');
    }
    await cache.put('./index.html', page);
    await self.skipWaiting();
  })());
});

// All entry URLs can use the same cached HTML. The pathname selects recovery mode.
const navigation = ['', 'index.html', 'camera.html', 'open52.html'];
const extras = SHELL.filter(path => !navigation.includes(path.slice(2)))
  .map(path => /\.(js|css)$/.test(path) ? path+'?v=51' : path);
let warming;

async function reportOffline(client) {
  if (!client) return;
  try {
    const cache = await caches.open(VERSION);
    const saved = new Set((await cache.keys()).map(req => req.url));
    const has = path => saved.has(new URL(path, self.registration.scope).href);
    client.postMessage({type:'offline-status', version:VERSION, camera:has('./index.html'),
      missing:extras.filter(path => !has(path)).length, warming:!!warming});
  } catch { client.postMessage({type:'offline-status', version:VERSION, camera:false}); }
}

self.addEventListener('message', event => {
  if (event.data === 'offline-status') return event.waitUntil(reportOffline(event.source));
  if (event.data !== 'cache-extras') return;
  if (!warming) warming = (async () => {
    const cache = await caches.open(VERSION);
    const pending = [...extras];
    async function download() {
      while (pending.length) {
        const url = pending.shift();
        try {
          if (!await cache.match(url)) await cache.add(new Request(url,{cache:'reload'}));
        } catch { /* Retry missing extras on the next online launch. */ }
      }
    }
    await Promise.all(Array.from({length:4},download));
  })().finally(() => { warming = null; });
  event.waitUntil(warming.catch(() => {}).then(async () => {
    const tabs = await self.clients.matchAll({type:'window'});
    await Promise.all(tabs.map(reportOffline));
  }));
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
  // Revalidate the self-contained homepage. Bound the wait on slow networks.
  if (req.mode === 'navigate' && navigation.includes(path)) {
    e.respondWith((async () => {
      const saved = await caches.match('./index.html',{cacheName:VERSION}).catch(() => null);
      const controller = new AbortController();
      const timer = saved && setTimeout(() => controller.abort(), 2500);
      try {
        const response = await fetch(req, {cache:'no-cache', signal:controller.signal});
        if (!response.ok && saved) return saved;
        return response;
      } catch (error) {
        if (saved) return saved;
        throw error;
      } finally { clearTimeout(timer); }
    })());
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
