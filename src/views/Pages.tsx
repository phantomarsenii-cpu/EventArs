import { useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useWinter } from '../components/Winter';
import { setWinter, winterSeason } from '../lib/winter';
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
import { isDemo } from '../lib/demo';
import { pd, ymd } from '../lib/dates';
import { VenueForm } from '../sheets/VenueForm';
import { BackupSheet } from '../sheets/Backup';
import { TrashSheet } from '../sheets/Trash';
import { HOURS, type NotifySettings } from '../lib/notify';
import { isIOS, notifySupported, showNow, standalone } from '../lib/notifier';
import { cloudOn } from '../lib/api';
import { testPush } from '../lib/pushsub';
import { isDemoId } from '../db/db';
import { ContactsSheet } from '../components/Contacts';
import { SalesSheet } from '../components/SalesReport';
import { receivedIn } from '../lib/pay';
import type { Booking } from '../lib/types';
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
  const noDep = mb.filter((b) => +b.deposit > 0 && +b.paid < +b.deposit).sort(byStart);
  const [allV, setAllV] = useState(false);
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
      <h3 className="sec set-g">{t('st_docs')}</h3>
      <button className="li" id="rep-open" onClick={() => app.openSheet(<SalesSheet y={y} m={m} />, 'sales')}>
        <span className="av"><Icon n="list" /></span><span><b>{t('rep_btn')}</b><small>{t('rep_btnS')}</small></span><Icon n="r" />
      </button>
      {noDep.length > 0 && (
        <button className="li" id="st-nodep" onClick={() => app.openSheet(<NoDepositSheet ids={noDep.map((b) => b.id)} title={monthName(y, m) + ' ' + y} />, 'nodep')}>
          <span className="av" style={{ color: 'var(--warn)' }}><Icon n="clock" /></span><span><b>{t('nd_title')}</b><small>{t('nd_sub', { n: noDep.length })}</small></span><Icon n="r" />
        </button>
      )}
      <h3 className="sec">{t('occupancy')}</h3>
      <div className="bars">
        {(allV ? data.venues : data.venues.slice(0, 5)).map((v) => {
          const n = occDays(data.bookings, v.id, y, m);
          return (
            <div className="bar" key={v.id} style={{ '--c': v.color } as CSSProperties}>
              <b>{v.name}</b><div className="tr"><i style={{ width: Math.round((n / dim) * 100) + '%' }} /></div><small>{t('daysOf', { a: n, b: dim })}</small>
            </div>
          );
        })}
      </div>
      {!allV && data.venues.length > 5 && <button className="btn ghost" style={{ width: '100%', marginTop: 8 }} onClick={() => setAllV(true)}>{t('cl_all', { n: data.venues.length })}</button>}
      <Tips tips={tips} />
    </>
  );
}

/** Подсказки по загрузке и цене (считаются по броням на устройстве). */
/** Брони месяца, где задаток ещё не внесён: открыть бронь — внести оплату или написать клиенту. */
function NoDepositSheet({ ids, title }: { ids: string[]; title: string }) {
  const app = useApp();
  const { t } = useI18n();
  const list = app.data.bookings.filter((b) => ids.includes(b.id) && +b.deposit > 0 && +b.paid < +b.deposit).sort(byStart);
  return (
    <>
      <h2>{t('nd_title')}</h2>
      <p className="acc-note" style={{ marginTop: 4 }}>{title} · {t('nd_hint')}</p>
      {list.length ? <ShowMore list={list} /> : <p className="empty">{t('nd_none')}</p>}
    </>
  );
}

function Tips({ tips }: { tips: Tip[] }) {
  const { t, money, monthName, fmt, fmtDay } = useI18n();
  const wdName = (wd: number) => { const s = fmt(new Date(2026, 10, 1 + wd), { weekday: 'long' }) /* 1.11.2026 — воскресенье */; return s.charAt(0).toUpperCase() + s.slice(1); };
  const dm = (ds: string) => fmt(pd(ds), { day: 'numeric', month: 'short' });
  const [all, setAll] = useState(false);
  const card = (k: string, icon: IconName, title: string, text: string, tone = '') => (
    <div className={'tip ' + tone} key={k} data-tip={k}><span className="tip-ic"><Icon n={icon} /></span><span><b>{title}</b><small>{text}</small></span></div>
  );
  return (
    <>
      <h3 className="sec">{t('ins_title')}</h3>
      <div className="tips" id="tips">
        {tips.length ? (all ? tips : tips.slice(0, 2)).map((x, i) => {
          const k = x.kind + i;
          if (x.kind === 'hot') return card(k, 'trend', t('ins_hot', { m: monthName(x.y, x.m) + ' ' + x.y, wd: wdName(x.wd), p: x.pct }), t('ins_hotT'), 'up');
          if (x.kind === 'cold') return card(k, 'cal', t('ins_cold', { n: x.n }), t('ins_coldT', { d: x.dates.map(dm).join(', ').replace(/\.$/, '') }), 'down');
          if (x.kind === 'wait') return card(k, 'users', t('ins_wait', { d: fmtDay(pd(x.date)), n: x.n }), t('ins_waitT'), 'up');
          if (x.kind === 'best') return card(k, 'star', t('ins_best', { m: monthName(x.y, x.m) + ' ' + x.y, s: money(x.sum) }), t('ins_bestT'));
          return card(k, 'stats', t(x.pct > 0 ? 'ins_yoyUp' : 'ins_yoyDown', { m: monthName(x.y, x.m), p: Math.abs(x.pct) }), t('ins_yoyT'), x.pct > 0 ? 'up' : 'down');
        }) : <p className="empty">{t('ins_none')}</p>}
        {!all && tips.length > 2 && <button className="btn ghost" id="tips-all" style={{ width: '100%' }} onClick={() => setAll(true)}>{t('cl_all', { n: tips.length })}</button>}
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
  const on = data.venues.filter((v) => v.on), off = data.venues.filter((v) => !v.on);
  const row = (v: (typeof data.venues)[number]) => (
    <button key={v.id} className={'li vrow' + (v.on ? '' : ' off')} data-id={v.id} onClick={() => app.openSheet(<VenueSheet id={v.id} />, 'venue-view')}>
      <span className="vth" style={{ '--c': v.color } as CSSProperties}><Hall v={v} /><i><Icon n={v.icon || 'venues'} /></i></span>
      <span style={{ minWidth: 0 }}><b>{v.name}</b><small>{t('upTo', { n: v.cap })} · {t('bookingsMonth', { n: mb.filter((b) => b.venue === v.id).length })}</small></span>
      <Icon n="r" />
    </button>
  );
  return (
    <>
      <div className="hd pg"><h2>{t('nav_venues')}</h2>{app.can.venues && <button className="btn pri" id="v-add" onClick={() => app.openSheet(<VenueForm />, 'venue')}><Icon n="plus" />{t('addVenue')}</button>}</div>
      {!data.venues.length && <p className="empty">{t('emptyVenues')}</p>}
      <div className="vlist">{on.map(row)}</div>
      {off.length > 0 && <><h3 className="sec set-g">{t('vl_off')}</h3><div className="vlist">{off.map(row)}</div></>}
      <p className="set-foot">{t(cloudOn() ? 'demoCloud' : 'demo')}</p>
    </>
  );
}

/** Помещение: фото, вместимость, оснащение, ближайшие брони; «Изменить» — форма. */
function VenueSheet({ id }: { id: string }) {
  const app = useApp();
  const { t } = useI18n();
  const v = app.data.venues.find((x) => x.id === id);
  if (!v) return null;
  const today = ymd(new Date());
  const next = app.data.bookings.filter((b) => b.venue === id && b.status !== 'cancelled' && b.date >= today).sort(byStart);
  return (
    <>
      <div className="hero" style={{ height: 150, marginBottom: 12 }}><Hall v={v} /><div className="tg"><span className="vtag" style={{ '--c': v.color } as CSSProperties}>{v.name}</span></div></div>
      <h2 style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Icon n={v.icon || 'venues'} />{v.name}</h2>
      <p className="acc-note" style={{ marginTop: 4 }}>{t('upTo', { n: v.cap })}{!v.on && ' · ' + t('disabled')}</p>
      {v.desc && <p style={{ margin: '8px 0' }}>{v.desc}</p>}
      {v.feat.length > 0 && <div className="tags" style={{ marginBottom: 6 }}>{v.feat.map((f) => <span key={f}>{t(('fe_' + f) as 'fe_tables')}</span>)}</div>}
      <h3 className="sec set-g">{t('vl_next')}{next.length ? ' · ' + next.length : ''}</h3>
      {next.length ? <ShowMore list={next} /> : <p className="empty">{t('vl_none')}</p>}
      {app.can.venues && <button className="btn ghost" id="v-edit" style={{ width: '100%', marginTop: 10 }} onClick={() => app.openSheet(<VenueForm id={id} />, 'venue')}><Icon n="edit" />{t('edit')}</button>}
    </>
  );
}

/** Первые 3 брони и кнопка «Показать все». */
function ShowMore({ list }: { list: Booking[] }) {
  const { t } = useI18n();
  const [all, setAll] = useState(false);
  return (
    <>
      {(all ? list : list.slice(0, 3)).map((b) => <EvCard key={b.id} b={b} />)}
      {!all && list.length > 3 && <button className="btn ghost" style={{ width: '100%' }} onClick={() => setAll(true)}>{t('cl_all', { n: list.length })}</button>}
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
  // по первой букве — легче листать длинный список
  const groups: [string, typeof l][] = [];
  for (const c of l) {
    const ch = (c.name.trim().charAt(0) || '#').toLocaleUpperCase(loc);
    const g = groups[groups.length - 1];
    if (g && g[0] === ch) g[1].push(c); else groups.push([ch, [c]]);
  }
  const big = !ql && l.length > 12;
  return (
    <>
      <div className="hd pg"><h2>{t('nav_clients')}</h2></div>
      <input className="srch" id="q" type="search" autoComplete="off" placeholder={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
      {l.length > 0 && <h3 className="sec set-g">{t('cl_count', { n: l.length })}</h3>}
      <div className="list" id="clist">
        {l.length ? groups.map(([ch, cs]) => (
          <div key={ch}>
            {big && <div className="cl-let">{ch}</div>}
            {cs.map((c) => (
              <button className="li" key={c.k} onClick={() => app.openSheet(<ClientSheet k={c.k} />, 'client')}>
                <span className="av">{c.name.split(/\s+/).map((w) => w[0] || '').join('').slice(0, 2).toUpperCase()}</span>
                <span style={{ minWidth: 0 }}><b>{c.name}</b><small>{plural(c.list.length, 'booking')}</small></span>
                <b style={{ whiteSpace: 'nowrap' }}>{money(c.sum)}</b>
              </button>
            ))}
          </div>
        )) : <p className="empty">{t('noClients')}</p>}
      </div>
    </>
  );
}

/** Клиент: телефон с кнопкой звонка, итоги, ближайшие и прошлые брони (по 3, остальные по кнопке). */
function ClientSheet({ k }: { k: string }) {
  const app = useApp();
  const { t, money, loc } = useI18n();
  const c = clients(app.data.bookings, loc).find((x) => x.k === k);
  if (!c) return null;
  const today = ymd(new Date());
  const sorted = [...c.list].sort(byStart);
  const next = sorted.filter((b) => b.date >= today), past = sorted.filter((b) => b.date < today).reverse();
  return (
    <>
      <h2>{c.name}</h2>
      {c.phone && <div className="rows"><div className="r"><Icon n="phone" /><span>{c.phone}</span><a className="callb" href={'tel:' + telOf(c.phone)} aria-label={t('call')}><Icon n="phone" /></a></div></div>}
      <div className="kpis" style={{ marginTop: 10 }}>
        <div className="kpi"><small>{t('kBookings')}</small><b>{c.list.length}</b></div>
        <div className="kpi"><small>{t('kRevenue')}</small><b>{money(c.sum)}</b></div>
      </div>
      {next.length > 0 && <><h3 className="sec set-g">{t('vl_next')} · {next.length}</h3><ShowMore list={next} /></>}
      {past.length > 0 && <><h3 className="sec set-g">{t('cl_past')} · {past.length}</h3><ShowMore list={past} /></>}
    </>
  );
}


/** Настройки: короткий список разделов, подробности открываются панелью снизу. */
export function Settings() {
  const app = useApp();
  const { t, fmtDay } = useI18n();
  const { data, langPref } = app;
  const inst = useInstallState();
  const open = (n: ReactNode, k: string) => app.openSheet(n, k);
  const row = (id: string, icon: IconName, title: string, sub: ReactNode, onClick: () => void, cls = '') => (
    <button className={'li ' + cls} id={id} onClick={onClick}>
      <span className="av"><Icon n={icon} /></span><span><b>{title}</b><small>{sub}</small></span><Icon n="r" />
    </button>
  );
  const curSym = currencySymbol(app.currency, app.i18n.loc), curLocked = !!app.company && !app.can.team;
  const winter = useWinter();
  const ntOn = app.notify.on && notifySupported() && Notification.permission === 'granted';
  return (
    <>
      <div className="hd pg"><h2>{t('nav_settings')}</h2></div>
      <h3 className="sec set-g">{t('sg_main')}</h3>
      {row('set-lang', 'globe', t('langTitle'), LNAME[app.lang] + (langPref === 'auto' ? ' · ' + t('auto') : ''), () => open(<LangSheet />, 'lang'))}
      <button className="li" id="set-cur" disabled={curLocked} onClick={() => open(<CurrencySheet />, 'cur')}>
        <span className="av" style={{ fontSize: curSym.length > 2 ? 13 : 18 }}>{curSym}</span>
        <span><b>{t('cur_title')}</b><small>{currencyName(app.currency, app.i18n.loc).replace(/^./, (c) => c.toUpperCase()) + (curLocked ? ' · ' + t('cur_ownerOnlyS') : '')}</small></span>
        {!curLocked && <Icon n="r" />}
      </button>
      {row('set-nt', 'bell', t('nt_title'), ntOn ? t('sg_on') : t('sg_off'), () => open(<NotifySection />, 'notify'))}
      {winterSeason() && row('set-winter', 'snow', t('wt_title'), winter ? t('sg_on') : t('sg_off'), () => setWinter(!winter))}
      <h3 className="sec set-g">{t('dataTitle')}</h3>
      {row('set-bk', 'backup', t('backupTitle'), <span style={{ color: app.needBk ? 'var(--warn)' : undefined }}>{t('lastBackup', { d: app.lastBackup ? fmtDay(new Date(app.lastBackup)) : t('never') })}</span>, () => open(<BackupSheet />, 'backup'))}
      {row('set-tf', 'sync', t('tf_title'), t('sg_tfS'), () => open(<TransferSheet />, 'transfer'))}
      {app.auth && app.company && (app.can.create || app.can.venues) && row('set-bin', 'restoreI', t('bin_title'), t('bin_sub'), () => open(<TrashSheet />, 'bin'))}
      {app.can.data && row('set-data', 'trash', t('sg_dataT'), isDemo(data) || data.venues.some((v) => isDemoId(v.id)) ? t('demoDel') : t('sg_dataS'), () => open(<DataSheet />, 'data'))}
      <h3 className="sec set-g">{t('sg_help')}</h3>
      {!inst.installed && row('set-inst', 'plus', t('in_add'), t('sg_instS'), () => installNow(app.openSheet))}
      {row('set-tour', 'tour', t('tourAgain'), t('tourInfo'), () => app.setTourOn(true))}
      {row('set-ct', 'mail', t('ct_title'), t('sg_ctS'), () => open(<ContactsSheet />, 'contacts'), 'desk-only')}
      <p className="empty set-foot">{t('calInfo', { a: app.R.y0 - 1, b: app.R.y1 })}</p>
    </>
  );
}

/** Перенос броней кодом на другое устройство. */
function TransferSheet() {
  const app = useApp();
  const { t } = useI18n();
  return (
    <>
      <h2 id="tf">{t('tf_title')}</h2>
      <p className="empty">{t('tf_outS')}</p>
      <TransferOut />
      {app.can.data && (
        <>
          <b style={{ display: 'block', margin: '14px 0 6px' }}>{t('tf_inTitle')}</b>
          <p className="empty">{t('tf_inS2')}</p>
          <TransferIn />
        </>
      )}
    </>
  );
}

/** Примеры и удаление всех данных. */
function DataSheet() {
  const app = useApp();
  const { t } = useI18n();
  const { data } = app;
  const [armClear, setArmClear] = useState(false);
  const demo = data.venues.some((v) => isDemoId(v.id)) || data.bookings.some((b) => isDemoId(b.id)), empty = !data.venues.length && !data.bookings.length;
  const done = (msg: string) => { app.setSel(new Set()); app.closeSheet(); app.toast(msg); };
  return (
    <>
      <h2>{t('sg_dataT')}</h2>
      <p className="empty">{demo ? t('demoNow') : t(cloudOn() ? 'demoCloud' : 'demo')}</p>
      <div className="acts" style={{ gridTemplateColumns: '1fr' }}>
        {demo && <button className="btn ghost" onClick={() => app.removeDemo().then(() => done(t('demoDeleted')))}><Icon n="trash" />{t('demoDel')}</button>}
        {empty && <button className="btn ghost" onClick={() => app.loadDemo().then(() => done(t('resetDone')))}>{t('reset')}</button>}
        {!isDemo(data) && !empty && (
          <button className="btn danger" id="data-clear" onClick={() => {
            if (!armClear) return setArmClear(true);
            app.clearAll().then(() => { setArmClear(false); done(t('cleared')); });
          }}><Icon n="trash" />{armClear ? t(app.auth ? 'clearAskCloud' : 'clearAsk') : t('clearData')}</button>
        )}
      </div>
    </>
  );
}

/** «Добавить на главный экран» — первым в Настройках, пока приложение открыто в браузере. */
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
      <h2 id="nt">{t('nt_title')}</h2>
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

