import { createContext, useContext } from 'react';
import { ru, type Key } from './ru';
import { pl } from './pl';
import { PLR, type PluralKey } from './plural';
import { ddmm, pd } from '../lib/dates';
import { endD, span } from '../lib/booking';

export type Lang = 'ru' | 'pl';
export const LANGS: [Lang, string, string][] = [['ru', 'Русский', 'RU'], ['pl', 'Polski', 'PL']];
export const LNAME: Record<Lang, string> = { ru: 'Русский', pl: 'Polski' };
const DICT: Record<Lang, Partial<Record<Key, string>>> = { ru, pl };

/** Язык браузера: польский → pl; русский, украинский, белорусский → ru; иначе ru. */
export function browserLang(): Lang {
  const l = navigator.languages?.length ? navigator.languages : [navigator.language || 'ru'];
  for (const x of l) {
    const c = String(x).toLowerCase().slice(0, 2);
    if (c === 'pl') return 'pl';
    if (c === 'ru' || c === 'uk' || c === 'be') return 'ru';
  }
  return 'ru';
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function makeI18n(lang: Lang) {
  const loc = lang === 'pl' ? 'pl-PL' : 'ru-RU';
  const t = (k: Key, v?: Record<string, string | number>) => {
    let s: string = DICT[lang][k] ?? ru[k] ?? k;
    if (v) for (const x in v) s = s.split('{' + x + '}').join(String(v[x]));
    return s;
  };
  const pr = new Intl.PluralRules(loc);
  const plural = (n: number, k: PluralKey) => {
    const r = pr.select(n), f = PLR[lang][k];
    return n + ' ' + (r === 'one' ? f[0] : r === 'few' ? f[1] : f[2]);
  };
  const nf = new Intl.NumberFormat(loc, { maximumFractionDigits: 0 });
  const money = (n: unknown) => nf.format(+(n as number) || 0) + ' zł';
  const fmt = (d: Date, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(loc, o).format(d);
  const fmtLong = (d: Date) => cap(fmt(d, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }));
  const fmtMid = (d: Date) => cap(fmt(d, { weekday: 'short', day: 'numeric', month: 'short' }));
  const fmtDay = (d: Date) => fmt(d, { day: 'numeric', month: 'long', year: 'numeric' });
  const wdS = (d: Date) => cap(fmt(d, { weekday: 'short' }).replace('.', ''));
  const monthName = (y: number, m: number) => cap(fmt(new Date(y, m, 1), { month: 'long' }));
  const monthShort = (y: number, m: number) => fmt(new Date(y, m, 1), { month: 'long' });
  /** Длительность брони: «2 суток», «1 сутки 3 ч», «5 ч 30 мин». */
  const dur = (b: Parameters<typeof span>[0]) => {
    const [a, z] = span(b);
    let m = Math.round((z - a) / 6e4);
    if (m <= 0) return '';
    if (m % 1440 === 0) return plural(m / 1440, 'day24');
    const o: string[] = [];
    if (m >= 1440) { o.push(plural(Math.floor(m / 1440), 'day24')); m %= 1440; }
    const h = Math.floor(m / 60), mm = m % 60;
    if (h) o.push(h + ' ' + t('hU'));
    if (mm) o.push(mm + ' ' + t('mU'));
    return o.join(' ');
  };
  const endLabel = (b: Parameters<typeof endD>[0]) => ddmm(pd(endD(b)));
  return { lang, loc, t, plural, money, fmt, fmtLong, fmtMid, fmtDay, wdS, monthName, monthShort, dur, endLabel };
}

export type I18n = ReturnType<typeof makeI18n>;
export const I18nCtx = createContext<I18n>(makeI18n('ru'));
export const useI18n = () => useContext(I18nCtx);
export type { Key };

