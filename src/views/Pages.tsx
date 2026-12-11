import { useRef, useState, type CSSProperties } from 'react';
import { useApp } from '../state';
import { LNAME, browserLang, useI18n } from '../i18n';
import { Icon } from '../components/Icon';
import { Hall } from '../components/Hall';
import { EvCard } from '../components/EvCard';
import { byStart, clients, monthBookings, occDays, telOf } from '../lib/booking';
import { makeBackup, parseBackup } from '../lib/backup';
import { isDemo } from '../lib/demo';
import { ymd } from '../lib/dates';
import { VenueForm } from '../sheets/VenueForm';
import { RestoreSheet } from '../sheets/Small';
import { HOURS, type NotifySettings } from '../lib/notify';
import { isIOS, notifySupported, showNow, standalone } from '../lib/notifier';
import { cloudOn } from '../lib/api';
import { testPush } from '../lib/pushsub';
import { isDemoId } from '../db/db';
import { GoogleButton } from '../components/GoogleButton';

/** Статистика месяца: суммы, загрузка помещений. */
export function Stats() {
  const app = useApp();
  const { t, money, monthName } = useI18n();
  const { cur, R, data } = app;
  const y = Math.floor(cur / 12), m = cur % 12, dim = new Date(y, m + 1, 0).getDate(), mb = monthBookings(data.bookings, y, m);
  const sum = (k: 'total' | 'paid') => mb.reduce((s, b) => s + (+b[k] || 0), 0), rev = sum('total'), got = sum('paid');
  return (
    <>
      <div className="seg2" style={{ marginBottom: 12 }}><button onClick={() => app.go('cal')}><Icon n="cal" />{t('nav_cal')}</button><button className="on"><Icon n="stats" />{t('nav_stats')}</button></div>
      <div className="hd">
        <h2>{monthName(y, m)} {y}</h2>
        <button className="ib bx" aria-label={t('prevM')} disabled={cur <= R.minI} onClick={() => app.setCur(cur - 1, -1)}><Icon n="l" /></button>
        <button className="ib bx" aria-label={t('nextM')} disabled={cur >= R.maxI} onClick={() => app.setCur(cur + 1, 1)}><Icon n="r" /></button>
      </div>
      <div className="kpis">
        <div className="kpi lead"><small>{t('kRevenue')}</small><b>{money(rev)}</b></div>
        <div className="kpi"><small>{t('kReceived')}</small><b style={{ color: 'var(--ok)' }}>{money(got)}</b></div>
        <div className="kpi"><small>{t('kExpected')}</small><b style={{ color: 'var(--warn)' }}>{money(Math.max(0, rev - got))}</b></div>
        <div className="kpi"><small>{t('kBookings')}</small><b>{mb.length}</b></div>
      </div>
      <h3 className="sec">{t('occupancy')}</h3>
      <div className="bars">
        {data.venues.map((v) => {
          const n = occDays(data.bookings, v.id, y, m);
          return (
            <div className="bar" key={v.id} style={{ '--c': v.color } as CSSProperties}>
              <b>{v.name}</b><div className="tr"><i style={{ width: Math.round((n / dim) * 100) + '%' }} /></div><small>{t('daysOf', { a: n, b: dim })}</small>
            </div>
          );
        })}
      </div>
      <p className="note">{t('noDepositN', { n: mb.filter((b) => +b.deposit > 0 && +b.paid < +b.deposit).length })}</p>
    </>
  );
}

/** Помещения: карточки с картинкой зала, добавление и правка. */
export function Venues() {
  const app = useApp();
  const { t } = useI18n();
  const { data, cur } = app;
  const mb = monthBookings(data.bookings, Math.floor(cur / 12), cur % 12);
  return (
    <>
      <div className="hd"><h2>{t('nav_venues')}</h2><button className="btn pri" onClick={() => app.openSheet(<VenueForm />, 'venue')}><Icon n="plus" />{t('addVenue')}</button></div>
      {!data.venues.length && <p className="empty">{t('emptyVenues')}</p>}
      <div className="vgrid">
        {data.venues.map((v) => (
          <button key={v.id} className={'venue' + (v.on ? '' : ' off')} data-id={v.id} onClick={() => app.openSheet(<VenueForm id={v.id} />, 'venue')}>
            <div className="hero"><Hall v={v} /><div className="tg"><span className="vtag" style={{ '--c': v.color } as CSSProperties}>{v.name}</span></div></div>
            <div className="bd">
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Icon n={v.icon || 'venues'} /><b>{t('upTo', { n: v.cap })}</b>{!v.on && <span className="mute"> · {t('disabled')}</span>}</div>
              <div className="mute" style={{ fontSize: 14, marginTop: 4 }}>{t('bookingsMonth', { n: mb.filter((b) => b.venue === v.id).length })}</div>
              {v.desc && <div style={{ marginTop: 6 }}>{v.desc}</div>}
              <div className="tags">{v.feat.map((f) => <span key={f}>{t(('fe_' + f) as 'fe_tables')}</span>)}</div>
            </div>
          </button>
        ))}
      </div>
      <p className="note">{t('demo')}</p>
    </>
  );
}

/** Клиенты собираются из броней автоматически. */
export function Clients() {
  const app = useApp();
  const { t, plural, money, loc } = useI18n();
  const [q, setQ] = useState('');
  const all = clients(app.data.bookings, loc);
  const ql = q.trim().toLowerCase(), qd = ql.replace(/\D/g, '');
  const l = all.filter((c) => !ql || c.name.toLowerCase().includes(ql) || (qd && c.k.includes(qd)));
  const open = (k: string) => {
    const c = all.find((x) => x.k === k);
    if (!c) return;
    app.openSheet(
      <>
        <h2>{c.name}</h2>
        <div className="rows"><div className="r"><Icon n="phone" /><span>{c.phone}</span>{c.phone && <a className="callb" href={'tel:' + telOf(c.phone)} aria-label={t('call')}><Icon n="phone" /></a>}</div></div>
        <h3 className="sec">{t('history')}</h3>
        {[...c.list].sort(byStart).reverse().map((b) => <EvCard key={b.id} b={b} />)}
      </>,
      'client',
    );
  };
  return (
    <>
      <div className="hd"><h2>{t('nav_clients')}</h2></div>
      <input className="srch" id="q" type="search" autoComplete="off" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="list" id="clist">
        {l.length ? l.map((c) => (
          <button className="li" key={c.k} onClick={() => open(c.k)}>
            <span className="av">{c.name.split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase()}</span>
            <span><b>{c.name}</b><small>{c.phone} · {plural(c.list.length, 'booking')}</small></span>
            <b style={{ whiteSpace: 'nowrap' }}>{money(c.sum)}</b>
          </button>
        )) : <p className="empty">{t('noClients')}</p>}
      </div>
    </>
  );
}

/** Сохраняет файл бэкапа: на телефоне через «Поделиться», иначе обычной загрузкой. */
async function saveFile(blob: Blob, name: string): Promise<boolean> {
  try {
    const f = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f], title: name }); return true; }
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return false;
  }
  const u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 5000);
  return true;
}

export function Settings() {
  const app = useApp();
  const { t, plural, fmtDay } = useI18n();
  const { data, langPref } = app;
  const [armClear, setArmClear] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const demo = data.venues.some((v) => isDemoId(v.id)) || data.bookings.some((b) => isDemoId(b.id)), empty = !data.venues.length && !data.bookings.length;

  const backup = async () => {
    const d = new Date(), name = `EventArs-backup-${ymd(d)}.json`;
    const ok = await saveFile(new Blob([makeBackup(data, d.getTime())], { type: 'application/json' }), name);
    if (ok) { app.markBackup(); app.toast(t('backupDone')); }
  };
  const restore = (f?: File) => {
    if (!f) return;
    f.text().then((txt) => {
      const r = parseBackup(txt);
      if (!r.ok) return app.toast(t('badFile'));
      app.openSheet(<RestoreSheet d={r.data} at={r.exportedAt} />, 'restore');
    });
  };
  const opt = (val: 'auto' | 'ru' | 'pl', title: string, sub?: string) => (
    <label className="opt"><input type="radio" name="lng" value={val} checked={langPref === val} onChange={() => app.setLang(val)} /><span><b>{title}</b>{sub && <small>{sub}</small>}</span></label>
  );
  return (
    <>
      <div className="hd"><h2>{t('nav_settings')}</h2></div>
      {cloudOn() && <AccountSection />}
      <h3 className="sec" id="bk">{t('backupTitle')}</h3>
      <div className="kpi" style={{ marginBottom: 10 }}>
        <small>{t('lastBackup', { d: '' }).replace(/[:\s]+$/, '')}</small>
        <b style={{ color: app.needBk ? 'var(--warn)' : 'var(--ok)' }}>{app.lastBackup ? fmtDay(new Date(app.lastBackup)) : t('never')}</b>
        <small style={{ marginTop: 6 }}>{plural(data.venues.length, 'venue')} · {plural(data.bookings.length, 'booking')}</small>
      </div>
      <div className="acts" style={{ marginBottom: 10, gridTemplateColumns: '1fr' }}>
        <button className="btn pri" onClick={backup}><Icon n="backup" />{t('backupNow')}</button>
        <label className="btn ghost" style={{ cursor: 'pointer' }}><Icon n="restoreI" />{t('restoreFile')}
          <input type="file" ref={file} accept=".json,application/json" hidden onChange={(e) => { restore(e.target.files?.[0]); e.target.value = ''; }} />
        </label>
      </div>
      <p className="empty">{t('backupHow')} {t('importHint')}</p>
      <p className="empty">{t('installHint')}</p>
      <NotifySection />
      <h3 className="sec">{t('tourTitle')}</h3>
      <p className="empty">{t('tourInfo')}</p>
      <button className="btn ghost" style={{ marginBottom: 8 }} onClick={() => app.setTourOn(true)}><Icon n="tour" />{t('tourAgain')}</button>
      <h3 className="sec"><Icon n="globe" /> {t('langTitle')}</h3>
      {opt('auto', t('auto'), t('autoNote', { l: LNAME[browserLang()] }))}{opt('ru', 'Русский')}{opt('pl', 'Polski')}
      <h3 className="sec">{t('calTitle2')}</h3>
      <p className="empty">{t('calInfo', { a: app.R.y0 - 1, b: app.R.y0 + 10 })}</p>
      <h3 className="sec">{t('dataTitle')}</h3>
      <p className="empty">{demo ? t('demoNow') : t('demo')}</p>
      {demo && <button className="btn ghost" onClick={() => app.removeDemo().then(() => { app.setSel(new Set()); app.toast(t('demoDeleted')); })}><Icon n="trash" />{t('demoDel')}</button>}
      {empty && <button className="btn ghost" onClick={() => app.loadDemo().then(() => app.toast(t('resetDone')))}>{t('reset')}</button>}
      {!isDemo(data) && !empty && (
        <button className="btn danger" onClick={() => {
          if (!armClear) return setArmClear(true);
          app.clearAll().then(() => { setArmClear(false); app.setSel(new Set()); app.toast(t('cleared')); });
        }}><Icon n="trash" />{armClear ? t(app.auth ? 'clearAskCloud' : 'clearAsk') : t('clearData')}</button>
      )}
    </>
  );
}

function NotifySection() {
  const app = useApp();
  const { t } = useI18n();
  const s = app.notify;
  const [msg, setMsg] = useState('');
  const sup = notifySupported();
  const perm = sup ? Notification.permission : 'denied';
  const iosBrowser = isIOS() && !standalone();
  const upd = async (p: Partial<NotifySettings>) => {
    const r = await app.setNotify({ ...s, ...p });
    if (r === 'granted') { setMsg(''); app.toast(t('nt_onDone')); }
    else if (r === 'denied') setMsg(t('nt_denied'));
    else if (r === 'unsupported') setMsg(t(iosBrowser ? 'nt_ios' : 'nt_unsupported'));
  };
  const chk = (k: 'dayBefore' | 'deposit' | 'backup', label: string) => (
    <label className="opt"><input type="checkbox" checked={s[k]} onChange={(e) => upd({ [k]: e.target.checked })} /><span><b>{label}</b></span></label>
  );
  return (
    <>
      <h3 className="sec" id="nt"><Icon n="bell" /> {t('nt_title')}</h3>
      <p className="empty">{t('nt_info')}</p>
      {iosBrowser && <p className="empty" style={{ color: 'var(--warn)' }}>{t('nt_ios')}</p>}
      <label className="opt"><input type="checkbox" checked={s.on && perm === 'granted'} disabled={!sup} onChange={(e) => upd({ on: e.target.checked })} /><span><b>{t('nt_on')}</b></span></label>
      {(msg || (s.on && perm === 'denied')) && <p className="empty" style={{ color: 'var(--warn)' }}>{msg || t('nt_denied')}</p>}
      {s.on && perm === 'granted' && (
        <>
          {chk('dayBefore', t('nt_dayBefore'))}
          <label className="fld" style={{ marginBottom: 8 }}><span>{t('nt_hours')}</span>
            <select id="nt-h" value={s.hoursBefore} onChange={(e) => upd({ hoursBefore: +e.target.value })}>
              {HOURS.map((h) => <option key={h} value={h}>{t('nt_hoursN', { n: h })}</option>)}
              <option value={0}>{t('nt_off')}</option>
            </select>
          </label>
          {chk('deposit', t('nt_deposit'))}
          {chk('backup', t('nt_backup'))}
          <button className="btn ghost" style={{ marginBottom: 8 }} onClick={async () => {
            if (app.pushOn && (await testPush('EventArs', t('nt_testB')))) return;
            showNow('EventArs', { body: t('nt_testB'), tag: 'test', icon: 'icon-192.png', data: { url: '#settings' } }).catch(() => setMsg(t('nt_unsupported')));
          }}><Icon n="bell" />{t('nt_test')}</button>
          <p className="empty" id="nt-mode">{app.pushOn ? t('nt_always') + (isIOS() && !standalone() ? ' ' + t('nt_iosClosed') : '') : cloudOn() ? t('nt_pushFail') : t('nt_limit')}</p>
        </>
      )}
    </>
  );
}

function AccountSection() {
  const app = useApp();
  const { t } = useI18n();
  const [armDel, setArmDel] = useState(false);
  const { auth, sync } = app;
  const time = (ms: number) => new Date(ms).toLocaleTimeString(app.i18n.loc, { hour: '2-digit', minute: '2-digit' });
  return (
    <>
      <h3 className="sec" id="acc"><Icon n="backup" /> {t('acc_title')}</h3>
      {!auth ? (
        <>
          <p className="empty">{t('acc_info')} {t('acc_local')}</p>
          {app.loginBusy ? <p className="empty" id="acc-busy">{t('acc_logging')}</p> : <GoogleButton />}
        </>
      ) : (
        <>
          <div className="kpi" style={{ marginBottom: 10 }} id="acc-card">
            <small>{t('acc_as', { e: '' }).replace(/[:\s]+$/, '')}</small>
            <b style={{ fontSize: 18, overflowWrap: 'anywhere' }}>{auth.email}</b>
            <small id="acc-status" style={{ marginTop: 6, color: sync.status === 'offline' ? 'var(--warn)' : sync.status === 'ok' ? 'var(--ok)' : undefined }}>
              {sync.status === 'offline' ? t('acc_offline') : sync.status === 'ok' ? t('acc_synced', { t: time(sync.at) }) : t('acc_syncing')}
            </small>
          </div>
          <div className="acts" style={{ marginBottom: 10, gridTemplateColumns: '1fr' }}>
            <button className="btn ghost" onClick={() => app.syncNow()}><Icon n="restoreI" />{t('acc_syncNow')}</button>
            <button className="btn ghost" onClick={() => app.logout().then(() => app.setAuth(null))}>{t('acc_out')}</button>
          </div>
          <p className="empty">{t('acc_outInfo')}</p>
          <button className="btn danger" style={{ marginBottom: 8 }} onClick={() => {
            if (!armDel) return setArmDel(true);
            app.deleteCloud().then(() => { app.setAuth(null); setArmDel(false); app.toast(t('acc_deleted')); }).catch(() => app.toast(t('acc_offline')));
          }}><Icon n="trash" />{armDel ? t('acc_delAsk') : t('acc_del')}</button>
        </>
      )}
      <p className="empty"><a href="privacy.html" target="_blank" rel="noopener" style={{ color: 'inherit' }}>{t('acc_privacy')}</a></p>
    </>
  );
}
