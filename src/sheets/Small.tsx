import { useState } from 'react';
import { useApp } from '../state';
import { cloudOn } from '../lib/api';
import { useI18n } from '../i18n';
import { Icon } from '../components/Icon';
import { EvCard } from '../components/EvCard';
import { byStart, covers } from '../lib/booking';
import { monday, pd } from '../lib/dates';
import { BookingForm } from './BookingForm';
import { ContactsSheet } from '../components/Contacts';
import { BackupSheet } from './Backup';
import { useBackStep } from '../lib/useBackStep';

/** Все брони дня (на компьютере открывается по клику на дату). */
export function DaySheet({ ds }: { ds: string }) {
  const { data, openSheet, can } = useApp();
  const { t, fmtLong } = useI18n();
  const own = data.bookings.filter((b) => b.date === ds).sort(byStart);
  const cont = data.bookings.filter((b) => covers(b, ds) && b.status !== 'cancelled');
  return (
    <>
      <h2>{fmtLong(pd(ds))}</h2>
      {!own.length && !cont.length && <p className="empty">{t('freeDay')}</p>}
      {cont.map((b) => <EvCard key={'c' + b.id} b={b} cont />)}
      {own.map((b) => <EvCard key={b.id} b={b} />)}
      {can.create && <button className="btn pri" style={{ marginTop: 8 }} onClick={() => openSheet(<BookingForm date={ds} />, 'form-new')}><Icon n="plus" />{t('newBooking')}</button>}
    </>
  );
}

/** Выбор месяца и года (10 лет вперёд). */
export function MonthPicker() {
  const app = useApp();
  const { t, monthShort } = useI18n();
  const { R, cur, now } = app;
  const y0 = R.y0 - 1, y1 = R.y1;
  const [py, setPy] = useState(Math.floor(cur / 12));
  // выбор года — отдельный шаг (по десятилетиям); «Назад» возвращает к месяцам
  const [years, setYears] = useState(false);
  useBackStep(years, () => setYears(false));
  const [dec, setDec] = useState(Math.floor(py / 10) * 10);
  const nowI = now.getFullYear() * 12 + now.getMonth();
  const pick = (i: number) => { app.setCur(i, i > cur ? 1 : -1); app.setWk(monday(new Date(Math.floor(i / 12), i % 12, 1))); app.closeSheet(); };
  const step = (n: number) => setPy((y) => Math.min(y1, Math.max(y0, y + n)));
  const decYs = [...Array(10)].map((_, k) => dec + k).filter((y) => y >= y0 && y <= y1);
  return (
    <>
      <h2>{t('pickMonth')}</h2>
      <div id="pk">
        {years ? (
          <>
            <div className="pk-nav">
              <button className="ib" aria-label={t('prevM')} disabled={dec <= Math.floor(y0 / 10) * 10} onClick={() => setDec(dec - 10)}><Icon n="l" /></button>
              <b className="pk-y">{decYs[0]}–{decYs[decYs.length - 1]}</b>
              <button className="ib" aria-label={t('nextM')} disabled={dec + 10 > y1} onClick={() => setDec(dec + 10)}><Icon n="r" /></button>
            </div>
            <div className="mos pk-ys">
              {decYs.map((y) => <button key={y} className={(y === py ? 'on' : '') + (y === now.getFullYear() ? ' now' : '')} onClick={() => { setPy(y); history.back(); }}>{y}</button>)}
            </div>
          </>
        ) : (
          <>
            <div className="pk-nav">
              <button className="ib" aria-label={t('prevM')} disabled={py <= y0} onClick={() => step(-1)}><Icon n="l" /></button>
              <button className="pk-y" id="pk-year" aria-haspopup="true" onClick={() => { setDec(Math.floor(py / 10) * 10); setYears(true); }}>{py}<Icon n="r" /></button>
              <button className="ib" aria-label={t('nextM')} disabled={py >= y1} onClick={() => step(1)}><Icon n="r" /></button>
            </div>
            <div className="mos">
              {[...Array(12)].map((_, m) => {
                const i = py * 12 + m;
                return <button key={m} className={(i === cur ? 'on' : '') + (i === nowI ? ' now' : '')} onClick={() => pick(i)}>{monthShort(py, m)}</button>;
              })}
            </div>
            {cur !== nowI && <button className="btn ghost" id="pk-today" style={{ width: '100%', marginTop: 10 }} onClick={() => pick(nowI)}><Icon n="cal" />{t('pk_today')}</button>}
          </>
        )}
        <p className="note">{t('rangeNote', { a: y0, b: y1 })}</p>
      </div>
    </>
  );
}

/** Меню «Ещё» на телефоне. */
export function MoreSheet() {
  const app = useApp();
  const { t } = useI18n();
  const it = (i: Parameters<typeof Icon>[0]['n'], l: Parameters<typeof t>[0], f: () => void) => (
    <button className="li" onClick={f}><span className="av"><Icon n={i} /></span><span><b>{t(l)}</b></span><Icon n="r" /></button>
  );
  return (
    <>
      <h2>{t('nav_more')}</h2>
      {cloudOn() && (
        <button className="li" id="more-acc" onClick={() => { app.closeSheet(); app.go('account'); }}>
          <span className="av">{app.auth ? (app.auth.name || app.auth.email).trim().charAt(0).toUpperCase() : <Icon n="account" />}</span>
          <span style={{ minWidth: 0 }}><b>{t('nav_account')}</b><small style={{ display: 'block', color: 'var(--mute)', fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{app.auth ? app.auth.email : t('acc_onlyHere')}</small></span>
          <Icon n="r" />
        </button>
      )}
      {cloudOn() && (
        <button className="li" id="more-team" onClick={() => { app.closeSheet(); app.go('team'); }}>
          <span className="av"><Icon n="team" /></span>
          <span style={{ minWidth: 0 }}><b>{t('nav_team')}</b>{app.auth && app.company && <small style={{ display: 'block', color: 'var(--mute)', fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{app.company.name} · {(app.role !== 'owner' && app.company.title) || t(('role_' + app.role) as 'role_owner')}</small>}</span>
          <Icon n="r" />
        </button>
      )}
      {app.can.clients && it('stats', 'nav_stats', () => { app.closeSheet(); app.go('stats'); })}
      {it('settings', 'nav_settings', () => { app.closeSheet(); app.go('settings'); })}
      <button className="li" id="more-ct" onClick={() => app.openSheet(<ContactsSheet />, 'contacts')}><span className="av"><Icon n="mail" /></span><span><b>{t('ct_title')}</b><small>{t('sg_ctS')}</small></span><Icon n="r" /></button>
    </>
  );
}

export function goBackup(app: ReturnType<typeof useApp>) {
  setTimeout(() => app.openSheet(<BackupSheet />, 'backup'), 300);
}

