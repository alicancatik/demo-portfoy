// Her açılışta önce ağdan en yeni sürüm (HTTP önbelleği atlanır); çevrimdışıyken son kopya.
const CACHE = 'portfoy-v61';
const SHELL = ['./', 'index.html', 'style.css', 'auth.js', 'app.js', 'islem.js', 'sinyal.js', 'bilanco.js', 'yatay.js', 'scalp_cekirdek.js', 'scalp.js', 'masa_cekirdek.js', 'masa.js', 'vendor/supabase-2.120.0.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => Promise.all(SHELL.map((u) => fetch(u, { cache: 'no-cache' }).then((r) => c.put(u, r))))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (u.origin !== location.origin || e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; })
    .catch(() => caches.match(e.request).then((m) => m || caches.match('index.html'))));
});
