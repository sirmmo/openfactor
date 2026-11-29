// Service worker: makes OpenFactor's play page installable and playable offline (alone;
// building together still needs a connection to the PeerJS broker).
//
// Code and data are fetched from the network first, so a new deploy shows up on the next
// load, and fall back to the cache when offline. Art, models, sounds and fonts rarely change
// and are served from the cache first. Other sites (the PeerJS broker) and non-GET requests
// are never touched; nor is anything outside this folder (the docs, the API reference).
//
// The game is small (about 8 MB), so everything is cached when the worker installs: the
// files below, then every file in offline-files.txt, which the Pages workflow writes (a list
// of site/play/assets). Without that list, art is cached as it is used.

const BUILD = '__BUILD__';            // replaced with the commit id when deploying
const CACHE = `openfactor-${BUILD}`;
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'openfactor.wasm',
  'wavedash.js', 'holding.js', 'describe.js', 'sound.js', 'view3d.js', 'together.js', 'webmcp.js',
  'vendor/three.module.min.js', 'vendor/peerjs.min.js',
  'vendor/jsm/loaders/GLTFLoader.js', 'vendor/jsm/utils/BufferGeometryUtils.js',
  'assets/tiny-factory.png', 'assets/one-bit.png', 'assets/tiny-farm.png',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/favicon-32.png', 'icons/apple-touch-icon.png',
];
const STATIC = /\.(png|glb|ogg|ttf)$/;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(CORE);
    try {
      const res = await fetch('offline-files.txt', { cache: 'no-store' });
      if (res.ok) {
        const files = (await res.text()).split('\n').map(f => f.trim()).filter(f => f && !f.startsWith('#'));
        await cache.addAll(files);
      }
    } catch { /* they will be cached as they are used */ }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) {
      if (key.startsWith('openfactor-') && key !== CACHE) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  const scope = new URL(self.registration.scope);
  if (req.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  event.respondWith(STATIC.test(url.pathname) ? cacheFirst(req) : networkFirst(req));
});

async function cacheFirst(req) {
  const hit = await caches.match(req);
  return hit || refresh(req);
}

async function networkFirst(req) {
  try {
    return await refresh(req);
  } catch (err) {
    // The page is opened with query strings (?view=3d) and loads its scripts with ?v=N;
    // offline, any cached copy will do.
    const hit = await caches.match(req, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}

async function refresh(req) {
  const res = await fetch(req);
  if (res.ok && res.type === 'basic') {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put(req, copy));
  }
  return res;
}
