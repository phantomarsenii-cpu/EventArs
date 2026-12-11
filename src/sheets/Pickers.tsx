import { useMemo, useState } from 'react';
import { useApp } from '../state';
import { LANGS, LNAME, browserLang, useI18n } from '../i18n';
import { allCurrencies, autoCurrency, currencyName, currencySymbol, POPULAR } from '../lib/currency';
import { Icon } from '../components/Icon';

/** Строка выбора: метка слева, название и подпись, галочка у выбранного. */
function Row({ id, mark, title, sub, on, pick }: { id: string; mark: string; title: string; sub?: string; on: boolean; pick: () => void }) {
  return (
    <button className={'li pk' + (on ? ' on' : '')} data-pick={id} aria-pressed={on} onClick={pick}>
      <span className="av pk-m">{mark}</span>
      <span><b>{title}</b>{sub && <small>{sub}</small>}</span>
      {on ? <Icon n="check" className="pk-ck" /> : <span />}
    </button>
  );
}

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Название языка на другом языке («uk» по-немецки — «Ukrainisch»). Без Intl.DisplayNames — пусто. */
function langName(code: string, locale: string): string {
  try { return new Intl.DisplayNames([locale], { type: 'language' }).of(code) || ''; } catch { return ''; }
}

/** Выбор языка интерфейса: поиск и список, «Автоматически» — первым. */
export function LangSheet() {
  const app = useApp();
  const { t, loc } = useI18n();
  const [q, setQ] = useState('');
  const pick = (v: 'auto' | (typeof LANGS)[number][0]) => { app.setLang(v); app.closeSheet(); };
  // Как в iOS: родное название и под ним — на текущем языке. Ищем по обоим и по-английски.
  const all = useMemo(() => LANGS.map(([k, nm, c]) => ({ k, nm, c, here: langName(k, loc), en: langName(k, 'en') })), [loc]);
  const n = norm(q.trim());
  const list = all.filter((x) => !n || [x.nm, x.here, x.en, x.k].some((s) => norm(s).includes(n)));
  return (
    <>
      <h2>{t('langTitle')}</h2>
      {LANGS.length > 8 && <input className="srch" id="pk-q" type="search" autoComplete="off" placeholder={t('lang_search')} value={q} onChange={(e) => setQ(e.target.value)} />}
      {!n && <Row id="auto" mark="A" title={t('auto')} sub={t('autoNote', { l: LNAME[browserLang()] })} on={app.langPref === 'auto'} pick={() => pick('auto')} />}
      {list.map((x) => <Row key={x.k} id={x.k} mark={x.c} title={x.nm} sub={norm(x.here) !== norm(x.nm) ? cap(x.here) : undefined} on={app.langPref === x.k} pick={() => pick(x.k)} />)}
      {!list.length && <p className="empty">{t('nothingFound')}</p>}
    </>
  );
}

/** Выбор валюты компании: «По региону», популярные, все. Поиск по названию (на языке интерфейса и по-английски) и коду. */
export function CurrencySheet() {
  const app = useApp();
  const { t, loc } = useI18n();
  const [q, setQ] = useState('');
  const all = useMemo(() => allCurrencies().map((c) => ({ c, nm: currencyName(c, loc), en: currencyName(c, 'en'), sym: currencySymbol(c, loc) })), [loc]);
  const auto = autoCurrency();
  const cur = app.companyCurrency;
  const pick = async (c: string | null) => {
    app.closeSheet();
    if (c === cur) return;
    const ok = await app.setCurrency(c);
    app.toast(t(ok ? 'cur_saved' : 'tm_err'));
  };
  const n = norm(q.trim());
  const hit = (x: (typeof all)[number]) => !n || norm(x.c).includes(n) || norm(x.nm).includes(n) || norm(x.en).includes(n) || x.sym.toLowerCase() === n;
  const pop = all.filter((x) => POPULAR.includes(x.c) && hit(x));
  const rest = all.filter((x) => !POPULAR.includes(x.c) && hit(x));
  const row = (x: (typeof all)[number]) => <Row key={x.c} id={x.c} mark={x.sym.length <= 3 ? x.sym : x.c} title={cap(x.nm)} sub={x.c} on={cur === x.c} pick={() => pick(x.c)} />;
  return (
    <>
      <h2>{t('cur_title')}</h2>
      <p className="empty" style={{ marginTop: -4 }}>{t('cur_info')}</p>
      <input className="srch" id="pk-q" type="search" autoComplete="off" placeholder={t('cur_search')} value={q} onChange={(e) => setQ(e.target.value)} />
      {!n && <Row id="auto" mark="A" title={t('auto')} sub={t('cur_autoNote', { c: auto + ' · ' + currencyName(auto, loc) })} on={!cur} pick={() => pick(null)} />}
      {!!pop.length && <h3 className="sec">{t('cur_popular')}</h3>}
      {pop.map(row)}
      {!!rest.length && <h3 className="sec">{t('cur_all')}</h3>}
      {rest.map(row)}
      {!pop.length && !rest.length && <p className="empty">{t('nothingFound')}</p>}
    </>
  );
}
