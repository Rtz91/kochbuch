// Zuerst das Netz, bei fehlender Verbindung der letzte bekannte Stand (nur Lesen).
const CACHE = 'kochbuch-1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (request.url.includes('/bilder/')) {
      const hit = await cache.match(request);
      if (hit) return hit;
    }
    try {
      const res = await fetch(request);
      if (res.ok) e.waitUntil(cache.put(request, res.clone()));
      return res;
    } catch (err) {
      const hit = await cache.match(request, { ignoreSearch: true });
      if (hit) return hit;
      throw err;
    }
  })());
});
