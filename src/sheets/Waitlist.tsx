import { useState, type CSSProperties } from 'react';
import { useApp } from '../state';
import { makeI18n, useI18n } from '../i18n';
import { Icon } from '../components/Icon';
import { newId, telOf, venueOf } from '../lib/booking';
import { isYmd, pd } from '../lib/dates';
import { openExt, smsUrl, waUrl } from '../lib/send';
import { waitFits, waitsOn, heldPending } from '../lib/waits';
import type { Wait } from '../lib/types';
import { BookingForm } from './BookingForm';
import { sellerOf } from './ClientMsg';

/** Лист ожидания на дату: кто ждёт, написать «дата освободилась», забронировать, убрать. freed — после отмены брони. */
export function WaitList({ date, freed }: { date: string; freed?: boolean }) {
  const app = useApp();
  const { t, fmtLong, plural } = useI18n();
  const list = waitsOn(app.data.waits, date);
  const seller = sellerOf(app);
  const msg = (w: Wait) => {
    const L = makeI18n(app.lang, app.currency);
    const v = w.venue ? venueOf(app.data.venues, w.venue).name : app.data.venues.filter((x) => x.on).map((x) => x.name)[0] || '';
    return [w.client ? L.t('msg_hi', { n: w.client }) : L.t('msg_hi0'), '', L.t('msg_free', { d: L.fmtLong(pd(date)), v }), ...(seller ? ['', seller] : [])].join('\n');
  };
  const book = (w: Wait) => app.openSheet(<BookingForm date={w.date} fromWait={w.id} />, 'form-new');
  const del = (w: Wait) => app.removeWait(w.id).then(() => app.toast(t('wl_removed'), () => { app.saveWait(w).catch(() => {}); }), () => {});
  return (
    <div id="wl">
      <h2>{t('wl_title')}</h2>
      <p className="acc-note">{fmtLong(pd(date))}</p>
      {freed && list.length > 0 && <div className="wl-freed" id="wl-freed"><Icon n="bell" /><span>{t('wl_freed', { n: list.length })}</span></div>}
      {list.length ? list.map((w) => {
        const fits = waitFits(w, app.data.bookings, app.data.venues);
        const v = w.venue ? venueOf(app.data.venues, w.venue) : null;
        return (
          <div className="wl-item" key={w.id} data-w={w.id}>
            <div className="wl-hd">
              <span><b>{w.client || '—'}</b><small>{[w.phone, +w.guests > 0 ? plural(+w.guests, 'guest') : '', v ? v.name : t('wl_anyVenue')].filter(Boolean).join(' · ')}</small>
                {w.note && <small>{w.note}</small>}</span>
              <span className={'st ' + (fits ? 'confirmed' : 'pending')}>{t(fits ? 'wl_free' : heldPending(w, app.data.bookings, app.data.venues) ? 'wl_busyPre' : 'wl_busy')}</span>
            </div>
            <div className="wl-acts">
              {w.phone && <button className="chipb" data-a="wa" onClick={() => openExt(waUrl(w.phone, msg(w)))}><Icon n="chat" />WhatsApp</button>}
              {w.phone && <button className="chipb" data-a="sms" onClick={() => openExt(smsUrl(w.phone, msg(w)))}><Icon n="mail" />SMS</button>}
              {w.phone && <a className="chipb" data-a="call" href={'tel:' + telOf(w.phone)}><Icon n="phone" />{t('call')}</a>}
              {app.can.create && fits && <button className="chipb pri" data-a="book" onClick={() => book(w)}><Icon n="plus" />{t('wl_book')}</button>}
              {app.can.create && <button className="chipb" data-a="del" aria-label={t('wl_remove')} onClick={() => del(w)}><Icon n="trash" /></button>}
            </div>
          </div>
        );
      }) : <p className="empty">{t('wl_empty')}</p>}
      {app.can.create && <button className="btn pri" id="wl-add" style={{ marginTop: 6 }} onClick={() => app.openSheet(<WaitForm date={date} />, 'wait')}><Icon n="plus" />{t('wl_add')}</button>}
    </div>
  );
}

/** Добавить клиента в лист ожидания (или изменить). */
export function WaitForm({ date, venue }: { date: string; venue?: string }) {
  const app = useApp();
  const { t } = useI18n();
  const [f, setF] = useState({ date, venue: venue || '', client: '', phone: '', guests: '', note: '' });
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f, v: string) => { setErr(''); setF((p) => ({ ...p, [k]: v })); };
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isYmd(f.date)) return setErr(t('outOfRange'));
    if (!f.client.trim() && !f.phone.trim()) return setErr(t('needName'));
    const w: Wait = { id: newId('w'), date: f.date, venue: f.venue, client: f.client.trim(), phone: f.phone.trim(), guests: f.guests.trim() === '' ? '' : Math.max(0, +f.guests || 0), note: f.note.trim() };
    app.saveWait(w).then(() => { app.toast(t('wl_saved')); app.openSheet(<WaitList date={w.date} />, 'waitlist'); }, () => {});
  };
  return (
    <form id="wf" noValidate onSubmit={submit}>
      <h2>{t('wl_add')}</h2>
      <p className="acc-note">{t('wl_info')}</p>
      <label className="fld"><span>{t('date')}</span><input type="date" id="wf-date" value={f.date} min={app.R.minD} max={app.R.maxD} onChange={(e) => set('date', e.target.value)} /></label>
      <label className="fld"><span>{t('venue')}</span>
        <select id="wf-venue" value={f.venue} onChange={(e) => set('venue', e.target.value)}>
          <option value="">{t('wl_anyVenue')}</option>
          {app.data.venues.filter((v) => v.on || v.id === f.venue).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
        </select>
      </label>
      <label className="fld"><span>{t('name')}</span><input id="wf-client" value={f.client} autoComplete="off" onChange={(e) => set('client', e.target.value)} /></label>
      <div className="row2">
        <label className="fld"><span>{t('phone')}</span><input id="wf-phone" type="tel" inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></label>
        <label className="fld"><span>{t('guests')}</span><input id="wf-guests" type="number" min={0} inputMode="numeric" value={f.guests} onChange={(e) => set('guests', e.target.value)} /></label>
      </div>
      <label className="fld"><span>{t('note')}</span><textarea id="wf-note" value={f.note} onChange={(e) => set('note', e.target.value)} /></label>
      <p className="err" role="alert">{err}</p>
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => app.openSheet(<WaitList date={f.date} />, 'waitlist')}>{t('cancel')}</button>
        <button className="btn pri" type="submit" id="wf-save">{t('save')}</button>
      </div>
    </form>
  );
}

/** Строка в панели дня / карточке брони: «Лист ожидания: N». */
export function WaitChip({ date, style }: { date: string; style?: CSSProperties }) {
  const app = useApp();
  const { t } = useI18n();
  const n = waitsOn(app.data.waits, date).length;
  if (!n && !app.can.create) return null;
  return (
    <button className="chipb wl-chip" data-date={date} style={style} onClick={() => app.openSheet(n ? <WaitList date={date} /> : <WaitForm date={date} />, n ? 'waitlist' : 'wait')}>
      <Icon n="users" />{n ? t('wl_n', { n }) : t('wl_addShort')}
    </button>
  );
}
