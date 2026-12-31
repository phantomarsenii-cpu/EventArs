// Загрузка словарей по требованию. Отдельно от core.ts, чтобы service worker не тянул все языки.
import { addDict, langLoaded, type Dict, type Lang } from './core';
import { en } from './en';

const LOAD: Record<Lang, () => Promise<Dict>> = {
  en: async () => en,
  de: () => import('./de').then((m) => m.de),
  es: () => import('./es').then((m) => m.es),
  fr: () => import('./fr').then((m) => m.fr),
  it: () => import('./it').then((m) => m.it),
  nl: () => import('./nl').then((m) => m.nl),
  pl: () => import('./pl').then((m) => m.pl),
  pt: () => import('./pt').then((m) => m.pt),
  ro: () => import('./ro').then((m) => m.ro),
  cs: () => import('./cs').then((m) => m.cs),
  tr: () => import('./tr').then((m) => m.tr),
  ru: () => import('./ru').then((m) => m.ru),
  uk: () => import('./uk').then((m) => m.uk),
};

/** Загрузить словарь языка (один раз). Без сети уже загруженное берётся из кэша приложения. */
export async function loadLang(l: Lang): Promise<void> {
  if (langLoaded(l)) return;
  try { addDict(l, await LOAD[l]()); } catch { /* не загрузился — пока английский */ }
}
