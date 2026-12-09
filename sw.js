// Update the shell version when changing any file in this list.
const scope = self.registration.scope;
const prefix = 'st-qr-shell:' + scope + ':';
const name = prefix + 'liste-v2';
const entry = new URL('index.html', scope).href;
const stylesheet = new URL('organizer.css', scope).href;
const assets = ['index.html','organizer.css?v=2','src/organizer.mjs','src/roster.mjs','src/expiry.mjs',
  'src/storage.mjs','src/vault.mjs','src/qr-image.mjs','src/qr-dialog.mjs','src/list.mjs','src/list-store.mjs','src/defter.html'].map(path => new URL(path, scope).href);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(name).then(cache => cache.addAll(assets)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const old of await caches.keys()) {
      if (old.startsWith(prefix) && old !== name) await caches.delete(old);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let key = req.url;
  if (req.mode === 'navigate' && [scope, entry + '?liste=1', entry + '?liste=2'].includes(key)) key = entry;
  if (key === stylesheet) key = stylesheet + '?v=2';
  if (assets.includes(key)) {
    event.respondWith(caches.open(name).then(async cache => (await cache.match(key)) ?? fetch(req)));
  }
});
