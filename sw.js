/* Service worker: ทำให้เปิดแอปได้แม้ไม่มีเน็ต */
const CACHE = 'dmk-money-v1-4d';
const ASSETS = ['./', 'index.html', 'parser.js', 'content.js', 'app.js', 'fon.webp', 'logo.webp', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'fonts/fonts.css'].concat(['Kanit-400','Kanit-500','Kanit-600','Sarabun-400','Sarabun-500','Sarabun-700'].flatMap(f => ['fonts/' + f + '-thai.woff2', 'fonts/' + f + '-latin.woff2']));
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    // network first (ได้เวอร์ชันใหม่เสมอ) แล้วค่อยใช้ cache ตอนออฟไลน์
    // no-cache: revalidate with the server each time, so a new version reaches users at once instead of after the browser's 10-minute cache
    e.respondWith(fetch(req, { cache: 'no-cache' }).then(r => { if (r.ok && r.type === 'basic') { const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); } return r; }).catch(() => caches.match(req).then(r => r || caches.match('index.html'))));
  }
});
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil(self.clients.matchAll({ type: 'window' }).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow('./'))); });
