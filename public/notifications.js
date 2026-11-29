self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data.url, self.location.origin);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(new URL(self.registration.scope).pathname)) return;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const tab = tabs.find((client) => new URL(client.url).pathname === url.pathname);
    if (tab) {
      tab.postMessage({ kind: 'spot-alert', spot: url.searchParams.get('spot'), at: url.searchParams.get('at') });
      await tab.focus();
    } else {
      await self.clients.openWindow(url.href);
    }
  })());
});

// Closed-app alerts from the Tidefolk server. Same tag as in-page alerts, so one session shows once.
self.addEventListener('push', (event) => {
  let message;
  try { message = event.data?.json(); } catch { return; }
  if (!message?.title || !message.url) return;
  const url = new URL(message.url, self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(self.registration.showNotification(message.title, {
    body: message.body, tag: message.tag, data: { url: url.href },
  }));
});
