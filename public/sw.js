/*
 * Minimal service worker for the web build (the Android app ships its assets
 * in the APK and doesn't need it).
 *  - Static assets (/_next/static, icons, fonts): cache-first (immutable).
 *  - Pages: network-first, falling back to the cached copy when offline.
 *  - Never caches Supabase API / auth / payment requests.
 */
const VERSION = 'wamaiko-v1';
// Works at the site root or in a sub-folder (GitHub Pages): paths are relative to the SW scope.
const BASE = new URL(self.registration.scope).pathname; // always ends with '/'
const SHELL = ['', 'shop/', 'cart/', 'orders/', 'manifest.webmanifest', 'icons/icon-192.png'].map((p) => BASE + p);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin && !url.hostname.endsWith('gstatic.com') && !url.hostname.endsWith('googleapis.com')) return;

  if (url.pathname.startsWith(BASE + '_next/static/') || url.pathname.startsWith(BASE + 'icons/') || url.hostname.includes('fonts.')) {
    e.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            const copy = res.clone();
            caches.open(VERSION).then((c) => c.put(req, copy));
            return res;
          }),
      ),
    );
    return;
  }

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(VERSION).then((c) => c.put(req, copy));
          return res;
        })
        .catch(() => caches.match(req).then((hit) => hit || caches.match(BASE))),
    );
  }
});
