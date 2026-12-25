import { prefs } from './prefs';

/**
 * Начало без аккаунта: человек с первого экрана сразу создаёт свой зал и бронь. Данные лежат в обычной базе
 * устройства («eventars»), поэтому при входе через Google они сами уходят в облако (queueAll в lib/sync.ts).
 * Без входа можно сохранить GUEST_LIMIT броней: дальше нужен аккаунт, иначе настоящие брони останутся
 * только в браузере и могут пропасть вместе с ним.
 */
export const GUEST_LIMIT = 3;
export const guestPref = () => prefs.get('guest') === '1';
export const setGuestPref = (on: boolean) => { if (on) prefs.set('guest', '1'); else prefs.del('guest'); };

/** Что мешает гостю открыть форму новой брони: ещё нет зала или бесплатные без входа брони закончились. */
export type GuestAsk = 'venue' | 'full';
export const guestAsk = (venues: number, bookings: number): GuestAsk | null =>
  (venues === 0 ? 'venue' : bookings >= GUEST_LIMIT ? 'full' : null);

/** Устройством уже пользовались с аккаунтом (или на нём есть данные) — первым показываем вход, а не «первую бронь». */
export const isReturning = (o: { records: number; company: boolean; companies: number }) =>
  o.records > 0 || o.company || o.companies > 0;

/** Из демо: «Начать со своим залом» перезапускает приложение, и сразу открывается окно зала. */
const START = 'eventars.guestStart';
export const markStart = () => { try { sessionStorage.setItem(START, '1'); } catch { /* нет хранилища */ } };
export const takeStart = () => {
  try { const v = sessionStorage.getItem(START) === '1'; sessionStorage.removeItem(START); return v; } catch { return false; }
};
