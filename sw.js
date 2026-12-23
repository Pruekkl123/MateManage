/* ใช้แสดงการแจ้งเตือนบนมือถือเท่านั้น ไม่เก็บแคชหรือข้อมูลใด ๆ */
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window' }).then(list => list.length ? list[0].focus() : clients.openWindow('./')));
});
