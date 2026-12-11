import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from '../components/Icon';
import { conflicts, endD, multi, newId, span, venueOf } from '../lib/booking';
import { addD, ddmm, isYmd, mins, monday, pad, pd, ymd } from '../lib/dates';
import { prefs } from '../lib/prefs';
import { shrink } from '../lib/image';
import { EZ, flash, motion, shake } from '../lib/motion';
import { TYPES, type Booking, type Status } from '../lib/types';

type F = { [K in keyof Booking]: string };
const toF = (b: Booking): F => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, String(v ?? '')])) as F;

/** Новая бронь, правка или копия. Сразу показывает, свободно ли помещение. */
export function BookingForm({ id, date, copyOf, startT }: { id?: string; date?: string; copyOf?: string; startT?: string }) {
  const app = useApp();
  const { t, money, fmtMid, dur } = useI18n();
  const { data, R } = app;
  const active = data.venues.filter((v) => v.on);
  const ex = id ? data.bookings.find((x) => x.id === id) : undefined;

  const [f, setF] = useState<F>(() => {
    const src = copyOf ? data.bookings.find((x) => x.id === copyOf) : undefined;
    const defV = app.sel.size === 1 && venueOf(data.venues, [...app.sel][0]).on ? [...app.sel][0] : active[0]?.id || '';
    const ls = { start: '11:00', end: '11:00', days: 1, ...prefs.json<{ start?: string; end?: string; days?: number }>('lastSlot', {}) };
    const d0 = date || app.selD, em = startT ? mins(startT) + 240 : 0;
    if (ex) return toF({ ...ex, endDate: endD(ex) });
    if (src) return toF({ ...src, endDate: endD(src), id: '', status: 'pending', paid: '', receipt: '' });
    return toF({
      id: '', venue: defV, date: d0, start: startT || ls.start,
      endDate: ymd(addD(pd(d0), startT ? (em >= 1440 ? 1 : 0) : ls.days)),
      end: startT ? pad(Math.floor((em % 1440) / 60)) + ':' + pad(em % 60) : ls.end,
      client: '', phone: '', guests: '', type: 'birthday', title: '', total: '', deposit: '', paid: '', status: 'pending', note: '', receipt: '',
    });
  });
  const [err, setErr] = useState('');
  const alertRef = useRef<HTMLDivElement>(null);
  const errRef = useRef<HTMLParagraphElement>(null);
  const hadAlert = useRef(false);
  useEffect(() => setErr(''), [f]);

  const num = (s: string) => (s.trim() === '' ? '' : Math.max(0, +s || 0));
  const b: Booking = {
    ...(f as unknown as Booking),
    start: f.start || '00:00', end: f.end || '00:00',
    guests: num(f.guests), total: num(f.total), deposit: num(f.deposit), paid: num(f.paid), status: f.status as Status,
    client: f.client.trim(), phone: f.phone.trim(), title: f.title.trim(), note: f.note.trim(),
  };
  const v = venueOf(data.venues, b.venue);
  const ok2 = isYmd(b.date) && isYmd(b.endDate), valid = ok2 && span(b)[1] > span(b)[0];
  const others = data.bookings;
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

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    let m = '';
    if (!isYmd(b.date) || b.date < R.minD || b.date > R.maxD) m = t('outOfRange');
    else if (!isYmd(b.endDate) || b.endDate > R.maxD || span(b)[1] <= span(b)[0]) m = t('endBefore');
    else if (!b.client) m = t('needName');
    else if (c.length) {
      document.getElementById('sheet')?.scrollTo({ top: 0, behavior: motion() ? 'smooth' : 'auto' });
      shake(alertRef.current);
      return;
    }
    if (m) { setErr(m); setTimeout(() => errRef.current?.scrollIntoView({ block: 'center' }), 0); return; }
    const nb: Booking = { ...b, id: b.id || newId('b') };
    if (!b.id) prefs.set('lastSlot', JSON.stringify({ start: nb.start, end: nb.end, days: Math.round((+pd(nb.endDate) - +pd(nb.date)) / 864e5) }));
    app.saveBooking(nb).then(() => {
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
            {c.map((x) => <span key={x.id}>{fmtMid(pd(x.date))} {x.start} – {multi(x) ? ddmm(pd(endD(x))) + ' ' : ''}{x.end} · {x.client}</span>)}
            {free.length > 0 && (
              <div className="alts"><small>{t('freeAlt')}</small>
                {free.map((x) => <button type="button" key={x.id} style={{ '--c': x.color } as CSSProperties} onClick={() => pickV(x.id)}>{x.name}</button>)}
              </div>
            )}
          </>
        )}
      </div>
      <form id="bf" noValidate onSubmit={submit}>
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
        <label className="fld"><span>{t('name')}</span><input id="f-client" value={f.client} autoComplete="off" onChange={(e) => set('client', e.target.value)} /></label>
        <div className="row2">
          <label className="fld"><span>{t('phone')}</span><input id="f-phone" type="tel" inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></label>
          <label className="fld"><span>{t('guests')}</span><input id="f-guests" type="number" min={0} inputMode="numeric" value={f.guests} onChange={(e) => set('guests', e.target.value)} /></label>
        </div>
        <p className="hint" id="f-cap" style={{ color: 'var(--warn)' }}>{+b.guests > v.cap ? t('capWarn', { n: v.cap }) : ''}</p>
        <label className="fld"><span>{t('type')}</span>
          <select id="f-type" value={f.type} onChange={(e) => set('type', e.target.value)}>
            {TYPES.map((k) => <option key={k} value={k}>{t(('ty_' + k) as 'ty_other')}</option>)}
          </select>
        </label>
        <label className="fld"><span>{t('title')}</span><input id="f-title" value={f.title} placeholder={t('titlePh')} onChange={(e) => set('title', e.target.value)} /></label>
        <div className="row3">
          {(['total', 'deposit', 'paid'] as const).map((k) => (
            <label className="fld" key={k}><span>{t(k)}</span><input id={'f-' + k} type="number" min={0} inputMode="decimal" value={f[k]} onChange={(e) => set(k, e.target.value)} /></label>
          ))}
        </div>
        <div className="bal"><span>{t('balance')}</span><b id="f-bal">{money(Math.max(0, (+b.total || 0) - (+b.paid || 0)))}</b></div>
        <div className="fld"><span>{t('status')}</span><div className="seg">
          {(['pending', 'confirmed', 'cancelled'] as const).map((s) => (
            <label key={s}><input type="radio" name="f-status" value={s} checked={f.status === s} onChange={() => set('status', s)}
              disabled={!!ex && !app.can.cancel && (s === 'cancelled') !== (ex.status === 'cancelled')} /><span>{t(s)}</span></label>
          ))}
        </div></div>
        <label className="fld"><span>{t('receipt')}</span>
          <input id="f-rc" type="file" accept="image/*" onChange={(e) => { const file = e.target.files?.[0]; shrink(file, 1000).then((u) => u && set('receipt', u)); }} />
        </label>
        <div id="f-rcp">{/^data:image\//.test(f.receipt) && <img className="bigimg" src={f.receipt} alt="" />}</div>
        <label className="fld"><span>{t('note')}</span><textarea id="f-note" value={f.note} onChange={(e) => set('note', e.target.value)} /></label>
        <p className="err" id="f-err" role="alert" ref={errRef}>{ok2 && !valid ? t('endBefore') : err}</p>
        <div className="acts">
          <button type="button" className="btn ghost" onClick={app.closeSheet}>{t('cancel')}</button>
          <button className="btn pri" type="submit">{t('save')}</button>
        </div>
      </form>
    </>
  );
}
