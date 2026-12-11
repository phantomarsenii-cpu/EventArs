import { setMeta } from '../db/db';
import { deliver, type Show } from './deliver';

export const notifySupported = () => typeof window !== 'undefined' && 'Notification' in window;
export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

/** Показ уведомления из приложения: через service worker (нужно для телефонов), иначе напрямую. */
export const showNow: Show = async (title, o) => {
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
  if (reg) return reg.showNotification(title, o);
  new Notification(title, o);
};

/** Android: попросить браузер иногда будить приложение в фоне для проверки напоминаний. */
export async function registerBackground() {
  try {
    const reg = await navigator.serviceWorker?.ready;
    const ps = (reg as ServiceWorkerRegistration & { periodicSync?: { register(tag: string, o: { minInterval: number }): Promise<void> } })?.periodicSync;
    if (ps) await ps.register('eventars-reminders', { minInterval: 60 * 60 * 1000 });
  } catch { /* не поддерживается или не разрешено */ }
}

export async function unregisterBackground() {
  try {
    const reg = await navigator.serviceWorker?.ready;
    const ps = (reg as ServiceWorkerRegistration & { periodicSync?: { unregister(tag: string): Promise<void> } })?.periodicSync;
    if (ps) await ps.unregister('eventars-reminders');
  } catch { /* ignore */ }
}

/** Проверить и показать наступившие напоминания (вызывается, пока приложение открыто). */
export const checkNow = () => (notifySupported() && Notification.permission === 'granted' ? deliver(showNow) : Promise.resolve(0));

/** Включение: разрешение, базовая отметка уже наступивших, фоновая проверка. */
export async function enableNotifications(settings: object): Promise<NotificationPermission | 'unsupported'> {
  if (!notifySupported()) return 'unsupported';
  const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (p !== 'granted') return p;
  await setMeta('notify', settings);
  await deliver(null, Date.now(), true);
  await registerBackground();
  return p;
}
