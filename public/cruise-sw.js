/* Public app shell only. Personal Cruise data is user-scoped by the application. */
const CRUISE_CACHE = 'jd-cruise-shell-v1';
self.addEventListener('install', event => { self.skipWaiting(); });
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (event.request.mode === 'navigate' && /^\/cruise\/?$/.test(url.pathname)) {
    event.respondWith(fetch(event.request, { cache: 'no-store' }).catch(async () => {
      const saved = await caches.open(CRUISE_CACHE).then(cache => cache.match('/cruise'));
      return saved || Response.error();
    }));
    return;
  }
  if (/^\/(?:_expo\/|assets\/)/.test(url.pathname) && /\.(?:js|ttf|woff2?|otf|png|svg|jpe?g|webp|css)$/.test(url.pathname)) {
    event.respondWith(caches.open(CRUISE_CACHE).then(async cache => (await cache.match(event.request)) || fetch(event.request)));
  }
});
