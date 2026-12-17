// Notifiche push: caricato dal service worker della PWA (vedi importScripts in vite.config.js).

self.addEventListener('push', (event) => {
  const { title, body, articleId } = event.data.json();
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: '/icons/icon-192.png',
      tag: articleId ? `articolo-${articleId}` : undefined,
      data: { articleId },
    })
  );
});

// Il tocco porta all'app, sull'articolo della notifica. Se è già aperta usa quella finestra.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { articleId } = event.notification.data ?? {};
  event.waitUntil(
    (async () => {
      const [client] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (!client) {
        await self.clients.openWindow(articleId ? `/?articolo=${articleId}` : '/');
        return;
      }
      client.postMessage({ type: 'open-article', articleId });
      await client.focus();
    })()
  );
});
