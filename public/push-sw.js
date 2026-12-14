// ============================================================================
// Гэрийн Баатар — Web Push мэдэгдэл хүлээн авах Service Worker хэсэг (§13)
// Workbox-оор importScripts хийгдэнэ.
// ============================================================================

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Гэрийн Баатар',
    body: 'Шинэ мэдэгдэл ирлээ.',
    url: '/',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = {
          title:
            typeof parsed.title === 'string' && parsed.title.trim()
              ? parsed.title.trim().slice(0, 120)
              : payload.title,
          body:
            typeof parsed.body === 'string' && parsed.body.trim()
              ? parsed.body.trim().slice(0, 280)
              : payload.body,
          url:
            typeof parsed.url === 'string' && parsed.url.startsWith('/')
              ? parsed.url
              : '/',
        };
      }
    } catch {
      const text = event.data.text();
      if (text && text.trim()) {
        payload.body = text.trim().slice(0, 280);
      }
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      lang: 'mn',
      data: { url: payload.url },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    event.notification.data &&
    typeof event.notification.data.url === 'string' &&
    event.notification.data.url.startsWith('/')
      ? event.notification.data.url
      : '/';

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if ('focus' in client) {
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      }),
  );
});
