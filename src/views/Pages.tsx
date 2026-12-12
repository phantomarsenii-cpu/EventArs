import { useMemo, useRef, useState, type CSSProperties } from 'react';
import { useApp } from '../state';
import { LNAME, useI18n } from '../i18n';
import { CurrencySheet, LangSheet } from '../sheets/Pickers';
import { currencyName, currencySymbol } from '../lib/currency';
import { installNow, useInstallState } from '../components/InstallHelp';
import { TransferIn, TransferOut } from '../components/Transfer';
import { Icon, type IconName } from '../components/Icon';
import { Hall } from '../components/Hall';
import { EvCard } from '../components/EvCard';
import { byStart, clients, monthBookings, occDays, telOf } from '../lib/booking';
import { makeBackup, parseBackup } from '../lib/backup';
import { isDemo } from '../lib/demo';
import { pd, ymd } from '../lib/dates';
import { VenueForm } from '../sheets/VenueForm';
import { RestoreSheet } from '../sheets/Small';
import { TrashSheet } from '../sheets/Trash';
import { HOURS, type NotifySettings } from '../lib/notify';
import { isIOS, notifySupported, showNow, standalone } from '../lib/notifier';
import { cloudOn } from '../lib/api';
import { testPush } from '../lib/pushsub';
import { isDemoId } from '../db/db';
import { ContactLinks } from '../components/Contacts';
import { SalesSheet } from '../components/SalesReport';
import { receivedIn } from '../lib/pay';
import { insights, type Tip } from '../lib/insights';

/** Статистика месяца: суммы, загрузка помещений. */
export function Stats() {
  const app = useApp();
  const { t, money, monthName } = useI18n();
  const { cur, R, data } = app;
  const y = Math.floor(cur / 12), m = cur % 12, dim = new Date(y, m + 1, 0).getDate(), mb = monthBookings(data.bookings, y, m);
  const sum = (k: 'total' | 'paid') => mb.reduce((s, b) => s + (+b[k] || 0), 0), rev = sum('total'), got = sum('paid');
  const inM = receivedIn(data.bookings, y, m);
  const tips = useMemo(() => insights(data.bookings, data.venues, data.waits || [], app.today, { y, m }), [data, app.today, y, m]);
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
        <div className="kpi wide" id="st-in"><small>{t('kIn')}</small><b style={{ color: 'var(--ok)' }}>{money(inM.sum)}</b>
          {inM.undated > 0 && <small>{t('kInUndated', { s: money(inM.undated) })}</small>}</div>
      </div>
      <button className="btn ghost" id="rep-open" style={{ marginTop: 10 }} onClick={() => app.openSheet(<SalesSheet y={y} m={m} />, 'sales')}><Icon n="list" />{t('rep_btn')}</button>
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
      <Tips tips={tips} />
      <p className="note">{t('noDepositN', { n: mb.filter((b) => +b.deposit > 0 && +b.paid < +b.deposit).length })}</p>
    </>
  );
}

/** Подсказки по загрузке и цене (считаются по броням на устройстве). */
function Tips({ tips }: { tips: Tip[] }) {
  const { t, money, monthName, fmt, fmtDay } = useI18n();
  const wdName = (wd: number) => { const s = fmt(new Date(2026, 10, 1 + wd), { weekday: 'long' }) /* 1.11.2026 — воскресенье */; return s.charAt(0).toUpperCase() + s.slice(1); };
  const dm = (ds: string) => fmt(pd(ds), { day: 'numeric', month: 'short' });
  const card = (k: string, icon: IconName, title: string, text: string, tone = '') => (
    <div className={'tip ' + tone} key={k} data-tip={k}><span className="tip-ic"><Icon n={icon} /></span><span><b>{title}</b><small>{text}</small></span></div>
  );
  return (
    <>
      <h3 className="sec">{t('ins_title')}</h3>
      <div className="tips" id="tips">
        {tips.length ? tips.map((x, i) => {
          const k = x.kind + i;
          if (x.kind === 'hot') return card(k, 'trend', t('ins_hot', { m: monthName(x.y, x.m) + ' ' + x.y, wd: wdName(x.wd), p: x.pct }), t('ins_hotT'), 'up');
          if (x.kind === 'cold') return card(k, 'cal', t('ins_cold', { n: x.n }), t('ins_coldT', { d: x.dates.map(dm).join(', ').replace(/\.$/, '') }), 'down');
          if (x.kind === 'wait') return card(k, 'users', t('ins_wait', { d: fmtDay(pd(x.date)), n: x.n }), t('ins_waitT'), 'up');
          if (x.kind === 'best') return card(k, 'star', t('ins_best', { m: monthName(x.y, x.m) + ' ' + x.y, s: money(x.sum) }), t('ins_bestT'));
          return card(k, 'stats', t(x.pct > 0 ? 'ins_yoyUp' : 'ins_yoyDown', { m: monthName(x.y, x.m), p: Math.abs(x.pct) }), t('ins_yoyT'), x.pct > 0 ? 'up' : 'down');
        }) : <p className="empty">{t('ins_none')}</p>}
      </div>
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
      <div className="hd"><h2>{t('nav_venues')}</h2>{app.can.venues && <button className="btn pri" onClick={() => app.openSheet(<VenueForm />, 'venue')}><Icon n="plus" />{t('addVenue')}</button>}</div>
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
      <p className="note">{t(cloudOn() ? 'demoCloud' : 'demo')}</p>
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
export async function saveFile(blob: Blob, name: string): Promise<boolean> {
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
  return (
    <>
      <div className="hd"><h2>{t('nav_settings')}</h2></div>
      <InstallSection />
      <h3 className="sec" id="bk">{t('backupTitle')}</h3>
      <div className="kpi" style={{ marginBottom: 10 }}>
        <small>{t('lastBackup', { d: '' }).replace(/[:\s]+$/, '')}</small>
        <b style={{ color: app.needBk ? 'var(--warn)' : 'var(--ok)' }}>{app.lastBackup ? fmtDay(new Date(app.lastBackup)) : t('never')}</b>
        <small style={{ marginTop: 6 }}>{plural(data.venues.length, 'venue')} · {plural(data.bookings.length, 'booking')}</small>
      </div>
      <div className="acts" style={{ marginBottom: 10, gridTemplateColumns: '1fr' }}>
        <button className="btn pri" onClick={backup}><Icon n="backup" />{t('backupNow')}</button>
        {app.can.data && <label className="btn ghost" style={{ cursor: 'pointer' }}><Icon n="restoreI" />{t('restoreFile')}
          <input type="file" ref={file} accept=".json,application/json" hidden onChange={(e) => { restore(e.target.files?.[0]); e.target.value = ''; }} />
        </label>}
      </div>
      <p className="empty">{t('backupHow')} {t('importHint')}</p>
      <h3 className="sec" id="tf"><Icon n="sync" /> {t('tf_title')}</h3>
      <p className="empty">{t('tf_outS')}</p>
      <TransferOut />
      {app.can.data && (
        <>
          <b style={{ display: 'block', margin: '14px 0 6px' }}>{t('tf_inTitle')}</b>
          <p className="empty">{t('tf_inS2')}</p>
          <TransferIn />
        </>
      )}
      <NotifySection />
      <h3 className="sec">{t('tourTitle')}</h3>
      <p className="empty">{t('tourInfo')}</p>
      <button className="btn ghost" style={{ marginBottom: 8 }} onClick={() => app.setTourOn(true)}><Icon n="tour" />{t('tourAgain')}</button>
      <h3 className="sec"><Icon n="globe" /> {t('langTitle')}</h3>
      <button className="li" id="set-lang" onClick={() => app.openSheet(<LangSheet />, 'lang')}>
        <span className="av"><Icon n="globe" /></span>
        <span><b>{LNAME[app.lang]}</b><small>{langPref === 'auto' ? t('auto') : t('change')}</small></span><Icon n="r" />
      </button>
      <h3 className="sec" id="cur">{t('cur_title')}</h3>
      <button className="li" id="set-cur" disabled={!!app.company && !app.can.team} onClick={() => app.openSheet(<CurrencySheet />, 'cur')}>
        <span className="av" style={{ fontSize: currencySymbol(app.currency, app.i18n.loc).length > 2 ? 13 : 18 }}>{currencySymbol(app.currency, app.i18n.loc)}</span>
        <span><b>{currencyName(app.currency, app.i18n.loc).replace(/^./, (c) => c.toUpperCase())}</b><small>{app.currency + (app.companyCurrency ? '' : ' · ' + t('auto'))}</small></span>
        {(!app.company || app.can.team) && <Icon n="r" />}
      </button>
      <p className="empty">{app.company && !app.can.team ? t('cur_ownerOnly') : t('cur_info')}</p>
      <h3 className="sec" id="ct"><Icon n="mail" /> {t('ct_title')}</h3>
      <p className="empty">{t('ct_info')}</p>
      <ContactLinks />
      <h3 className="sec">{t('calTitle2')}</h3>
      <p className="empty">{t('calInfo', { a: app.R.y0 - 1, b: app.R.y0 + 10 })}</p>
      {app.can.data && <>
      <h3 className="sec">{t('dataTitle')}</h3>
      <p className="empty">{demo ? t('demoNow') : t(cloudOn() ? 'demoCloud' : 'demo')}</p>
      {demo && <button className="btn ghost" onClick={() => app.removeDemo().then(() => { app.setSel(new Set()); app.toast(t('demoDeleted')); })}><Icon n="trash" />{t('demoDel')}</button>}
      {empty && <button className="btn ghost" onClick={() => app.loadDemo().then(() => app.toast(t('resetDone')))}>{t('reset')}</button>}
      {!isDemo(data) && !empty && (
        <button className="btn danger" onClick={() => {
          if (!armClear) return setArmClear(true);
          app.clearAll().then(() => { setArmClear(false); app.setSel(new Set()); app.toast(t('cleared')); });
        }}><Icon n="trash" />{armClear ? t(app.auth ? 'clearAskCloud' : 'clearAsk') : t('clearData')}</button>
      )}
      </>}
      {app.auth && app.company && (app.can.create || app.can.venues) && <>
        <h3 className="sec" id="bin"><Icon n="trash" /> {t('bin_title')}</h3>
        <button className="li" id="set-bin" onClick={() => app.openSheet(<TrashSheet />, 'bin')}>
          <span className="av"><Icon n="restoreI" /></span>
          <span><b>{t('bin_title')}</b><small>{t('bin_sub')}</small></span><Icon n="r" />
        </button>
      </>}
    </>
  );
}

/** «Добавить на главный экран» — первым в Настройках, пока приложение открыто в браузере. */
function InstallSection() {
  const app = useApp();
  const { t } = useI18n();
  const st = useInstallState();
  return (
    <>
      <h3 className="sec" id="inst">{t('in_title')}</h3>
      {st.installed ? <p className="empty" id="in-done" style={{ color: 'var(--ok)' }}>{t('in_done')}</p> : (
        <>
          <p className="empty">{t('in_addS')} {t('installHint')}</p>
          <button className="btn pri" id="in-add" style={{ marginBottom: 8 }} onClick={() => installNow(app.openSheet)}><Icon n="plus" />{t('in_add')}</button>
        </>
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

