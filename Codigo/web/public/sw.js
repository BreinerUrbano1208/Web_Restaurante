// Service worker: solo muestra las notificaciones que manda el servidor (no guarda la web en caché).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};

  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { body: e.data && e.data.text() };
  }

  // Suena y vibra aunque la pantalla esté apagada (usa el tono de notificación del celular).
  // Al personal el aviso se le queda en pantalla hasta que lo toquen o lo quiten.
  e.waitUntil(
    self.registration.showNotification(d.title || 'Novedades de tu pedido', {
      body: d.body || '',
      icon: '/icono-192.png',
      tag: d.tag || undefined,
      renotify: !!d.tag,
      silent: false,
      vibrate: [400, 150, 400, 150, 400],
      requireInteraction: !!d.fijo,
      timestamp: Date.now(),
      data: { url: d.url || '/' },
    }),
  );
});

// Al tocar la notificación: abre (o enfoca) la web en la pantalla indicada.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin).href;

  e.waitUntil(
    (async () => {
      const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });

      for (const v of ventanas) {
        if (new URL(v.url).origin === self.location.origin && 'focus' in v) {
          await v.focus();
          if ('navigate' in v) await v.navigate(url).catch(() => {});
          return;
        }
      }

      await self.clients.openWindow(url);
    })(),
  );
});
