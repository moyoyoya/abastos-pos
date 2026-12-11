// Offline support: serve app files from cache, refresh them in the background when online.
// Production (/abastos-pos/) and QA (/abastos-pos-qa/) live on the same domain and share the browser's cache storage,
// so every cache name carries this site's address and each site only ever touches its own.
const VERSION = 'abastos-pos-v28';
const SCOPE = self.registration.scope;               // e.g. https://moyoyoya.github.io/abastos-pos-qa/
const IS_QA = /-qa\/$/.test(SCOPE);
const CACHE = VERSION + '@' + SCOPE;
const FONT_CACHE = 'abastos-libs-v1'; // fonts and the Firebase SDK (versioned URLs, never change; shared by both sites)
const ASSETS = ['./', './index.html', './manifest.webmanifest', './manifest-qa.webmanifest', './logo.png', './icon-192.png', './icon-512.png'];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'www.gstatic.com'];

self.addEventListener('install', e => {
  // One missing file must not stop the install (e.g. a repo without the QA manifest).
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(ASSETS.map(a => c.add(a).catch(() => {})))));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  // Delete only this site's older caches. Production also cleans up the old caches that had no address in their name.
  const mine = k => k.startsWith('abastos-pos-') && (k.endsWith('@' + SCOPE) || (!IS_QA && !k.includes('@')));
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => mine(k) && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Fonts and Firebase SDK: download once, then always serve from the phone.
  // (Firestore and login traffic go to googleapis.com and are never touched here.)
  if (FONT_HOSTS.includes(url.hostname)) {
    e.respondWith(
      caches.open(FONT_CACHE).then(c => c.match(req).then(hit => hit || fetch(req).then(res => {
        if (res.ok || res.type === 'opaque') c.put(req, res.clone());
        return res;
      })))
    );
    return;
  }

  if (url.origin !== location.origin || !req.url.startsWith(SCOPE)) return;
  e.respondWith(
    caches.open(CACHE).then(cache => cache.match(req, { ignoreSearch: true }).then(cached => {
      const fromNetwork = fetch(req).then(res => {
        if (res.ok) cache.put(req, res.clone());
        return res;
      }).catch(() => cached);
      return cached || fromNetwork;
    }))
  );
});
