/* Service worker: يخلي التطبيق يفتح من غير نت ويشغل الحلقات المتنزلة */
const SHELL = 'shell-v2';
const AUDIO_CACHE = 'audio-v1';
const CONTENT = 'content-v2';
const SHELL_FILES = ['./', 'index.html', 'app.css?v=2', 'app.js?v=2', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(k => ![SHELL, AUDIO_CACHE, CONTENT].includes(k)).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function audioResponse(req) {
  const url = req.url.split('#')[0];
  const cached = await caches.match(url, { cacheName: AUDIO_CACHE });
  if (!cached) return fetch(req);
  const range = req.headers.get('range');
  if (!range) return cached;
  const buf = await cached.arrayBuffer();
  const m = /bytes=(\d*)-(\d*)/.exec(range) || [];
  const size = buf.byteLength;
  let start = m[1] ? parseInt(m[1], 10) : 0;
  let end = m[2] ? parseInt(m[2], 10) : size - 1;
  if (!m[1] && m[2]) { start = size - parseInt(m[2], 10); end = size - 1; }
  end = Math.min(end, size - 1);
  return new Response(buf.slice(start, end + 1), {
    status: 206, statusText: 'Partial Content',
    headers: { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1) }
  });
}

// الملفات اللي بتتغير (الفهرس والملخصات): من النت الأول، ولو مفيش نت من النسخة المحفوظة
async function networkFirst(req, cacheName) {
  try {
    const res = await fetch(req, { cache: 'no-cache' });
    if (res.ok && res.headers.get('content-length') !== '0') (await caches.open(cacheName)).put(req, res.clone());
    return res;
  } catch (e) {
    const c = await caches.match(req, { ignoreSearch: true });
    if (c) return c;
    throw e;
  }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.endsWith('.mp3')) return e.respondWith(audioResponse(req));
  if (url.pathname.endsWith('catalog.json') || url.pathname.endsWith('.md'))
    return e.respondWith(networkFirst(req, CONTENT));
  if (req.mode === 'navigate')
    return e.respondWith(networkFirst(req, SHELL).catch(() => caches.match('index.html')));
  e.respondWith(caches.match(req).then(c => c || networkFirst(req, SHELL)));
});
