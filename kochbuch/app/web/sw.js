// Zuerst das Netz. Ist das Kochbuch nicht erreichbar, der letzte bekannte Stand.
const CACHE = 'kochbuch-1';
const FIRST = ['./', 'app.js', 'app.css', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'fonts/gabarito.woff2', 'fonts/figtree.woff2', 'api/recipes', 'api/plan'];
// Nur diese Daten sind auch alt noch brauchbar. Die Einkaufsliste merkt sich app.js selbst, Timer und Gewicht wären falsch.
const KEEP = /\/api\/(recipes|plan|access)$/;

// Beim ersten Besuch ist die Seite schon geladen, bevor es diesen Helfer gibt. Darum holt er sie hier selbst.
self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(cache => Promise.allSettled(FIRST.map(async path => {
    const res = await fetch(path, { cache: 'no-store' });
    if (res.ok) await cache.put(path, res);
  }))));
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

// Unterwegs antwortet unter der Adresse von zu Hause niemand, und der Browser wartet darauf mitunter eine Minute.
// Eine kurze Anfrage klärt das schneller. Eine langsame Antwort gilt damit nicht als fehlende Verbindung.
let probe = null, probed = 0;
function away() {
  if (!probe || Date.now() - probed > 5000) {
    probed = Date.now();
    probe = fetch('health', { cache: 'no-store', signal: AbortSignal.timeout(2500) }).then(res => !res.ok, () => true);
  }
  return probe;
}

self.addEventListener('fetch', e => {
  const { request } = e, { origin, pathname } = new URL(request.url);
  if (request.method !== 'GET' || origin !== location.origin) return;
  if (/\/(health|kochbuch\.crt)$/.test(pathname) || (pathname.includes('/api/') && !KEEP.test(pathname))) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), hit = await cache.match(request, { ignoreSearch: true });
    if (pathname.includes('/bilder/') && hit) return hit;
    const net = fetch(request).then(res => {
      if (res.ok) e.waitUntil(cache.put(request, res.clone()));
      return res;
    });
    if (!hit) return net;
    return Promise.race([net.catch(() => hit), away().then(gone => (gone ? hit : net.catch(() => hit)))]);
  })());
});
