import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from '../components/Icon';
import { conflicts, depMissing, endD, multi, newId, span, venueOf } from '../lib/booking';
import { addD, ddmm, isYmd, mins, monday, pad, pd, ymd } from '../lib/dates';
import { prefs } from '../lib/prefs';
import { shrink } from '../lib/image';
import { EZ, flash, motion, shake } from '../lib/motion';
import { PAY_METHODS, TYPES, type Booking, type PayMethod, type Status } from '../lib/types';
import { paySum } from '../lib/pay';
import type { Heard } from '../lib/voice';
import { VoiceFill } from '../components/VoiceFill';
import { Fold } from '../components/Fold';

type F = { [K in Exclude<keyof Booking, 'payments'>]: string };
/** Поля формы — строки. Оплаты (список) живут отдельно. */
const toF = (b: Booking): F => Object.fromEntries(Object.entries(b).filter(([k]) => k !== 'payments').map(([k, v]) => [k, String(v ?? '')])) as F;
type PRow = { id: string; date: string; amount: string; method: PayMethod };

/** Новая бронь, правка или копия. Сразу показывает, свободно ли помещение. */
/** fromWait — бронь из листа ожидания: поля клиента подставляются, после сохранения запись из очереди убирается. */
export function BookingForm({ id, date, copyOf, startT, fromWait }: { id?: string; date?: string; copyOf?: string; startT?: string; fromWait?: string }) {
  const app = useApp();
  const { t, money, fmtMid, dur } = useI18n();
  const { data, R } = app;
  const active = data.venues.filter((v) => v.on);
  const ex = id ? data.bookings.find((x) => x.id === id) : undefined;

  const [f, setF] = useState<F>(() => {
    const src = copyOf ? data.bookings.find((x) => x.id === copyOf) : undefined;
    const w = fromWait ? data.waits?.find((x) => x.id === fromWait) : undefined;
    const defV = w?.venue && venueOf(data.venues, w.venue).on ? w.venue
      : app.sel.size === 1 && venueOf(data.venues, [...app.sel][0]).on ? [...app.sel][0] : active[0]?.id || '';
    const ls = { start: '11:00', end: '11:00', days: 1, ...prefs.json<{ start?: string; end?: string; days?: number }>('lastSlot', {}) };
    const d0 = date || app.selD, em = startT ? mins(startT) + 240 : 0;
    if (ex) return toF({ ...ex, endDate: endD(ex) });
    if (src) return toF({ ...src, endDate: endD(src), id: '', status: 'pending', paid: '', receipt: '' });
    return toF({
      id: '', venue: defV, date: d0, start: startT || ls.start,
      endDate: ymd(addD(pd(d0), startT ? (em >= 1440 ? 1 : 0) : ls.days)),
      end: startT ? pad(Math.floor((em % 1440) / 60)) + ':' + pad(em % 60) : ls.end,
      client: w?.client || '', phone: w?.phone || '', guests: w?.guests ?? '', type: 'birthday', title: '', total: '', deposit: '', paid: '', status: 'pending', note: w?.note || '', receipt: '',
    });
  });
  // Оплаты. У старой брони — одна сумма без даты: показываем её строкой (дата — когда бронь меняли), но сохраняем
  // в новом виде, только если пользователь трогал оплаты; иначе бронь остаётся как была.
  const legacy = !!ex && !ex.payments?.length && +ex.paid > 0;
  const [pays, setPays] = useState<PRow[]>(() =>
    ex?.payments?.length ? ex.payments.map((p) => ({ ...p, amount: String(p.amount) }))
      : legacy ? [{ id: newId('p'), date: ex!.updatedAt ? ymd(new Date(ex!.updatedAt)) : app.today, amount: String(ex!.paid), method: 'other' }] : []);
  const [touched, setTouched] = useState(false);
  const editPays = (fn: (p: PRow[]) => PRow[]) => { setTouched(true); setPays(fn); };
  const goodPays = pays.filter((p) => isYmd(p.date) && +p.amount > 0).map((p) => ({ id: p.id, date: p.date, amount: Math.round(+p.amount * 100) / 100, method: p.method }));
  const keepLegacy = legacy && !touched;
  const paidNow: Booking['paid'] = keepLegacy ? ex!.paid : goodPays.length ? paySum(goodPays) : '';
  const [err, setErr] = useState('');
  const [payErr, setPayErr] = useState(0); // ошибка в оплатах — раздел раскрывается сам
  const alertRef = useRef<HTMLDivElement>(null);
  const errRef = useRef<HTMLParagraphElement>(null);
  const hadAlert = useRef(false);
  useEffect(() => setErr(''), [f, pays]);

  const num = (s: string) => (s.trim() === '' ? '' : Math.max(0, +s || 0));
  const b: Booking = {
    ...(f as unknown as Booking),
    start: f.start || '00:00', end: f.end || '00:00',
    guests: num(f.guests), total: num(f.total), deposit: num(f.deposit), paid: paidNow, status: f.status as Status,
    client: f.client.trim(), phone: f.phone.trim(), title: f.title.trim(), note: f.note.trim(),
    ...(keepLegacy || !goodPays.length ? {} : { payments: goodPays }),
  };
  // Подтверждает бронь сам пользователь переключателем — сразу или после задатка, как у него принято.
  const noDep = depMissing(b);
  const depDue = +b.deposit > 0 && +b.paid < +b.deposit ? Math.round((+b.deposit - +b.paid) * 100) / 100 : 0;
  const rest = +b.total > +b.paid ? Math.round((+b.total - (+b.paid || 0)) * 100) / 100 : 0;
  const addPay = (amount: number | '') => {
    const method = (prefs.get('payMethod') as PayMethod) || 'cash';
    editPays((p) => [...p, { id: newId('p'), date: app.today, amount: amount === '' ? '' : String(amount), method: PAY_METHODS.includes(method) ? method : 'cash' }]);
    setTimeout(() => document.querySelector<HTMLInputElement>('#f-pays .payrows .payrow:last-child [data-p=amount]')?.focus(), 0);
  };
  const setPay = (id: string, k: 'date' | 'amount' | 'method', v: string) => {
    if (k === 'method') prefs.set('payMethod', v);
    editPays((p) => p.map((x) => (x.id === id ? { ...x, [k]: v } : x)));
  };
  const v = venueOf(data.venues, b.venue);
  const ok2 = isYmd(b.date) && isYmd(b.endDate), valid = ok2 && span(b)[1] > span(b)[0];
  const others = app.ext.length ? [...data.bookings, ...app.ext] : data.bookings; // и брони с других площадок (iCal)
  const c = useMemo(() => (valid ? conflicts(b, others) : []), [valid, b.venue, b.date, b.endDate, b.start, b.end, b.status, others]); // eslint-disable-line react-hooks/exhaustive-deps
  const free = c.length ? active.filter((x) => x.id !== b.venue && !conflicts({ ...b, venue: x.id }, others).length) : [];

  useLayoutEffect(() => {
    if (c.length && !hadAlert.current && motion())
      alertRef.current?.animate([{ opacity: 0, transform: 'translateY(-14px) scale(.97)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EZ });
    hadAlert.current = c.length > 0;
  }, [c.length]);

  const set = (k: keyof F, val: string) => setF((p) => ({ ...p, [k]: val }));
  const setDate = (val: string) => setF((p) => {
    const n = { ...p, date: val };
    if (isYmd(val) && isYmd(p.date) && isYmd(p.endDate)) {
      const diff = Math.round((+pd(p.endDate) - +pd(p.date)) / 864e5);
      n.endDate = ymd(addD(pd(val), diff));
    }
    return n;
  });
  /** Конец раньше начала в тот же день — значит, на следующий день. */
  const setTime = (k: 'start' | 'end', val: string) => setF((p) => {
    const n = { ...p, [k]: val };
    if (isYmd(n.date) && n.endDate === n.date && mins(n.end || '0:0') <= mins(n.start || '0:0')) n.endDate = ymd(addD(pd(n.date), 1));
    return n;
  });

  /** Голосовая бронь: подставляем найденные поля, остальное не трогаем. */
  const fill = (h: Heard) => {
    setF((p) => {
      const n = { ...p };
      for (const k of ['client', 'phone', 'guests', 'total', 'deposit', 'type'] as const) if (h[k]) n[k] = h[k]!;
      if (h.venue && active.some((x) => x.id === h.venue)) n.venue = h.venue;
      if (h.date || h.start || h.end) {
        if (h.date) n.date = h.date;
        if (h.start) n.start = h.start;
        if (h.end) n.end = h.end;
        else if (h.start) { const em = mins(h.start) + 240; n.end = pad(Math.floor((em % 1440) / 60)) + ':' + pad(em % 60); }
        if (isYmd(n.date)) n.endDate = ymd(addD(pd(n.date), mins(n.end || '0:0') <= mins(n.start || '0:0') ? 1 : 0));
      }
      return n;
    });
    const ids: Record<string, string> = { date: 'f-date', start: 'f-start', end: 'f-end', client: 'f-client', phone: 'f-phone', guests: 'f-guests', total: 'f-total', deposit: 'f-deposit', type: document.getElementById('f-type') ? 'f-type' : 'f-ev' };
    setTimeout(() => {
      for (const k of Object.keys(h)) {
        const el = k === 'venue' ? document.querySelector(`.vp[data-vid="${CSS.escape(h.venue!)}"] > span`) : document.getElementById(ids[k] || '');
        if (el) { el.classList.remove('vo-hit'); void (el as HTMLElement).offsetWidth; el.classList.add('vo-hit'); }
      }
    }, 0);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    let m = '';
    if (!isYmd(b.date) || b.date < R.minD || b.date > R.maxD) m = t('outOfRange');
    else if (!isYmd(b.endDate) || b.endDate > R.maxD || span(b)[1] <= span(b)[0]) m = t('endBefore');
    else if (!b.client) m = t('needName');
    else if (pays.some((p) => +p.amount > 0 && !isYmd(p.date))) m = t('payNeedDate');
    else if (c.length) {
      document.getElementById('sheet')?.scrollTo({ top: 0, behavior: motion() ? 'smooth' : 'auto' });
      shake(alertRef.current);
      return;
    }
    if (m === t('payNeedDate')) setPayErr((n) => n + 1);
    if (m) { setErr(m); setTimeout(() => errRef.current?.scrollIntoView({ block: 'center' }), 0); return; }
    const nb: Booking = { ...b, id: b.id || newId('b') };
    if (!b.id) prefs.set('lastSlot', JSON.stringify({ start: nb.start, end: nb.end, days: Math.round((+pd(nb.endDate) - +pd(nb.date)) / 864e5) }));
    app.saveBooking(nb).then(() => {
      if (fromWait && !b.id) app.removeWait(fromWait).catch(() => {});
      const d = pd(nb.date);
      app.setCur(d.getFullYear() * 12 + d.getMonth());
      app.setWk(monday(d));
      app.setSelD(nb.date);
      app.closeSheet();
      if (app.view !== 'cal') app.go('cal');
      app.toast(t('saved'));
      setTimeout(() => flash(nb.id, nb.date), 300);
    }, (e) => { if ((e as Error)?.message !== 'noRights') app.toast(t('noSave')); });
  };

  const pickV = (vid: string) => {
    set('venue', vid);
    const l = document.querySelector(`.vp[data-vid="${CSS.escape(vid)}"]`);
    if (l && motion()) l.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }], { duration: 400, easing: EZ });
  };

  return (
    <>
      <h2>{t(ex ? 'editBooking' : 'newBooking')}</h2>
      <div className="alert" id="f-alert" role="alert" hidden={!c.length} ref={alertRef}>
        {c.length > 0 && (
          <>
            <b><Icon n="clock" />{t('busyAlert', { v: v.name })}</b>
            {c.map((x) => <span key={x.id}>{fmtMid(pd(x.date))} {x.start} – {multi(x) ? ddmm(pd(endD(x))) + ' ' : ''}{x.end} · {x.client}{x.status === 'pending' && depMissing(x) ? <em className="nodep"> · {t('depositNo')}</em> : null}</span>)}
            {free.length > 0 && (
              <div className="alts"><small>{t('freeAlt')}</small>
                {free.map((x) => <button type="button" key={x.id} style={{ '--c': x.color } as CSSProperties} onClick={() => pickV(x.id)}>{x.name}</button>)}
              </div>
            )}
          </>
        )}
      </div>
      <form id="bf" noValidate onSubmit={submit}>
        {!ex && <VoiceFill onFill={fill} />}
        <h3 className="sec set-g">{t('fm_when')}</h3>
        <div className="fld"><span>{t('venue')}</span>
          <div className="vpick">
            {data.venues.filter((x) => x.on || x.id === b.venue).map((x) => {
              const busy = valid && conflicts({ ...b, venue: x.id }, others).length > 0;
              return (
                <label key={x.id} className={'vp' + (busy ? ' busy' : valid ? ' free' : '')} data-vid={x.id} style={{ '--c': x.color } as CSSProperties}>
                  <input type="radio" name="f-venue" value={x.id} checked={x.id === b.venue} onChange={() => set('venue', x.id)} />
                  <span><Icon n={x.icon || 'venues'} /><b>{x.name}</b><small>{t('upTo', { n: x.cap })}</small><em>{valid ? t(busy ? 'busyS' : 'freeS') : ''}</em></span>
                </label>
              );
            })}
          </div>
        </div>
        <div className="fld"><span>{t('startL')}</span><div className="row2">
          <input type="date" id="f-date" aria-label={t('start')} value={f.date} min={R.minD} max={R.maxD} required onChange={(e) => setDate(e.target.value)} />
          <input type="time" id="f-start" aria-label={t('start')} value={f.start} step={900} onChange={(e) => setTime('start', e.target.value)} />
        </div></div>
        <div className="fld"><span>{t('endL')}</span><div className="row2">
          <input type="date" id="f-edate" aria-label={t('end')} value={f.endDate} min={R.minD} max={R.maxD} required onChange={(e) => set('endDate', e.target.value)} />
          <input type="time" id="f-end" aria-label={t('end')} value={f.end} step={900} onChange={(e) => setTime('end', e.target.value)} />
        </div></div>
        <p className="hint" id="f-night">{valid ? `${t('duration')}: ${dur(b)}` + (multi(b) ? ` · ${t('until')} ${fmtMid(pd(b.endDate))}, ${b.end}` : '') : ''}</p>
        <h3 className="sec set-g">{t('fm_client')}</h3>
        <label className="fld"><span>{t('name')}</span><input id="f-client" value={f.client} autoComplete="off" onChange={(e) => set('client', e.target.value)} /></label>
        <div className="row2">
          <label className="fld"><span>{t('phone')}</span><input id="f-phone" type="tel" inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></label>
          <label className="fld"><span>{t('guests')}</span><input id="f-guests" type="number" min={0} inputMode="numeric" value={f.guests} onChange={(e) => set('guests', e.target.value)} /></label>
        </div>
        <p className="hint" id="f-cap" style={{ color: 'var(--warn)' }}>{+b.guests > v.cap ? t('capWarn', { n: v.cap }) : ''}</p>
        <Fold id="f-ev" icon="star" title={t('fm_event')} sub={t(('ty_' + f.type) as 'ty_other') + (f.title.trim() ? ' · ' + f.title.trim() : '')}>
        <label className="fld"><span>{t('type')}</span>
          <select id="f-type" value={f.type} onChange={(e) => set('type', e.target.value)}>
            {TYPES.map((k) => <option key={k} value={k}>{t(('ty_' + k) as 'ty_other')}</option>)}
          </select>
        </label>
        <label className="fld"><span>{t('title')}</span><input id="f-title" value={f.title} placeholder={t('titlePh')} onChange={(e) => set('title', e.target.value)} /></label>
        </Fold>
        <h3 className="sec set-g">{t('fm_money')}</h3>
        <div className="row2">
          {(['total', 'deposit'] as const).map((k) => (
            <label className="fld" key={k}><span>{t(k)}</span><input id={'f-' + k} type="number" min={0} inputMode="decimal" value={f[k]} onChange={(e) => set(k, e.target.value)} /></label>
          ))}
        </div>
        <Fold id="f-payf" icon="list" force={payErr} title={t('payments') + (f.receipt ? ' · ' + t('receipt').toLowerCase() : '')}
          sub={goodPays.length || keepLegacy ? t('fm_paysN', { n: keepLegacy ? 1 : goodPays.length, s: money(b.paid) }) : t('fm_paysS')}>
        <div className="fld"><span>{t('payments')}</span>
          <div className="pays" id="f-pays">
            <div className="payrows">
            {pays.map((p) => (
              <div className="payrow" key={p.id}>
                <input type="date" data-p="date" aria-label={t('payDate')} value={p.date} max={R.maxD} onChange={(e) => setPay(p.id, 'date', e.target.value)} />
                <input type="number" data-p="amount" aria-label={t('payAmount')} placeholder={t('payAmount')} min={0} inputMode="decimal" value={p.amount} onChange={(e) => setPay(p.id, 'amount', e.target.value)} />
                <select data-p="method" aria-label={t('payMethod')} value={p.method} onChange={(e) => setPay(p.id, 'method', e.target.value)}>
                  {PAY_METHODS.map((x) => <option key={x} value={x}>{t(('pm_' + x) as 'pm_cash')}</option>)}
                </select>
                <button type="button" className="ib" data-p="del" aria-label={t('payDel')} onClick={() => editPays((l) => l.filter((x) => x.id !== p.id))}><Icon n="x" /></button>
              </div>
            ))}
            </div>
            {legacy && !touched && <p className="hint">{t('payLegacy')}</p>}
            <div className="payadd">
              <button type="button" className="chipb" id="f-pay-add" onClick={() => addPay('')}><Icon n="plus" />{t('payAdd')}</button>
              {depDue > 0 && <button type="button" className="chipb" id="f-pay-dep" onClick={() => addPay(depDue)}>{t('payDep', { s: money(depDue) })}</button>}
              {rest > 0 && rest !== depDue && <button type="button" className="chipb" id="f-pay-rest" onClick={() => addPay(rest)}>{t('payRest', { s: money(rest) })}</button>}
            </div>
          </div>
        </div>
        <label className="fld"><span>{t('receipt')}</span>
          <input id="f-rc" type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0]; shrink(file, 1000).then((u) => u && set('receipt', u)); }} />
        </label>
        <div id="f-rcp">{/^data:image\//.test(f.receipt) && <img className="bigimg" src={f.receipt} alt="" />}</div>
        </Fold>
        <div className="bal" hidden={!(+b.total > 0) && !(+b.paid > 0)}><span>{t('paid')}: <span id="f-paid">{money(b.paid)}</span> · {t('balance')}</span><b id="f-bal">{money(Math.max(0, (+b.total || 0) - (+b.paid || 0)))}</b></div>
        {f.status === 'cancelled'
          ? <p className="hint" id="f-cancelled">{t('cancelledHint')}</p>
          : <ConfirmSwitch on={f.status === 'confirmed'} noDep={noDep} onChange={(v) => set('status', v ? 'confirmed' : 'pending')} id="f-conf" />}
        <Fold id="f-notef" icon="edit" title={t('note')} sub={f.note.trim() ? f.note.trim().slice(0, 60) + (f.note.trim().length > 60 ? '…' : '') : t('fm_noteS')}>
        <label className="fld"><span>{t('note')}</span><textarea id="f-note" value={f.note} onChange={(e) => set('note', e.target.value)} /></label>
        </Fold>
        <p className="err" id="f-err" role="alert" ref={errRef}>{ok2 && !valid ? t('endBefore') : err}</p>
        <div className="acts">
          <button type="button" className="btn ghost" onClick={() => app.sheetBack()}>{t('cancel')}</button>
          <button className="btn pri" type="submit">{t('save')}</button>
        </div>
      </form>
    </>
  );
}

/** Переключатель «Бронь подтверждена»: пользователь сам решает, когда подтверждать — сразу или после задатка. */
export function ConfirmSwitch({ on, noDep, onChange, id }: { on: boolean; noDep: boolean; onChange: (v: boolean) => void; id: string }) {
  const { t } = useI18n();
  return (
    <label className={'cfm' + (on ? ' on' : '')} id={id}>
      <span><b>{t('confToggle')}</b><small>{t(on ? 'confOn' : noDep ? 'confOffDep' : 'confOff')}</small></span>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <i aria-hidden="true" />
    </label>
  );
}
