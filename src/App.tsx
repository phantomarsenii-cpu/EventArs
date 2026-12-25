import { demoMode } from './db/db';
import { Garland, LogoImg } from './components/Winter';
import { useEffect, useRef } from 'react';
import { useApp, type View } from './state';
import { useI18n } from './i18n';
import { Icon, type IconName } from './components/Icon';
import { LangMenu } from './components/LangMenu';
import { Sheet } from './components/Sheet';
import { Toast } from './components/Toast';
import { NEWS, Tour } from './components/Tour';
import { Calendar } from './views/Calendar';
import { Clients, Settings, Stats, Venues } from './views/Pages';
import { Account } from './views/Account';
import { Admin, adminTitle } from './views/Admin';
import { BillingBanner } from './components/Subscription';
import { JoinSheet, Team } from './views/Team';
import { claimTransfer, clearTransfer } from './lib/moved';
import { fetchTransfer } from './lib/transfer';
import { cloudOn } from './lib/api';
import { BookingForm } from './sheets/BookingForm';
import { BellSheet } from './sheets/BellSheet';
import { AnnSheet } from './components/AnnSheet';
import { MoreSheet } from './sheets/Small';
import { freeWaits } from './lib/waits';
import { reminders } from './lib/booking';
import { addD, ymd } from './lib/dates';
import { prefs } from './lib/prefs';
import { enter, motion } from './lib/motion';
import { usePageScroll } from './lib/pageScroll';

const VIEWS_D: [View, IconName, Parameters<ReturnType<typeof useI18n>['t']>[0]][] = [
  ['cal', 'cal', 'nav_cal'], ['venues', 'venues', 'nav_venues'], ['clients', 'clients', 'nav_clients'], ['stats', 'stats', 'nav_stats'], ['settings', 'settings', 'nav_settings'], ...(cloudOn() ? [['team', 'team', 'nav_team'] as [View, IconName, 'nav_team'], ['account', 'account', 'nav_account'] as [View, IconName, 'nav_account']] : []),
];

export function App() {
  const app = useApp();
  const { t, plural, fmtDay } = useI18n();
  const { data } = app;
  // «Только календарь»: разделы «Клиенты» и «Статистика» закрыты — вместо них календарь
  const view = !app.can.clients && (app.view === 'clients' || app.view === 'stats') ? 'cal' : app.view;
  const viewRef = useRef<HTMLElement>(null);
  usePageScroll(app.sheet.open || !!app.tourOn);

  useEffect(() => { enter(viewRef.current); }, [view]);

  // брони, перенесённые со старого адреса приложения
  useEffect(() => {
    const code = app.ready && claimTransfer();
    if (!code) return;
    fetchTransfer(code)
      .then((d) => (d ? app.mergeData(d).then((n) => app.toast(t('mv_done', { n }))) : app.toast(t('tf_bad'))))
      .then(clearTransfer, () => app.toast(t('tf_err')));
  }, [app.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // пришли по приглашению — сразу окно: вход через Google и «Принять»
  useEffect(() => {
    if (!app.ready || !app.invite) return;
    const id = setTimeout(() => app.openSheet(<JoinSheet token={app.invite!} />, 'join'), 400);
    return () => clearTimeout(id);
  }, [app.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // первый запуск — обучение
  useEffect(() => {
    if (!app.ready || demoMode() || app.guest || (prefs.get('tourDone') && prefs.get(NEWS))) return;
    // обучение уже пройдено — короткое «Что нового»
    const id = setTimeout(() => app.setTourOn(prefs.get('tourDone') ? 'news' : true), motion() ? 650 : 0);
    return () => clearTimeout(id);
  }, [app.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const newB = () => {
    if (!app.can.create) return app.deny();
    if (!app.guest && !data.venues.some((v) => v.on)) { app.toast(t('needVenue')); app.go('venues'); return; }
    app.openSheet(<BookingForm />, 'form-new');
  };
  const more = () => app.openSheet(<MoreSheet />, 'more');
  const badge = reminders(data.bookings, Date.now(), app.dismissed).length + freeWaits(data.waits || [], data.bookings, data.venues, app.today, app.dismissed).length + (app.bkRem ? 1 : 0);
  const tn = data.bookings.filter((b) => b.status !== 'cancelled' && b.date === app.today).length;
  const yn = data.bookings.filter((b) => b.status !== 'cancelled' && b.date === ymd(addD(app.now, -1))).length, df = tn - yn;
  const bkText = t('lastBackup', { d: app.lastBackup ? fmtDay(new Date(app.lastBackup)) : t('never') });

  const cl = app.can.clients; // без клиентов, статистики, листа ожидания и напоминаний
  const page = { cal: <Calendar />, stats: <Stats />, venues: <Venues />, clients: <Clients />, settings: <Settings />, account: <Account />, team: <Team />, admin: <Admin /> }[view];

  return (
    <>
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
        <defs>
          <linearGradient id="lgA" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#A855F7" /><stop offset=".55" stopColor="#6738F5" /><stop offset="1" stopColor="#168BFF" /></linearGradient>
          <radialGradient id="lgB" cx=".35" cy=".35"><stop offset="0" stopColor="#E9E3FF" /><stop offset=".5" stopColor="#8F6BFF" /><stop offset="1" stopColor="#3D2B9E" /></radialGradient>
        </defs>
      </svg>
      <div className="app">
        <aside className="side">
          <div className="brand"><LogoImg /><b>EventArs</b><small>{t('tagline')}</small></div>
          <nav id="snav">
            {VIEWS_D.filter(([k]) => cl || (k !== 'clients' && k !== 'stats')).map(([k, i, l]) => <button key={k} data-v={k} aria-current={view === k ? 'page' : undefined} onClick={() => app.go(k)}><Icon n={i} /><span>{t(l)}</span></button>)}
          </nav>
          <svg className="beams" viewBox="0 0 236 220" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="bm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8F6BFF" stopOpacity=".9" /><stop offset="1" stopColor="#8F6BFF" stopOpacity="0" /></linearGradient>
              <linearGradient id="bm2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#168BFF" stopOpacity=".9" /><stop offset="1" stopColor="#168BFF" stopOpacity="0" /></linearGradient>
            </defs>
            <path d="M60 0h6l50 220H20z" fill="url(#bm)" /><path d="M170 0h6l40 220h-90z" fill="url(#bm2)" /><path d="M118 0h4l30 220H90z" fill="url(#bm)" opacity=".6" />
          </svg>
          <div className="tcard" id="tcard"><Icon n="trend" /><span className="mute">{t('today')}</span><b>{plural(tn, 'booking')}</b><small>{t('vsYesterday', { s: (df >= 0 ? '+' : '−') + Math.abs(df) })}</small></div>
          {app.auth ? (
            <button className="user" style={{ width: '100%', textAlign: 'left' }} onClick={() => app.go('account')}>
              <span className="av" id="uav" style={{ background: 'var(--grad)', color: '#fff', fontWeight: 800 }}>{(app.auth.name || app.auth.email).trim().charAt(0).toUpperCase()}</span>
              <div style={{ minWidth: 0 }}><b style={{ display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{app.auth.name || app.auth.email}</b>
                <small id="ubk" style={{ color: app.sync.status === 'offline' ? 'var(--warn)' : undefined }}>{app.activeCompany && app.company ? app.company.name + ' · ' : ''}{app.sync.status === 'offline' ? t('acc_offline').split(' — ')[0] : app.sync.status === 'syncing' ? t('acc_syncing') : t('acc_synced', { t: app.sync.at ? new Date(app.sync.at).toLocaleTimeString(app.i18n.loc, { hour: '2-digit', minute: '2-digit' }) : '' }).replace(/ · $/, '')}</small></div>
            </button>
          ) : cloudOn() ? (
            <button className="user" style={{ width: '100%', textAlign: 'left' }} onClick={() => app.go('account')}>
              <span className="av" id="uav"><Icon n="account" /></span><div><b>{t('acc_signin')}</b><small id="ubk">{t('acc_onlyHere')}</small></div>
            </button>
          ) : (
            <button className="user" style={{ width: '100%', textAlign: 'left' }} onClick={() => app.go('settings')}>
              <span className="av" id="uav"><Icon n="backup" /></span><div><b>{t('deviceData')}</b><small id="ubk">{bkText}</small></div>
            </button>
          )}
        </aside>
        <div className="col">
          <header className="top">
            <Garland />
            <button className="ib" id="menuB" aria-label={t('nav_more')} onClick={more}><Icon n="menu" /></button>
            <div className="logo"><LogoImg /><span>Event<em>Ars</em></span></div>
            <h1 id="ttl">{view === 'admin' ? adminTitle(app.lang) : t(view === 'cal' ? 'calTitle' : ('nav_' + view) as 'nav_stats')}</h1>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <LangMenu />
              {cl && <button className="ib bx" id="bell" aria-label={t('reminders')} onClick={() => app.openSheet(<BellSheet />, 'bell')}>
                <Icon n="bell" /><span className="badge" id="bdg">{badge || ''}</span>
              </button>}
            </div>
          </header>
          <main id="main">
            {app.ready && <BillingBanner />}
            <section className="view on" id={'v-' + view} key={view} ref={viewRef}>{app.ready ? page : null}</section>
          </main>
          <nav className={'tabs' + (cl ? '' : ' t3')} id="tabs">
            <button aria-current={view === 'cal' || view === 'stats' ? 'page' : undefined} onClick={() => app.go('cal')}><Icon n="home" /><span>{t('nav_home')}</span></button>
            {cl && <button aria-current={view === 'clients' ? 'page' : undefined} onClick={() => app.go('clients')}><Icon n="clients" /><span>{t('nav_clients')}</span></button>}
            {cl && <button className="tadd" aria-label={t('newBooking')} onClick={newB}><span className="pl"><Icon n="plus" /></span><span>{t('add')}</span></button>}
            <button aria-current={view === 'venues' ? 'page' : undefined} onClick={() => app.go('venues')}><Icon n="venues" /><span>{t('nav_venues')}</span></button>
            <button data-act="more" aria-current={view === 'settings' || view === 'account' || view === 'team' ? 'page' : undefined} onClick={more}><Icon n="more" /><span>{t('nav_more')}</span></button>
          </nav>
        </div>
      </div>
      <Sheet />
      <Toast />
      <Tour />
      <AnnWatch />
    </>
  );
}

/** Новое сообщение от разработчика — показать окном, когда ничего другого не открыто. Показанное считается прочитанным. */
function AnnWatch() {
  const app = useApp();
  const unread = app.anns.filter((a) => !a.read);
  const busy = app.sheet.open || app.tourOn || !app.ready || !!document.querySelector('.tour.on');
  useEffect(() => {
    if (!unread.length || busy) return;
    const tm = window.setTimeout(() => {
      app.openSheet(<AnnSheet list={unread} />, 'ann');
      app.readAnns(unread.map((a) => a.id));
    }, 1200);
    return () => clearTimeout(tm);
  }, [unread.map((a) => a.id).join(), busy]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
