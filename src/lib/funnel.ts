/**
 * Воронка новых посетителей для статистики «Клики» (go-stats): сколько устройств открыли экран входа,
 * посмотрели демо, нажали «Войти через Google» и вошли. Каждый шаг считается один раз на устройство.
 * Отправляется только название шага — без адреса, аккаунта и любых данных о человеке.
 */
/** new / back — вошёл впервые (создан аккаунт) или в уже существующий. dstart — нажал «Начать со своим залом» в демо.
    try — начал первую бронь без аккаунта, bk — сохранил её, keep — открыл «Сохранить», moved — пришёл с бронью в Chrome или Safari. */
export type Step = 'open' | 'inapp' | 'chrome' | 'demo' | 'dstart' | 'try' | 'bk' | 'keep' | 'moved' | 'gbtn' | 'login' | 'new' | 'back';
export const FUNNEL_URL = 'https://go-stats.eventars.workers.dev/c?l=f-ev-';

// при разработке (vite dev) в статистику ничего не уходит
const beacon = (u: string) => { if (!import.meta.env?.DEV) navigator.sendBeacon?.(u); };

export function step(s: Step, send: (u: string) => void = beacon): boolean {
  try {
    const k = 'eventars.fn.' + s;
    if (localStorage.getItem(k)) return false;
    localStorage.setItem(k, '1');
    send(FUNNEL_URL + s);
    return true;
  } catch { return false; }
}
