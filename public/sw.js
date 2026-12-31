/* Opens the "index" app without a connection. Put this file in the same folder as index.html.
   The page comes from the network first, so a new version always wins. /api/ calls are never stored. */
const CACHE = 'index-app-1';
const FONTS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];
const HOME = new URL('./', self.location).href;

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const res = await fetch(HOME, { cache: 'reload' });
    if (isPage(res)) await (await caches.open(CACHE)).put(HOME, res);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('index-app-') && k !== CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

const isPage = res => res.ok && !res.redirected && (res.headers.get('Content-Type') || '').includes('text/html');

async function page(e) {
  const cache = await caches.open(CACHE);
  const net = fetch(e.request).then(async res => {
    if (isPage(res)) await cache.put(HOME, res.clone());
    return res;
  });
  e.waitUntil(net.catch(() => {}));
  const saved = await cache.match(HOME);
  if (!saved) return net;
  /* a very slow connection: open the saved page after 4 seconds */
  const slow = new Promise(r => setTimeout(r, 4000, saved));
  return Promise.race([net.then(res => res.status >= 500 ? saved : res).catch(() => saved), slow]);
}

async function font(e) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(e.request);
  const net = fetch(e.request).then(async res => {
    if (res.ok || res.type === 'opaque') await cache.put(e.request, res.clone());
    return res;
  });
  if (!saved) return net;
  e.waitUntil(net.catch(() => {}));
  return saved;
}

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const home = new URL(HOME);
  const isHome = url.origin === home.origin && (url.pathname === home.pathname || url.pathname === home.pathname + 'index.html');
  if (e.request.mode === 'navigate' && isHome) e.respondWith(page(e));
  else if (FONTS.includes(url.origin)) e.respondWith(font(e));
});
