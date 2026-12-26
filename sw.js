/* Fleetpride service worker: lets the site install as an app and open offline. */
const VERSION = 'fleetpride-v5';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;                 // fonts etc. go straight to the network
  if (req.headers.has('range') || /\.(mp4|webm|pdf|docx)$/i.test(url.pathname)) return; // never cache video or documents

  // Pages: network first so updates arrive, cached copy when offline.
  if (req.mode === 'navigate') {
    const home = url.pathname === '/' || url.pathname === '/index.html';
    e.respondWith(
      fetch(req)
        .then((res) => {
          // Only the home page is the offline copy; other pages are kept under their own address.
          if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(home ? 'index.html' : req, copy)); }
          return res;
        })
        .catch(() => (home ? Promise.resolve() : caches.match(req)).then((r) => r || caches.match('index.html')).then((r) => r || caches.match('./')))
    );
    return;
  }

  // Data files (MOT results): always fetch fresh, cached copy only when offline.
  if (/\.json$/i.test(url.pathname)) {
    e.respondWith(
      fetch(req)
        .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); } return res; })
        .catch(() => caches.match(req))
    );
    return;
  }

  // Images, icons, manifest: cached copy first, refreshed in the background.
  e.respondWith(
    caches.match(req).then((hit) => {
      const net = fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
        return res;
      }).catch(() => hit);
      return hit || net;
    })
  );
});
