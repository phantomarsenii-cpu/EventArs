import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from './Icon';
import { Fold } from './Fold';
import { prefs } from '../lib/prefs';
import { pd } from '../lib/dates';
import { asciiName, download, printAs } from '../lib/print';
import { salesCsv, salesOf, type SaleRow, type SalesMode } from '../lib/sales';

/**
 * Окно «Учёт продаж» за месяц или квартал: предпросмотр, имя для шапки, «Сохранить PDF / печать» и файл для Excel.
 * Документ на языке интерфейса. Печатается сам лист (#print-doc), остальное приложение на печати скрыто.
 */
export function SalesSheet({ y, m }: { y: number; m: number }) {
  const app = useApp();
  const { t, fmt, monthName, loc, currency } = useI18n();
  // продавец запоминается отдельно для каждой компании; первый раз — сначала вопрос «кто продавец»
  const key = 'repName.' + (app.company?.id || 'local');
  const saved = prefs.get(key) || '';
  const [name, setName] = useState(saved);
  const [draft, setDraft] = useState(() => saved || app.company?.name || app.auth?.name || '');
  const [step, setStep] = useState<'who' | 'doc'>(saved ? 'doc' : 'who');
  const [mode, setModeS] = useState<SalesMode>(() => (prefs.get('repMode') === 'pay' ? 'pay' : 'event'));
  const setMode = (v: SalesMode) => { setModeS(v); prefs.set('repMode', v); };
  // период: месяц или квартал, в котором этот месяц — выбирает пользователь, выбор запоминается
  const [per, setPerS] = useState<'m' | 'q'>(() => (prefs.get('repPer') === 'q' ? 'q' : 'm'));
  const setPer = (v: 'm' | 'q') => { setPerS(v); prefs.set('repPer', v); };
  const q = Math.floor(m / 3), m0 = per === 'q' ? q * 3 : m;
  const s = useMemo(() => salesOf(app.data.bookings, y, m0, undefined, mode, per === 'q' ? 3 : 1), [app.data.bookings, y, m0, mode, per]);
  const period = per === 'q' ? t('rep_q', { q: q + 1, r: ['I', 'II', 'III', 'IV'][q], y }) : `${monthName(y, m)} ${y}`;
  const tag = per === 'q' ? `${y}-Q${q + 1}` : `${y}-${String(m + 1).padStart(2, '0')}`;
  const nf = useMemo(() => {
    try { return new Intl.NumberFormat(loc, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
    catch { return new Intl.NumberFormat(loc, { style: 'currency', currency, minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  }, [loc, currency]);
  const plain = useMemo(() => new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }), [loc]);
  const money = (v: number) => nf.format(v);
  const date = (d: string) => fmt(pd(d), { day: '2-digit', month: '2-digit', year: 'numeric' });
  const venue = (id: string) => app.data.venues.find((v) => v.id === id)?.name || '—';
  const tyName = (r: SaleRow) => t(('ty_' + r.b.type) as 'ty_other') || t('ty_other');
  const desc = (r: SaleRow) => r.pay
    ? t('rep_payDesc', { v: venue(r.b.venue), t: tyName(r), d: date(r.b.date), m: t(('pm_' + r.pay.method) as 'pm_cash') }) + (r.pay.legacy ? ' · ' + t('rep_noDate') : '')
    : r.kept ? t('rep_kept', { v: venue(r.b.venue) }) : t('rep_rent', { v: venue(r.b.venue), t: tyName(r) });
  const file = `${t('rep_sheet')} ${tag}`;
  // предпросмотр: лист шириной 600px уменьшается под ширину окна целиком
  const prev = useRef<HTMLDivElement>(null);
  const [z, setZ] = useState(0.5);
  useEffect(() => {
    const el = prev.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setZ(Math.min(1, (el.clientWidth - 24) / 600)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [step]);
  const confirmWho = () => { const v = draft.trim(); if (!v) return; setName(v); prefs.set(key, v); setStep('doc'); };

  const print = () => printAs(file); // так назовётся PDF
  const csv = () => {
    const body = salesCsv(s, [t('rep_lp'), t('rep_date'), t('rep_value'), t('rep_cum'), t('rep_desc')], date, desc, (v) => plain.format(v), t('rep_total'));
    download(`${asciiName(t('rep_sheet'), 'EventArs sales')}-${tag}.csv`, body, 'text/csv;charset=utf-8');
  };

  const doc = (
    <div className="rep-doc">
      <h1>{t('rep_title', { p: period })}</h1>
      <p className="rep-who">{t('rep_name')}: {name.trim() || '..............................'}</p>
      <p className="rep-gen">{t(mode === 'pay' ? 'rep_basisPay' : 'rep_basisEv')}</p>
      <p className="rep-gen">{t('rep_gen', { d: fmt(new Date(), { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) })}</p>
      <div className="rep-bar">{t('rep_list')}</div>
      <table>
        <thead><tr><th>{t('rep_lp')}</th><th>{t('rep_date')}</th><th className="n">{t('rep_value')}</th><th className="n">{t('rep_cum')}</th><th>{t('rep_desc')}</th></tr></thead>
        <tbody>
          {s.rows.map((r, i) => (
            <tr key={r.b.id}><td>{i + 1}</td><td>{date(r.date)}</td><td className="n">{money(r.amount)}</td><td className="n">{money(r.cum)}</td><td className="d">{desc(r)}</td></tr>
          ))}
          {!s.rows.length && <tr><td colSpan={5} className="d">{t('rep_empty')}</td></tr>}
        </tbody>
        <tfoot><tr><td colSpan={2}>{t('rep_total')}</td><td colSpan={3} className="n">{money(s.total)}</td></tr></tfoot>
      </table>
      {s.later.n > 0 && <p className="rep-foot">{t(mode === 'pay' ? 'rep_laterPay' : 'rep_later', { n: s.later.n, s: money(s.later.sum) })}</p>}
      <p className="rep-foot">{t('rep_foot')}</p>
    </div>
  );

  if (step === 'who') return (
    <form id="rep" onSubmit={(e) => { e.preventDefault(); confirmWho(); }}>
      <h2>{t('rep_sheet')}</h2>
      <p className="acc-note">{t('rep_whoInfo')}</p>
      <label className="fld"><span>{t('rep_name')}</span>
        <input id="rep-name" value={draft} maxLength={120} autoComplete="organization" autoFocus placeholder={t('rep_namePh')} onChange={(e) => setDraft(e.target.value)} />
      </label>
      <button className="btn pri" id="rep-next" type="submit" disabled={!draft.trim()}>{t('rep_next')}<Icon n="r" /></button>
    </form>
  );

  // сверху — итог и период (меняют чаще всего); продавец и «что считать продажей» задаются один раз — свёрнуты
  return (
    <div id="rep">
      <h2>{t('rep_sheet')}</h2>
      <p className="acc-note">{t('rep_info')}</p>
      <div className="seg rep-per" role="radiogroup" aria-label={t('rep_per')}>
        {(['m', 'q'] as const).map((k) => (
          <label key={k}><input type="radio" name="rep-per" data-per={k} checked={per === k} onChange={() => setPer(k)} /><span>{t(k === 'q' ? 'rep_quarter' : 'rep_month')}</span></label>
        ))}
      </div>
      <div className="kpi rep-kpi">
        <small>{period}</small>
        <b id="rep-total">{money(s.total)}</b>
        <small id="rep-count">{t('rep_count', { n: s.rows.length })}</small>
      </div>
      <Fold id="rep-set" icon="settings" title={t('rep_set')} sub={<>{name} · {t(mode === 'pay' ? 'rep_byPay' : 'rep_byEvent')}</>}>
        <button className="li" id="rep-change" onClick={() => { setDraft(name); setStep('who'); }}>
          <span className="av"><Icon n="user" /></span>
          <span style={{ minWidth: 0 }}><small>{t('rep_name')}</small><b id="rep-who">{name}</b></span>
          <Icon n="edit" />
        </button>
        <h4 className="acc-h">{t('rep_mode')}</h4>
        <div className="seg rep-mode" role="radiogroup" aria-label={t('rep_mode')}>
          {(['event', 'pay'] as const).map((k) => (
            <label key={k}><input type="radio" name="rep-mode" data-mode={k} checked={mode === k} onChange={() => setMode(k)} /><span>{t(k === 'pay' ? 'rep_byPay' : 'rep_byEvent')}</span></label>
          ))}
        </div>
        <p className="acc-note">{t(mode === 'pay' ? 'rep_hintPay' : 'rep_hintEv')}</p>
      </Fold>
      <h3 className="sec set-g">{t('rep_prevT')}</h3>
      <div className="rep-prev" ref={prev} aria-hidden="true" style={{ '--z': z } as CSSProperties}>{doc}</div>
      <h3 className="sec set-g">{t('rep_save')}</h3>
      <button className="btn pri full" id="rep-pdf" onClick={print}><Icon n="clip" />{t('rep_pdf')}</button>
      <button className="li" id="rep-csv" style={{ marginTop: 10 }} onClick={csv}>
        <span className="av"><Icon n="ext" /></span>
        <span style={{ minWidth: 0 }}><b>{t('rep_csv')}</b><small>{t('rep_csvS')}</small></span>
        <Icon n="r" />
      </button>
      <p className="set-foot">{t('rep_pdfHint')}</p>
      {createPortal(<div id="print-doc">{doc}</div>, document.body)}
    </div>
  );
}
