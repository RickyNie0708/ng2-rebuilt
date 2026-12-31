/**
 * NG2 Rebuilt - Offline-First Progressive Web App Service Worker
 * Pre-caches every single static asset (HTML, CSS, 17 JS modules, BGM audio & icons)
 * and synthesizes HTTP 206 Partial Content responses for Range audio requests
 * so iOS Safari & Android Chrome play BGM seamlessly even in Airplane Mode!
 */
const CACHE_NAME = 'ng2-rebuilt-offline-v10';

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/style.css',
  './assets/bgm/bgm.m4a',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png',
  './src/engine/math.js',
  './src/engine/input.js',
  './src/engine/audio.js',
  './src/render/textures.js',
  './src/render/gl_renderer.js',
  './src/render/geometry.js',
  './src/render/rig.js',
  './src/render/poses.js',
  './src/combat/moveset.js',
  './src/combat/vfx.js',
  './src/combat/essence.js',
  './src/combat/projectiles.js',
  './src/combat/player.js',
  './src/ai/enemy.js',
  './src/ai/director.js',
  './src/ui/hud.js',
  './src/main.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      // Cache all core files atomically; tolerate any optional file failure gracefully
      await Promise.all(
        PRECACHE_ASSETS.map(async (url) => {
          try {
            const req = new Request(url, { cache: 'reload' });
            const res = await fetch(req);
            if (res && res.ok) {
              await cache.put(url, res);
            }
          } catch (_) {
            // Skip if offline during reinstall
          }
        })
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

/**
 * Serve HTTP Range requests (e.g. iOS Safari / Chrome audio streaming of bgm.m4a)
 * directly from cached full binary ArrayBuffer for 100% offline audio playback!
 */
async function serveRangeFromCache(request, cachedResponse) {
  const rangeHeader = request.headers.get('range');
  if (!rangeHeader || !cachedResponse) return cachedResponse;

  const buf = await cachedResponse.arrayBuffer();
  const total = buf.byteLength;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return cachedResponse;

  let start = match[1] ? parseInt(match[1], 10) : 0;
  let end = match[2] ? parseInt(match[2], 10) : total - 1;
  if (isNaN(start) || start < 0) start = 0;
  if (isNaN(end) || end >= total) end = total - 1;
  if (start > end || start >= total) {
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': `bytes */${total}` },
    });
  }

  const sliced = buf.slice(start, end + 1);
  const headers = new Headers(cachedResponse.headers);
  headers.set('Content-Range', `bytes ${start}-${end}/${total}`);
  headers.set('Content-Length', String(sliced.byteLength));
  headers.set('Accept-Ranges', 'bytes');

  return new Response(sliced, {
    status: 206,
    statusText: 'Partial Content',
    headers,
  });
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Audio / media Range requests: serve cleanly from cache first (offline-safe!)
  if (req.headers.has('range')) {
    event.respondWith(
      caches.open(CACHE_NAME).then(async (cache) => {
        const cached = await cache.match(req.url, { ignoreSearch: true });
        if (cached) {
          return serveRangeFromCache(req, cached);
        }
        return fetch(req);
      })
    );
    return;
  }

  // Navigation & static assets: Network-first when online (auto-updates cache), instant Cache fallback when offline!
  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      try {
        const netRes = await fetch(req);
        if (netRes && netRes.ok && netRes.status === 200) {
          cache.put(req, netRes.clone());
        }
        return netRes;
      } catch (_) {
        const cached = await cache.match(req, { ignoreSearch: true });
        if (cached) return cached;
        if (req.mode === 'navigate') {
          const fallback = await cache.match('./index.html');
          if (fallback) return fallback;
        }
        return new Response('Offline resource unavailable', { status: 503 });
      }
    })
  );
});
