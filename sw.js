/* 1) แสดงการแจ้งเตือนบนมือถือ
   2) เก็บไฟล์ใหญ่ที่ไม่เปลี่ยน (Firebase SDK และฟอนต์) ไว้ในเครื่อง เปิดครั้งต่อไปจึงไม่โหลดซ้ำ
   ไม่เก็บหน้าเว็บ โค้ดของเรา หรือข้อมูลผู้ใช้ จึงได้เวอร์ชันล่าสุดเสมอ
   ถ้าเปลี่ยนไฟล์ฟอนต์ ให้เปลี่ยนเลข CACHE */
const CACHE = 'mm-static-1';
const KEEP = /\/(vendor\/firebase\.js\?v=[\d.]+|fonts\/[\w-]+\.woff2)$/;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('mm-static-') && k !== CACHE) await caches.delete(k);
  await clients.claim();
})()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin || !KEEP.test(e.request.url)) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), hit = await c.match(e.request.url);
    if (hit) return hit;
    const res = await fetch(e.request);
    if (res.ok && res.status === 200) {
      if (e.request.url.includes('/vendor/')) for (const k of await c.keys()) if (k.url.includes('/vendor/')) await c.delete(k);
      e.waitUntil(c.put(e.request.url, res.clone()));
    }
    return res;
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window' }).then(list => list.length ? list[0].focus() : clients.openWindow('./')));
});
