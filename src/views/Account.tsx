import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useApp } from '../state';
import { AnnSheet } from '../components/AnnSheet';
import { annText } from '../lib/announce';
import { useI18n } from '../i18n';
import { Icon, type IconName } from '../components/Icon';
import { privacyHref } from '../lib/contacts';
import { GoogleButton } from '../components/GoogleButton';
import { db } from '../db/db';
import { cloudCounts, reloadFromCloud } from '../lib/sync';
import { SubscriptionCard, useSubLine } from '../components/Subscription';

/** Раздел «Аккаунт»: вход через Google и всё про синхронизацию с облаком. */
export function Account() {
  const app = useApp();
  const { t } = useI18n();
  return (
    <>
      <div className="hd pg"><h2>{t('nav_account')}</h2></div>
      {app.auth ? <SignedIn /> : <SignedOut />}
      <p className="empty" style={{ marginTop: 18 }}><a href={privacyHref(app.i18n.lang)} target="_blank" rel="noopener" style={{ color: 'inherit' }}>{t('acc_privacy')}</a></p>
    </>
  );
}

function SignedOut() {
  const app = useApp();
  const { t } = useI18n();
  const why = (i: 'cloud' | 'venues' | 'sync', k: 'acc_why1' | 'acc_why2' | 'acc_why3') => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '8px 2px' }}>
      <span style={{ width: 40, height: 40, flex: 'none', borderRadius: 12, background: 'var(--grad)', color: '#fff', display: 'grid', placeItems: 'center' }}><Icon n={i} /></span>
      <span style={{ fontWeight: 600, lineHeight: 1.35 }}>{t(k)}</span>
    </div>
  );
  return (
    <>
      <p className="empty" id="acc">{t('acc_info')}</p>
      <div style={{ margin: '4px 0 14px' }}>
        {why('cloud', 'acc_why1')}
        {why('venues', 'acc_why2')}
        {why('sync', 'acc_why3')}
      </div>
      {app.loginBusy ? <p className="empty" id="acc-busy">{t('acc_logging')}</p> : <GoogleButton />}
      <p className="empty" style={{ color: 'var(--warn)' }}>{t('acc_local')}</p>
    </>
  );
}

function SignedIn() {
  const app = useApp();
  const { t } = useI18n();
  const { auth, sync } = app;
  const sub = useSubLine();
  const time = (ms: number) => new Date(ms).toLocaleString(app.i18n.loc, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const status =
    sync.status === 'syncing' ? t('acc_syncing')
    : sync.status === 'offline' ? t('acc_offline')
    : sync.at ? t('acc_synced', { t: time(sync.at) })
    : t('acc_neverSync');
  const name = auth!.name || auth!.email;
  const row = (id: string, icon: IconName, title: string, subt: React.ReactNode, onClick: () => void, color?: string) => (
    <button className="li" id={id} onClick={onClick}>
      <span className="av"><Icon n={icon} /></span>
      <span style={{ minWidth: 0 }}><b>{title}</b><small style={color ? { color } : undefined}>{subt}</small></span><Icon n="r" />
    </button>
  );
  return (
    <>
      <div className="kpi" id="acc-card" style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 10 }}>
        <span style={{ width: 52, height: 52, flex: 'none', borderRadius: '50%', background: 'var(--grad)', display: 'grid', placeItems: 'center', fontWeight: 800, fontSize: 22, color: '#fff' }}>
          {name.trim().charAt(0).toUpperCase()}
        </span>
        <span style={{ minWidth: 0 }}>
          {auth!.name && <b style={{ display: 'block', fontSize: 18 }}>{auth!.name}</b>}
          <small style={{ display: 'block', overflowWrap: 'anywhere' }}>{auth!.email}</small>
        </span>
      </div>

      {app.company && row('acc-company', 'team', app.company.name, app.can.team ? t('tm_rename') : t('tm_company'), () => app.go('team'))}
      {sub && row('acc-sub', 'star', t('sub_title'), sub.line, () => app.openSheet(<SubscriptionSheet />, 'sub'), sub.color)}
      {row('acc-sync', 'sync', t('acc_sync'), <span id="acc-status">{status}</span>, () => app.openSheet(<SyncSheet />, 'sync'),
        sync.status === 'offline' ? 'var(--warn)' : sync.status === 'ok' ? 'var(--ok)' : undefined)}
      {app.anns.length > 0 && row('acc-anns', 'bell', t('an_listT'), t('an_listS', { n: Math.min(app.anns.length, 10) }), () => app.openSheet(<AnnListSheet />, 'anns'))}

      <h3 className="sec set-g">{t('acc_manage')}</h3>
      {app.admin && row('acc-admin', 'shield', 'Admin', 'EventArs', () => app.go('admin'))}
      {row('acc-exit', 'logout', t('acc_exitT'), t('acc_exitS'), () => app.openSheet(<ExitSheet />, 'exit'))}
    </>
  );
}

/** Синхронизация: состояние, «Синхронизировать сейчас», авто, загрузка из облака. */
function SyncSheet() {
  const app = useApp();
  const { t, plural } = useI18n();
  const { sync } = app;
  const [busy, setBusy] = useState(false);
  const [cloud, setCloud] = useState<{ venues: number; bookings: number } | null>(null);
  const pending = useLiveQuery(() => db.outbox.count(), [], 0);
  useEffect(() => { cloudCounts().then((c) => c && setCloud(c)); }, [sync.at]);
  const time = (ms: number) => new Date(ms).toLocaleString(app.i18n.loc, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const status =
    sync.status === 'syncing' ? t('acc_syncing')
    : sync.status === 'offline' ? t('acc_offline')
    : sync.at ? t('acc_synced', { t: time(sync.at) })
    : t('acc_neverSync');
  return (
    <>
      <h2 id="acc">{t('acc_sync')}</h2>
      <div className="kpi" style={{ marginBottom: 10 }}>
        <small style={{ fontSize: 15, color: sync.status === 'offline' ? 'var(--warn)' : sync.status === 'ok' ? 'var(--ok)' : undefined }}>{status}</small>
        <small id="acc-pending" style={{ marginTop: 6 }}>{pending ? t('acc_pending', { n: pending }) : t('acc_allSent')}</small>
        {cloud && <small id="acc-cloud" style={{ marginTop: 6 }}>{t('acc_cloud', { v: plural(cloud.venues, 'venue'), b: plural(cloud.bookings, 'booking') })}</small>}
      </div>
      <button className="btn pri" style={{ marginBottom: 10, width: '100%' }} disabled={sync.status === 'syncing'} onClick={() => app.syncNow()}>
        <Icon n="sync" />{t('acc_syncNow')}
      </button>
      <label className="opt">
        <input type="checkbox" id="acc-auto" checked={app.syncAuto} onChange={(e) => app.setSyncAuto(e.target.checked)} />
        <span><b>{t('acc_auto')}</b><small>{app.syncAuto ? t('acc_autoS') : t('acc_autoOff')}</small></span>
      </label>
      <button className="btn ghost" style={{ marginBottom: 6, width: '100%' }} disabled={busy} onClick={async () => {
        setBusy(true);
        await reloadFromCloud();
        setBusy(false);
        app.toast(t('acc_reloadDone'));
      }}><Icon n="cloud" />{t('acc_reload')}</button>
      <p className="empty">{t('acc_reloadS')}</p>
    </>
  );
}

function SubscriptionSheet() {
  const { t } = useI18n();
  return <><h2 id="sub">{t('sub_title')}</h2><SubscriptionCard /></>;
}

/** Последние сообщения от EventArs. */
function AnnListSheet() {
  const app = useApp();
  const { t } = useI18n();
  return (
    <>
      <h2 id="acc-anns">{t('an_listT')}</h2>
      {app.anns.slice(0, 10).map((a) => {
        const x = annText(a.texts, app.lang);
        return (
          <button key={a.id} className="opt ann-row" data-ann={a.id} style={{ width: '100%', textAlign: 'left', gridTemplateColumns: 'minmax(0,1fr) auto' }} onClick={() => app.openSheet(<AnnSheet list={[a]} />, 'ann')}>
            <span><b>{x.t || x.b.slice(0, 60)}</b><small>{new Date(a.created).toLocaleDateString(app.i18n.loc, { day: 'numeric', month: 'short', year: 'numeric' })}</small></span>
            <Icon n="r" />
          </button>
        );
      })}
    </>
  );
}

/** Выход на этом устройстве и удаление данных из облака (в два нажатия). */
function ExitSheet() {
  const app = useApp();
  const { t } = useI18n();
  const [armDel, setArmDel] = useState(false);
  return (
    <>
      <h2>{t('acc_exitT')}</h2>
      <button className="btn ghost" id="acc-out" style={{ marginBottom: 6, width: '100%' }} onClick={() => { app.closeSheet(); app.logout().then(() => app.setAuth(null)); }}>
        <Icon n="logout" />{t('acc_out')}
      </button>
      <p className="empty">{t('acc_outInfo')}</p>
      <button className="btn danger" id="acc-del" style={{ marginBottom: 8, width: '100%' }} onClick={() => {
        if (!armDel) return setArmDel(true);
        app.deleteCloud().then(() => { app.closeSheet(); app.setAuth(null); setArmDel(false); app.toast(t('acc_deleted')); }).catch(() => app.toast(t('acc_offline')));
      }}><Icon n="trash" />{armDel ? t('acc_delAsk') : t('acc_del')}</button>
    </>
  );
}
