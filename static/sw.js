/* Orriphael Service Worker — v4.2.0
   Strategy:
   - JS files → NETWORK FIRST (never stale during dev)
   - HTML/API → NETWORK ONLY (never cached)
   - CSS/images → stale-while-revalidate
*/

const CACHE_VERSION = 'orriphael-v4.2.0';
const RUNTIME = `${CACHE_VERSION}-runtime`;

self.addEventListener('install', e => {
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // HTML & API → always fresh, never cached
  if (url.pathname.startsWith('/api/') ||
      url.pathname === '/health' ||
      url.pathname === '/diagnostics' ||
      req.mode === 'navigate' ||
      (req.headers.get('accept') || '').includes('text/html')) {
    e.respondWith(fetch(req).catch(() => caches.match('/orriphael-dashboard')));
    return;
  }

  // JavaScript → NETWORK FIRST (prevents stale code)
  if (url.pathname.endsWith('.js')) {
    e.respondWith(
      fetch(req).then(res => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(RUNTIME).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => caches.match(req))
    );
    return;
  }

  // CSS/images → stale-while-revalidate
  e.respondWith(
    caches.match(req).then(cached => {
      const fetchP = fetch(req).then(res => {
        if (res && res.status === 200 && url.origin === location.origin) {
          const copy = res.clone();
          caches.open(RUNTIME).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => cached);
      return cached || fetchP;
    })
  );
});

self.addEventListener('message', e => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
  if (e.data === 'CLEAR_ALL') {
    caches.keys()
      .then(keys => Promise.all(keys.map(k => caches.delete(k))))
      .then(() => self.clients.matchAll())
      .then(clients => clients.forEach(c => c.postMessage('CLEARED')));
  }
});
