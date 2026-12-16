// Survey Tracker service worker: app works offline, map tiles kept once viewed.
const APP = 'st-app-v1', TILES = 'st-tiles-v1', MAX_TILES = 6000;
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
const TILE_HOSTS = ['tile.openstreetmap.org', 'server.arcgisonline.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== APP && k !== TILES).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

let puts = 0;
async function trim(){
  const c = await caches.open(TILES), keys = await c.keys();
  for (let i = 0; i < keys.length - MAX_TILES; i++) await c.delete(keys[i]);
}

function withTimeout(p, ms){ return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]); }

self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Map tiles: saved copy first, otherwise fetch and keep it.
  if (TILE_HOSTS.includes(url.hostname)){
    e.respondWith(caches.open(TILES).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res.ok || res.type === 'opaque'){ c.put(req, res.clone()); if (++puts % 100 === 0) trim(); }
        return res;
      } catch(err){ return new Response('', {status:504}); }
    }));
    return;
  }

  // The app itself: try network briefly (to pick up updates), fall back to the saved copy.
  if (url.origin === self.location.origin){
    e.respondWith((async () => {
      const c = await caches.open(APP);
      try {
        const res = await withTimeout(fetch(req), 3500);
        if (res.ok) c.put(req, res.clone());
        return res;
      } catch(err){
        return (await c.match(req, {ignoreSearch:true})) || (req.mode === 'navigate' ? c.match('./index.html') : new Response('', {status:504}));
      }
    })());
  }
});
