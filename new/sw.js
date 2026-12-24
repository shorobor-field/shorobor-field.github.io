self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch {}
  if (d.up) try { self.navigator.setAppBadge?.().catch(() => {}); } catch {}
  e.waitUntil(self.registration.showNotification(d.title || '1d1', { body: d.body || '', icon: 'icon-192.png', tag: d.code + ':' + d.channel, renotify: true, data: d }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL('./#' + (e.notification.data?.code || ''), self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async w => {
    const c = w.find(x => x.url === url) || w[0];
    if (!c) return self.clients.openWindow(url);
    await c.focus(); if (c.url !== url) return c.navigate(url).catch(() => {});
  }));
});
