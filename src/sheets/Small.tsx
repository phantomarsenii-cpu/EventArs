import { useState } from 'react';
import { useApp } from '../state';
import { cloudOn } from '../lib/api';
import { useI18n } from '../i18n';
import { Icon } from '../components/Icon';
import { EvCard } from '../components/EvCard';
import { byStart, covers } from '../lib/booking';
import { monday, pd } from '../lib/dates';
import type { Data } from '../lib/types';
import { BookingForm } from './BookingForm';
import { installNow } from '../components/InstallHelp';
import { installed } from '../lib/install';
import { ContactsSheet } from '../components/Contacts';
import { privacyHref } from '../lib/contacts';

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
  const [py, setPy] = useState(Math.floor(cur / 12));
  const ys: number[] = [];
  for (let y = R.y0 - 1; y <= R.y0 + 10; y++) ys.push(y);
  const nowI = R.y0 * 12 + now.getMonth();
  return (
    <>
      <h2>{t('pickMonth')}</h2>
      <div id="pk">
        <div className="yrs">{ys.map((y) => <button key={y} className={y === py ? 'on' : ''} onClick={() => setPy(y)}>{y}</button>)}</div>
        <div className="mos">
          {[...Array(12)].map((_, m) => {
            const i = py * 12 + m;
            return (
              <button key={m} className={(i === cur ? 'on' : '') + (i === nowI ? ' now' : '')}
                onClick={() => { app.setCur(i, i > cur ? 1 : -1); app.setWk(monday(new Date(py, m, 1))); app.closeSheet(); }}>{monthShort(py, m)}</button>
            );
          })}
        </div>
        <p className="note">{t('rangeNote', { a: R.y0 - 1, b: R.y0 + 10 })}</p>
      </div>
    </>
  );
}

/** Меню «Ещё» на телефоне. */
export function MoreSheet() {
  const app = useApp();
  const { t, lang } = useI18n();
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
          <span style={{ minWidth: 0 }}><b>{t('nav_team')}</b>{app.auth && app.company && <small style={{ display: 'block', color: 'var(--mute)', fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{app.company.name} · {t(('role_' + app.role) as 'role_owner')}</small>}</span>
          <Icon n="r" />
        </button>
      )}
      {!installed() && it('plus', 'in_add', () => { app.closeSheet(); setTimeout(() => installNow(app.openSheet), 300); })}
      {it('stats', 'nav_stats', () => { app.closeSheet(); app.go('stats'); })}
      {it('backup', 'backupTitle', () => { app.closeSheet(); goBackup(app); })}
      {it('settings', 'nav_settings', () => { app.closeSheet(); app.go('settings'); })}
      {it('tour', 'tourAgain', () => { app.closeSheet(); setTimeout(() => app.setTourOn(true), 300); })}
      <a className="li" id="more-privacy" href={privacyHref(lang)} target="_blank" rel="noopener" style={{ color: 'inherit', textDecoration: 'none' }}><span className="av"><Icon n="shield" /></span><span><b>{t('acc_privacy')}</b></span><Icon n="ext" /></a>
      <button className="li" id="more-ct" onClick={() => { app.closeSheet(); setTimeout(() => app.openSheet(<ContactsSheet />, 'contacts'), 300); }}><span className="av"><Icon n="mail" /></span><span><b>{t('ct_title')}</b></span><Icon n="r" /></button>
    </>
  );
}

export function goBackup(app: ReturnType<typeof useApp>) {
  app.go('settings');
  setTimeout(() => document.getElementById('bk')?.scrollIntoView(), 60);
}

/** Подтверждение восстановления из файла. */
export function RestoreSheet({ d, at }: { d: Data; at: number }) {
  const app = useApp();
  const { t, plural, fmtDay } = useI18n();
  return (
    <>
      <h2>{t('restoreFile')}</h2>
      <p className="empty">{t('restoreAsk', { v: plural(d.venues.length, 'venue'), b: plural(d.bookings.length, 'booking'), d: fmtDay(new Date(at)) })}</p>
      <div className="acts">
        <button className="btn ghost" onClick={app.closeSheet}>{t('cancel')}</button>
        <button className="btn danger" onClick={() => app.replace(d).then(() => { app.setSel(new Set()); app.closeSheet(); app.go('cal'); app.toast(t('restored')); }, () => app.toast(t('noSave')))}>
          <Icon n="restoreI" />{t('restoreGo')}
        </button>
      </div>
    </>
  );
}
