/* Service Worker — Kiểm Toán Bảng Lương XinRongHui (v14 Gio_San_Luong Sync + Meal (0.3 OT + DS Bu Tien An) + Law-Compliant Audit + Payslips + Friendly UI Offline-First PWA + RBAC + Supabase Cloud) */
const CACHE_NAME = 'kiemluong-pwa-v14';
const CORE_LOCAL = [
  './',
  './index.html',
  './manifest.json'
];
const CDN_LIBS = [
  'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js',
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.1/dist/umd/supabase.min.js'
];

async function cacheOne(cache, url, isLocal) {
  try {
    const req = isLocal
      ? new Request(url, { cache: 'reload' })
      : new Request(url, { mode: 'cors', cache: 'default' });
    const res = await fetch(req);
    if (res && (res.ok || res.type === 'opaque')) {
      await cache.put(url, res.clone());
      return true;
    }
  } catch (_) {
    if (!isLocal) {
      try {
        const resNC = await fetch(new Request(url, { mode: 'no-cors' }));
        if (resNC && (resNC.ok || resNC.type === 'opaque')) {
          await cache.put(url, resNC.clone());
          return true;
        }
      } catch (__) {}
    }
  }
  return false;
}

async function precacheAll() {
  const cache = await caches.open(CACHE_NAME);
  let ok = 0;
  for (const u of CORE_LOCAL) { if (await cacheOne(cache, u, true)) ok++; }
  for (const u of CDN_LIBS) { if (await cacheOne(cache, u, false)) ok++; }
  return { ok, total: CORE_LOCAL.length + CDN_LIBS.length };
}

self.addEventListener('install', ev => {
  ev.waitUntil(precacheAll().then(() => self.skipWaiting()));
});

self.addEventListener('activate', ev => {
  ev.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('kiemluong-') && k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', ev => {
  if (ev.data && ev.data.type === 'REFRESH_CACHE') {
    ev.waitUntil(precacheAll().then(res => {
      if (ev.ports && ev.ports[0]) ev.ports[0].postMessage({ type: 'CACHE_REFRESHED', ...res, cacheName: CACHE_NAME });
    }));
  }
});

self.addEventListener('fetch', ev => {
  const req = ev.request;
  if (req.method !== 'GET') return;
  const url = req.url;

  if (url.includes('.supabase.co')) return;

  if (CDN_LIBS.includes(url)) {
    ev.respondWith(
      caches.open(CACHE_NAME).then(async cache => {
        const hit = await cache.match(url);
        if (hit) return hit;
        try {
          const res = await fetch(new Request(url, { mode: 'cors' }));
          if (res && (res.ok || res.type === 'opaque')) { cache.put(url, res.clone()); return res; }
        } catch (_) {}
        return new Response('', { status: 503 });
      })
    );
    return;
  }

  const u = new URL(url);
  if (u.origin !== self.location.origin) return;

  if (req.mode === 'navigate' || u.pathname.endsWith('/') || u.pathname.endsWith('/index.html')) {
    ev.respondWith(
      caches.open(CACHE_NAME).then(async cache => {
        try {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 2500);
          const net = await fetch(new Request(req.url, { cache: 'no-cache' }), { signal: ctrl.signal });
          clearTimeout(t);
          if (net && net.ok) {
            cache.put('./index.html', net.clone());
            cache.put('./', net.clone());
            return net;
          }
        } catch (_) {}
        return (await cache.match('./index.html')) || (await cache.match('./')) || fetch(req);
      })
    );
    return;
  }

  ev.respondWith(
    caches.open(CACHE_NAME).then(async cache => {
      const hit = await cache.match(req);
      if (hit) return hit;
      try {
        const net = await fetch(req);
        if (net && net.ok) cache.put(req, net.clone());
        return net;
      } catch (_) {
        return new Response('', { status: 503 });
      }
    })
  );
});
