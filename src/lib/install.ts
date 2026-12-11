import { isIOS, standalone } from './notifier';

/**
 * Установка на главный экран. Chrome и Edge (Android, компьютер) присылают событие beforeinstallprompt —
 * тогда можно показать свою кнопку «Установить». Safari (iPhone, iPad) — только вручную через «Поделиться».
 * Модуль подключается в main.tsx до запуска приложения, чтобы не пропустить событие.
 */
type InstallEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };
let ev: InstallEvent | null = null;
export const installEvents = new EventTarget();
const changed = () => installEvents.dispatchEvent(new Event('change'));

if (typeof window !== 'undefined') {
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); ev = e as InstallEvent; changed(); });
  addEventListener('appinstalled', () => { ev = null; changed(); });
}

export const canPrompt = () => !!ev;
export async function promptInstall(): Promise<boolean> {
  if (!ev) return false;
  const e = ev;
  ev = null;
  await e.prompt();
  const r = await e.userChoice.catch(() => ({ outcome: 'dismissed' as const }));
  changed();
  return r.outcome === 'accepted';
}
export type Platform = 'ios' | 'android' | 'desktop';
export const platform = (): Platform => (isIOS() ? 'ios' : /Android/i.test(navigator.userAgent) ? 'android' : 'desktop');
export const installed = () => standalone();
