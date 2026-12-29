/* แสดงการแจ้งเตือนบนมือถือเท่านั้น ไม่เก็บแคชหรือข้อมูลใด ๆ
   ต้องเป็นไฟล์แยก เพราะเบราว์เซอร์ไม่ยอมให้ Service Worker อยู่ใน index.html */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('mm-static-')) await caches.delete(k); // ล้างแคชของเวอร์ชันก่อน
  await clients.claim();
})()));
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window' }).then(list => list.length ? list[0].focus() : clients.openWindow('./')));
});
