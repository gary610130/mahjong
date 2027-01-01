// 讓 App 在沒網路時也打得開：網頁先走網路，連不上或太慢就用上次存下來的版本
const CACHE
 = 'mj-shell-1';
const FONTS = 'mj-fonts-1';
const SHELL = new URL('./', self.location).href;
const WAIT_MS = 3000;

// 存新的網頁時，連同它用到的程式一起存，避免網頁和程式版本對不上
async function saveShell(res) {
  const html = await res.clone().text();
  const files = [...html.matchAll(/<(?:script|link)[^>]+(?:src|href)="([^"]+)"/g)]
    .map((m) => new URL(m[1], SHELL))
    .filter((u) => u.origin === self.location.origin || u.hostname === 'www.gstatic.com')
    .map((u) => u.href);
  const cache = await caches.open(CACHE);
  await Promise.all(files.map(async (u) => { if (!(await cache.match(u))) await cache.add(u); }));
  await cache.put(SHELL, res);
  const keep = new Set([SHELL, ...files]);
  await Promise.all((await cache.keys()).filter((r) => !keep.has(r.url)).map((r) => cache.delete(r)));
}

self.addEventListener('install', (ev) => {
  self.skipWaiting();
  ev.waitUntil(fetch(SHELL, { cache: 'no-store' }).then((res) => {
    if (!res.ok) throw new Error('shell ' + res.status);
    return saveShell(res);
  }));
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil((async () => {
    await Promise.all((await caches.keys()).filter((k) => k.startsWith('mj-') && k !== CACHE && k !== FONTS).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// 網頁：等網路最多 3 秒，來不及就先用存下來的，新的在背景存好下次用
function openPage(ev) {
  const net = fetch(ev.request);
  ev.waitUntil(net.then((res) => (res.ok ? saveShell(res.clone()) : null)).catch(() => {}));
  const slow = new Promise((resolve) => setTimeout(resolve, WAIT_MS));
  return Promise.race([net.catch(() => null), slow])
    .then(async (res) => res || (await caches.match(SHELL)) || net);
}

// 沒有版號的檔案（設定、圖示）：先用存下來的，同時在背景更新
async function cacheThenUpdate(ev) {
  const hit = await caches.match(ev.request);
  const net = fetch(ev.request).then(async (res) => {
    if (res.ok) await (await caches.open(CACHE)).put(ev.request, res.clone());
    return res;
  });
  if (!hit) return net;
  net.catch(() => {});
  return hit;
}

async function cacheFirst(req, name) {
  const hit = await caches.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === 'opaque') (await caches.open(name)).put(req, res.clone());
  return res;
}

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.searchParams.has('check')) return;
  if (url.origin === self.location.origin) {
    if (!url.href.startsWith(SHELL)) return;
    if (req.mode === 'navigate') ev.respondWith(openPage(ev));
    else if (url.searchParams.has('v')) ev.respondWith(cacheFirst(req, CACHE));
    else ev.respondWith(cacheThenUpdate(ev));
  } else if (url.hostname === 'www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    ev.respondWith(cacheFirst(req, CACHE));
  } else if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    ev.respondWith(cacheFirst(req, FONTS));
  }
});
