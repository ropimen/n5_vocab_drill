// Offline shell. Bump the number in CACHE whenever you change any file below.
const PREFIX = 'n5-drill-';
const CACHE = `${PREFIX}v3`;

const SHELL = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './config.js',
  './vocab.js',
  './n5_missing.csv',
  './manifest.json',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(SHELL.map((path) => new Request(path, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

// Other apps on the same github.io account share this cache storage, so only
// ever delete our own old caches.
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

// Network first so a redeploy is picked up, cache as the offline fallback.
async function respond(e) {
  const { request } = e;
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) e.waitUntil(cache.put(request, res.clone()).catch(() => {}));
    return res;
  } catch (err) {
    const hit = await cache.match(request)
      || (request.mode === 'navigate' && await cache.match('./index.html'));
    if (hit) return hit;
    throw err;
  }
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(respond(e));
});
