/**
 * Откуда пришёл человек: метка utm_source из ссылки в соцсетях (apstudiomobile.pl/go/eventars-tt и т.п.
 * ведут на …/eventars/?utm_source=tiktok&utm_campaign=bio). Запоминаем первую метку на 30 дней и отдаём серверу
 * при входе; сервер записывает её только новому аккаунту (users.src) — для статистики в админке.
 */
const KEY = 'eventars.src';
const TTL = 30 * 864e5;

export const cleanSrc = (v: unknown) => (typeof v === 'string' ? v.toLowerCase().replace(/[^a-z0-9_.-]/g, '').slice(0, 40) : '');

export function readSource(now = Date.now()): { src: string; campaign: string } | null {
  try {
    const x = JSON.parse(localStorage.getItem(KEY) || 'null') as { s?: unknown; c?: unknown; at?: unknown } | null;
    const src = cleanSrc(x?.s);
    if (!src || typeof x?.at !== 'number' || now - x.at > TTL) return null;
    return { src, campaign: cleanSrc(x.c) };
  } catch { return null; }
}

/** Вызывается при запуске: если в адресе есть метка, а свежей сохранённой нет — запоминаем. */
export function rememberSource(search = typeof location === 'undefined' ? '' : location.search, now = Date.now()) {
  try {
    const p = new URLSearchParams(search);
    const s = cleanSrc(p.get('utm_source'));
    if (!s || readSource(now)) return;
    localStorage.setItem(KEY, JSON.stringify({ s, c: cleanSrc(p.get('utm_campaign')), at: now }));
  } catch { /* приватный режим без localStorage — без метки */ }
}

export function forgetSource() {
  try { localStorage.removeItem(KEY); } catch { /* нет хранилища */ }
}
