import type { Key } from './ru';
import { en } from './en';
import { PLR, type PluralKey } from './plural';
import { ddmm, pd } from '../lib/dates';
import { endD, span } from '../lib/booking';

/* Языки интерфейса. Словари (кроме английского — он запасной) загружаются отдельными файлами по мере надобности:
   приложение не тяжелеет от каждого нового языка. Новый язык: файл словаря <код>.ts (все ключи, как в ru.ts),
   строка в LANGS, загрузчик в LOAD, формы слов в plural.ts. */
export type Lang = 'en' | 'de' | 'es' | 'fr' | 'it' | 'nl' | 'pl' | 'pt' | 'ro' | 'cs' | 'tr' | 'ru' | 'uk';
export type Dict = Record<Key, string>;

/** [код, название на своём языке, метка на кнопке, локаль по умолчанию]. Порядок — как в списке выбора. */
export const LANGS: [Lang, string, string, string][] = [
  ['en', 'English', 'EN', 'en-GB'],
  ['de', 'Deutsch', 'DE', 'de-DE'],
  ['es', 'Español', 'ES', 'es-ES'],
  ['fr', 'Français', 'FR', 'fr-FR'],
  ['it', 'Italiano', 'IT', 'it-IT'],
  ['nl', 'Nederlands', 'NL', 'nl-NL'],
  ['pl', 'Polski', 'PL', 'pl-PL'],
  ['pt', 'Português', 'PT', 'pt-PT'],
  ['ro', 'Română', 'RO', 'ro-RO'],
  ['cs', 'Čeština', 'CS', 'cs-CZ'],
  ['tr', 'Türkçe', 'TR', 'tr-TR'],
  ['ru', 'Русский', 'RU', 'ru-RU'],
  ['uk', 'Українська', 'UK', 'uk-UA'],
];
export const LNAME = Object.fromEntries(LANGS.map((l) => [l[0], l[1]])) as Record<Lang, string>;
export const isLang = (x: unknown): x is Lang => LANGS.some((l) => l[0] === x);

const DICT: Partial<Record<Lang, Partial<Dict>>> = { en };
/** Словари других языков подгружает load.ts (его нет в service worker: там тексты берутся из notePack). */
export function addDict(l: Lang, d: Partial<Dict>) { DICT[l] = d; }
export const langLoaded = (l: Lang) => !!DICT[l];

/** Язык устройства: первый из языков браузера, который есть в приложении; белорусский и казахский — русский, молдавский — румынский; иначе английский. */
export function browserLang(): Lang {
  const l = navigator.languages?.length ? navigator.languages : [navigator.language || 'en'];
  for (const x of l) {
    const c = String(x).toLowerCase().split(/[-_]/)[0];
    if (isLang(c)) return c;
    if (c === 'be' || c === 'kk') return 'ru';
    if (c === 'mo') return 'ro'; // старый код молдавского
  }
  return 'en';
}

/** Локаль для дат и чисел: язык браузера с регионом, если совпадает (en-US, pt-BR, de-AT), иначе локаль языка по умолчанию. */
export function localeOf(lang: Lang): string {
  const l = typeof navigator === 'undefined' ? [] : navigator.languages?.length ? navigator.languages : [navigator.language || ''];
  for (const x of l) if (String(x).toLowerCase().split(/[-_]/)[0] === lang && /[-_]/.test(String(x))) return String(x).replace('_', '-');
  return LANGS.find((x) => x[0] === lang)?.[3] || 'en-GB';
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Строки для уведомлений из фона (service worker не загружает словари): сохраняются при смене языка. */
export const NOTE_KEYS: Key[] = ['never', 'nt_bkB', 'nt_bkT', 'nt_dayT', 'nt_depB', 'nt_depT', 'nt_soonT', 'hU', 'mU'];
export interface NotePack { lang: Lang; currency: string; dict: Partial<Dict> }
export function notePack(lang: Lang, currency: string): NotePack {
  const d = DICT[lang] || {};
  const out: Partial<Dict> = {};
  for (const k of Object.keys(en) as Key[]) if (NOTE_KEYS.includes(k) || k.startsWith('ty_')) { const v = d[k]; if (v) out[k] = v; }
  return { lang, currency, dict: out };
}

export function makeI18n(lang: Lang, currency = 'EUR', dict?: Partial<Dict>) {
  const D = dict || DICT[lang] || {};
  const loc = localeOf(lang);
  const t = (k: Key, v?: Record<string, string | number>) => {
    let s: string = D[k] ?? en[k] ?? k;
    if (v) for (const x in v) s = s.split('{' + x + '}').join(String(v[x]));
    return s;
  };
  const pr = new Intl.PluralRules(loc);
  const forms = PLR[lang] || PLR.en;
  const plural = (n: number, k: PluralKey) => {
    const r = pr.select(n), f = forms[k];
    return n + ' ' + (r === 'one' ? f[0] : r === 'few' || r === 'two' ? f[1] : f[2]);
  };
  let nf: Intl.NumberFormat;
  try {
    nf = new Intl.NumberFormat(loc, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 0, maximumFractionDigits: 2 });
  } catch {
    nf = new Intl.NumberFormat(loc, { style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 2 });
  }
  const money = (n: unknown) => nf.format(+(n as number) || 0);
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
    if (h) o.push(h + ' ' + t('hU'));
    if (mm) o.push(mm + ' ' + t('mU'));
    return o.join(' ');
  };
  const endLabel = (b: Parameters<typeof endD>[0]) => ddmm(pd(endD(b)));
  return { lang, loc, currency, t, plural, money, fmt, fmtLong, fmtMid, fmtDay, wdS, monthName, monthShort, dur, endLabel };
}

export type I18n = ReturnType<typeof makeI18n>;
export type { Key };
