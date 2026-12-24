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
import { Fold } from '../components/Fold';

/** Текст «дата освободилась» для клиента из листа ожидания. */
function waitMsg(app: ReturnType<typeof useApp>, w: Wait, date: string) {
  const L = makeI18n(app.lang, app.currency), seller = sellerOf(app);
  const v = w.venue ? venueOf(app.data.venues, w.venue).name : app.data.venues.filter((x) => x.on).map((x) => x.name)[0] || '';
  return [w.client ? L.t('msg_hi', { n: w.client }) : L.t('msg_hi0'), '', L.t('msg_free', { d: L.fmtLong(pd(date)), v }), ...(seller ? ['', seller] : [])].join('\n');
}

/** Лист ожидания на дату: короткие строки (кто ждёт, есть ли место); действия — в окне клиента. freed — после отмены брони. */
export function WaitList({ date, freed }: { date: string; freed?: boolean }) {
  const app = useApp();
  const { t, fmtLong, plural } = useI18n();
  const list = waitsOn(app.data.waits, date);
  const fitsOf = (w: Wait) => waitFits(w, app.data.bookings, app.data.venues);
  const yes = list.filter(fitsOf), no = list.filter((w) => !fitsOf(w));
  const row = (w: Wait) => {
    const fits = fitsOf(w);
    const v = w.venue ? venueOf(app.data.venues, w.venue) : null;
    return (
      <button className="li wl-row" key={w.id} data-w={w.id} onClick={() => app.openSheet(<WaitSheet id={w.id} date={date} />, 'wait-one')}>
        <span className="av">{(w.client || '?').split(/\s+/).map((x) => x[0] || '').join('').slice(0, 2).toUpperCase()}</span>
        <span><b>{w.client || '—'}</b><small>{[w.phone, +w.guests > 0 ? plural(+w.guests, 'guest') : '', v ? v.name : t('wl_anyVenue')].filter(Boolean).join(' · ')}</small></span>
        {/* в группе «Место есть» отметка не нужна — она в заголовке группы */}
        {fits ? <Icon n="r" /> : <span className="st pending">{t(heldPending(w, app.data.bookings, app.data.venues) ? 'wl_busyPre' : 'wl_busy')}</span>}
      </button>
    );
  };
  return (
    <div id="wl">
      <h2>{t('wl_title')}</h2>
      <p className="acc-note">{fmtLong(pd(date))}</p>
      {freed && list.length > 0 && <div className="wl-freed" id="wl-freed"><Icon n="bell" /><span>{t('wl_freed', { n: list.length })}</span></div>}
      {yes.length > 0 && <><h3 className="sec set-g">{t('wl_gFree')} · {yes.length}</h3><div className="vlist">{yes.map(row)}</div></>}
      {no.length > 0 && <><h3 className="sec set-g">{t('wl_gBusy')} · {no.length}</h3><div className="vlist">{no.map(row)}</div></>}
      {!list.length && <p className="empty">{t('wl_empty')}</p>}
      {app.can.create && <button className="btn pri" id="wl-add" style={{ marginTop: 12, width: '100%' }} onClick={() => app.openSheet(<WaitForm date={date} />, 'wait')}><Icon n="plus" />{t('wl_add')}</button>}
    </div>
  );
}

/** Один клиент из листа ожидания: написать, позвонить, забронировать, убрать. */
function WaitSheet({ id, date }: { id: string; date: string }) {
  const app = useApp();
  const { t, fmtLong, plural } = useI18n();
  const w = (app.data.waits || []).find((x) => x.id === id);
  if (!w) return <><h2>{t('wl_title')}</h2><p className="empty">{t('wl_empty')}</p></>;
  const fits = waitFits(w, app.data.bookings, app.data.venues);
  const v = w.venue ? venueOf(app.data.venues, w.venue) : null;
  const del = () => app.removeWait(w.id).then(() => { app.sheetBack(); app.toast(t('wl_removed'), () => { app.saveWait(w).catch(() => {}); }); }, () => {});
  return (
    <div id="wl-one">
      <h2>{w.client || '—'}</h2>
      <p className="acc-note" style={{ marginTop: 4 }}>{fmtLong(pd(date))} · <span className={'st ' + (fits ? 'confirmed' : 'pending')}>{t(fits ? 'wl_free' : heldPending(w, app.data.bookings, app.data.venues) ? 'wl_busyPre' : 'wl_busy')}</span></p>
      <div className="rows">
        {w.phone && <div className="r"><Icon n="phone" /><span>{w.phone}</span><a className="callb" href={'tel:' + telOf(w.phone)} aria-label={t('call')}><Icon n="phone" /></a></div>}
        <div className="r"><Icon n="venues" /><span>{v ? v.name : t('wl_anyVenue')}{+w.guests > 0 && <span className="mute"> · {plural(+w.guests, 'guest')}</span>}</span><span /></div>
        {w.note && <div className="r" style={{ alignItems: 'start' }}><Icon n="chat" /><span>{w.note}</span><span /></div>}
      </div>
      {app.can.create && fits && <button className="btn pri" data-a="book" style={{ width: '100%', marginTop: 12 }} onClick={() => app.openSheet(<BookingForm date={w.date} fromWait={w.id} />, 'form-new', 'replace')}><Icon n="plus" />{t('wl_book')}</button>}
      {w.phone && (
        <div className="row2" style={{ marginTop: 10 }}>
          <button className="btn ghost" data-a="wa" onClick={() => openExt(waUrl(w.phone, waitMsg(app, w, date)))}><Icon n="chat" />WhatsApp</button>
          <button className="btn ghost" data-a="sms" onClick={() => openExt(smsUrl(w.phone, waitMsg(app, w, date)))}><Icon n="mail" />SMS</button>
        </div>
      )}
      {app.can.create && <button className="btn soft" data-a="del" style={{ width: '100%', marginTop: 10 }} onClick={del}><Icon n="trash" />{t('wl_remove')}</button>}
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
    app.saveWait(w).then(() => { app.toast(t('wl_saved')); app.sheetBack(<WaitList date={w.date} />, 'waitlist'); }, () => {});
  };
  return (
    <form id="wf" noValidate onSubmit={submit}>
      <h2>{t('wl_add')}</h2>
      <p className="acc-note">{t('wl_info')}</p>
      <h3 className="sec set-g">{t('fm_when')}</h3>
      <label className="fld"><span>{t('date')}</span><input type="date" id="wf-date" value={f.date} min={app.R.minD} max={app.R.maxD} onChange={(e) => set('date', e.target.value)} /></label>
      <label className="fld"><span>{t('venue')}</span>
        <select id="wf-venue" value={f.venue} onChange={(e) => set('venue', e.target.value)}>
          <option value="">{t('wl_anyVenue')}</option>
          {app.data.venues.filter((v) => v.on || v.id === f.venue).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
        </select>
      </label>
      <h3 className="sec set-g">{t('fm_client')}</h3>
      <label className="fld"><span>{t('name')}</span><input id="wf-client" value={f.client} autoComplete="off" onChange={(e) => set('client', e.target.value)} /></label>
      <div className="row2">
        <label className="fld"><span>{t('phone')}</span><input id="wf-phone" type="tel" inputMode="tel" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></label>
        <label className="fld"><span>{t('guests')}</span><input id="wf-guests" type="number" min={0} inputMode="numeric" value={f.guests} onChange={(e) => set('guests', e.target.value)} /></label>
      </div>
      <Fold id="wf-notef" icon="edit" title={t('note')} sub={f.note.trim() ? f.note.trim().slice(0, 60) + (f.note.trim().length > 60 ? '…' : '') : t('fm_noteS')}>
      <label className="fld"><span>{t('note')}</span><textarea id="wf-note" value={f.note} onChange={(e) => set('note', e.target.value)} /></label>
      </Fold>
      <p className="err" role="alert">{err}</p>
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => app.sheetBack(<WaitList date={f.date} />, 'waitlist')}>{t('cancel')}</button>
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
