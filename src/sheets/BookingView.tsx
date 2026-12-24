import { useState, type CSSProperties } from 'react';
import { useBackStep } from '../lib/useBackStep';
import { Fold } from '../components/Fold';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from '../components/Icon';
import { Hall } from '../components/Hall';
import { typeLabel } from '../components/EvCard';
import { balance, conflicts, endD, multi, span, telOf, venueOf, depMissing } from '../lib/booking';
import { pd } from '../lib/dates';
import { payLines } from '../lib/pay';
import { vanish } from '../lib/motion';
import { BookingForm, ConfirmSwitch } from './BookingForm';
import { ClientMsg } from './ClientMsg';
import { WaitChip, WaitList } from './Waitlist';
import { waitFits, waitsOn } from '../lib/waits';

/** Карточка брони: даты, гости, клиент, оплата, чек и действия. */
export function BookingView({ id }: { id: string }) {
  const app = useApp();
  const { t, plural, money, fmtLong, fmtMid, fmtDay, dur } = useI18n();
  const [armCancel, setArmCancel] = useState(false);
  const [armDel, setArmDel] = useState(false);
  const [zoom, setZoom] = useState(false);
  useBackStep(zoom, () => setZoom(false));
  const b = app.data.bookings.find((x) => x.id === id);
  if (!b) return <h2>{t('deleted')}</h2>;
  const v = venueOf(app.data.venues, b.venue), bal = balance(b);
  const depOk = +b.deposit > 0 && +b.paid >= +b.deposit;
  const pct = +b.total > 0 ? Math.round((Math.min(+b.paid, +b.deposit || +b.paid) / +b.total) * 100) : 0;
  const rc = b.receipt && /^data:image\//.test(b.receipt);

  /** Бронь отменили или удалили — если кто-то ждёт эту дату и место освободилось, сразу показываем лист ожидания. */
  const freed = (rest: typeof app.data.bookings) => {
    const fit = waitsOn(app.data.waits, b.date).filter((w) => waitFits(w, rest, app.data.venues));
    if (fit.length) setTimeout(() => app.openSheet(<WaitList date={b.date} freed />, 'waitlist'), 350);
  };
  const cancel = () => {
    if (!armCancel) return setArmCancel(true);
    app.saveBooking({ ...b, status: 'cancelled' }).then(() => freed(app.data.bookings.map((x) => (x.id === b.id ? { ...x, status: 'cancelled' as const } : x))), () => {});
    setArmCancel(false);
  };
  const restore = () => {
    const nb = { ...b, status: 'confirmed' as const };
    if (conflicts(nb, app.data.bookings).length) return app.toast(t('busyRestore'));
    app.saveBooking(nb).catch(() => {});
  };
  const del = () => {
    if (!armDel) return setArmDel(true);
    app.closeSheet();
    const active = b.status !== 'cancelled';
    setTimeout(() => vanish(b.id).then(() => app.removeBooking(b.id).then(() => { app.toast(t('deleted')); if (active) freed(app.data.bookings.filter((x) => x.id !== b.id)); }, () => {})), 180);
  };

  const more = [app.can.create && t('copy'), app.can.cancel && b.status !== 'cancelled' && t('cancelBooking'), app.can.delete && t('del')].filter(Boolean) as string[];
  return (
    <>
      <div className="hero">
        <Hall v={v} />
        <div className="tg">
          <span className="vtag" style={{ '--c': v.color } as CSSProperties}>{v.name}</span>
          <span className={'st ' + b.status}>{b.status === 'confirmed' && <Icon n="check" />}{t(b.status === 'pending' && depMissing(b) ? 'pendingDep' : b.status)}</span>
        </div>
      </div>
      <h2>{typeLabel(t, b)}</h2>
      <div className="rows">
        <div className="r"><Icon n="cal" /><span>{multi(b) ? `${fmtMid(pd(b.date))}, ${b.start} → ${fmtMid(pd(endD(b)))}, ${b.end}` : fmtLong(pd(b.date))}</span><span /></div>
        <div className="r"><Icon n="clock" /><span>{multi(b) ? '' : t('timeRange', { a: b.start, b: b.end }) + ' · '}<span className="mute">{t('duration')}: {dur(b)}</span></span><span /></div>
        <div className="r"><Icon n="users" /><span>{plural(+b.guests || 0, 'guest')} <span className="mute">/ {v.cap}</span></span><span /></div>
      </div>
      {b.status !== 'cancelled' && app.can.edit && (
        <ConfirmSwitch id="bv-conf" on={b.status === 'confirmed'} noDep={depMissing(b)}
          onChange={(v) => app.saveBooking({ ...b, status: v ? 'confirmed' : 'pending' }).then(() => app.toast(t(v ? 'confOnT' : 'confOffT')), () => {})} />
      )}
      {/* «Только календарь»: клиент, деньги, заметка, чек и лист ожидания сюда не приходят с сервера — и не показываются */}
      {!app.can.clients ? <p className="set-foot" id="bv-calonly">{t('tm_calPriv')}</p> : <>
      {(b.status !== 'cancelled' || waitsOn(app.data.waits, b.date).length > 0) && <WaitChip date={b.date} style={{ margin: '10px 0' }} />}
      <h3 className="sec set-g">{t('fm_client')}</h3>
      <div className="rows">
        <div className="r"><Icon n="user" /><span><b>{b.client}</b><br /><span className="mute">{b.phone}</span></span>
          {b.phone && <a className="callb" href={'tel:' + telOf(b.phone)} aria-label={t('call')}><Icon n="phone" /></a>}</div>
      </div>
      <h3 className="sec set-g">{t('fm_money')}</h3>
      <div className="rows">
        <div className="r">
          <span className={depOk ? 'ok' : ''} style={{ color: depOk ? undefined : 'var(--warn)' }}>{depOk ? <Icon n="check" /> : <Icon n="clock" />}</span>
          <span>{t(depOk ? 'depositPaid' : 'depositNo')}</span>
          <span className="v" style={{ color: depOk ? 'var(--ok)' : 'var(--warn)' }}>{money(b.deposit)}{pct > 0 && depOk && <> <span className="mute" style={{ fontWeight: 600 }}>({pct}%)</span></>}</span>
        </div>
        <div className="r"><span /><span>{t('paid')}</span><span className="v" id="bv-paid">{money(b.paid)}</span></div>
        {payLines(b).filter((p) => !p.legacy).map((p) => (
          <div className="r payl" key={p.id}><span /><span className="mute">{fmtDay(pd(p.date))} · {t(('pm_' + p.method) as 'pm_cash')}</span><span className="v mute">{money(p.amount)}</span></div>
        ))}
        <div className="r"><span /><span>{t('totalSum')}</span><span className="v">{money(b.total)}</span></div>
        <div className="r"><span /><span>{t('balance')}</span><span className="v" style={{ color: bal ? 'var(--warn)' : 'var(--ok)' }}>{money(bal)}</span></div>
      </div>
      {b.note && <div className="rows"><div className="r" style={{ alignItems: 'start' }}><Icon n="chat" /><span><span className="mute">{t('note')}:</span><br />{b.note}</span><span /></div></div>}
      {rc ? (
        <>
          <div className="file">
            <img src={b.receipt} alt={t('receipt')} onClick={() => setZoom((z) => !z)} />
            <span><b>{t('receipt')}.jpg</b><small>{Math.round((b.receipt.length * 0.75) / 1024)} KB</small></span>
            <button className="ib" onClick={() => setZoom((z) => !z)} aria-label={t('viewReceipt')}><Icon n="clip" /></button>
          </div>
          {zoom && <img className="bigimg" src={b.receipt} alt="" />}
        </>
      ) : null}
      <button className="btn ghost full" id="bv-msg" style={{ marginTop: 14 }} onClick={() => app.openSheet(<ClientMsg id={b.id} kind={balance(b) > 0 && span(b)[1] < Date.now() ? 'remind' : 'confirm'} />, 'msg')}><Icon n="chat" />{t('msg_btn')}</button>
      </>}
      <div className="acts">
        {app.can.edit && <button className="btn pri full" onClick={() => app.openSheet(<BookingForm id={b.id} />, 'form')}><Icon n="edit" />{t('edit')}</button>}
        {app.can.cancel && b.status === 'cancelled' && <button className="btn ghost full" onClick={restore}>{t('restore')}</button>}
      </div>
      {/* редкие действия — свёрнуты, чтобы внизу не было стены кнопок */}
      {more.length > 0 && (
        <Fold id="bv-more" icon="list" title={t('bv_more')} sub={more.join(' · ')}>
          <div className="acts" style={{ marginTop: 0 }}>
            {app.can.create && <button className="btn ghost" onClick={() => app.openSheet(<BookingForm copyOf={b.id} />, 'form-new')}><Icon n="copy" />{t('copy')}</button>}
            {app.can.cancel && b.status !== 'cancelled' && <button className="btn soft" onClick={cancel}>{armCancel ? t('confirmCancel') : t('cancelBooking')}</button>}
            {app.can.delete && <button className="btn danger full" onClick={del}><Icon n="trash" />{armDel ? t('confirmDel') : t('del')}</button>}
          </div>
        </Fold>
      )}
    </>
  );
}
