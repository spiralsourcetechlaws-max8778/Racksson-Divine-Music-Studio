/* Orriphael Service Worker — v4.6.0
   Strategy: network-first for JS/HTML/API, stale-while-revalidate for CSS/images */
const CACHE_VERSION = 'orriphael-v4.6.0';
const RUNTIME = `${CACHE_VERSION}-runtime`;

self.addEventListener('install', (e) => {
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // API / HTML → always network
  if (url.pathname.startsWith('/api/') ||
      url.pathname === '/health' ||
      url.pathname === '/diagnostics' ||
      req.mode === 'navigate' ||
      (req.headers.get('accept') || '').includes('text/html')) {
    e.respondWith(fetch(req).catch(() => caches.match('/orriphael-dashboard')));
    return;
  }

  // JavaScript → network-first (prevents stale code)
  if (url.pathname.endsWith('.js')) {
    e.respondWith(
      fetch(req).then(res => {
        if (res && res.status === 200){
          const copy = res.clone();
          caches.open(RUNTIME).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => caches.match(req))
    );
    return;
  }

  // CSS / images → stale-while-revalidate
  e.respondWith(
    caches.match(req).then(cached => {
      const fetching = fetch(req).then(res => {
        if (res && res.status === 200 && url.origin === location.origin){
          const copy = res.clone();
          caches.open(RUNTIME).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => cached);
      return cached || fetching;
    })
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'SKIP_WAITING') self.skipWaiting();
  if (e.data === 'CLEAR_ALL'){
    caches.keys()
      .then(keys => Promise.all(keys.map(k => caches.delete(k))))
      .then(() => self.clients.matchAll())
      .then(clients => clients.forEach(c => c.postMessage('CLEARED')));
  }
});
