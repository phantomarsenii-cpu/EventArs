/// <reference lib="webworker" />
import { cleanupOutdatedCaches, precacheAndRoute } from 'workbox-precaching';
import { deliver, markSent, type Show } from './lib/deliver';

declare let self: ServiceWorkerGlobalScope;

// Офлайн: все файлы приложения в кэше. Данные пользователя (IndexedDB) кэш не трогает.
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
self.skipWaiting();
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

const show: Show = (title, o) => self.registration.showNotification(title, o);

// Android (установленное приложение): браузер иногда будит приложение в фоне — проверяем напоминания.
self.addEventListener('periodicsync', ((e: Event & { tag: string; waitUntil(p: Promise<unknown>): void }) => {
  if (e.tag === 'eventars-reminders') e.waitUntil(deliver(show)); // при подключённом push с сервера deliver ничего не делает
}) as EventListener);

// Push с сервера напоминаний: готовый текст или просто «проверь напоминания».
self.addEventListener('push', (e) => {
  let d: { title?: string; body?: string; tag?: string; url?: string } | null = null;
  try { d = e.data?.json() ?? null; } catch { d = null; }
  e.waitUntil(
    d?.title
      ? Promise.all([show(d.title, { body: d.body, tag: d.tag, icon: 'icon-192.png', badge: 'favicon.png', data: { url: d.url || '#calendar' } }), d.tag ? markSent(d.tag) : null])
      : deliver(show),
  );
});

// Нажатие на уведомление открывает приложение.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data as { url?: string } | null)?.url || '#calendar', self.registration.scope).href;
  e.waitUntil((async () => {
    const ws = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const w of ws) {
      try { await (w as WindowClient).navigate(url); } catch { /* другой адрес */ }
      return (w as WindowClient).focus();
    }
    return self.clients.openWindow(url);
  })());
});
