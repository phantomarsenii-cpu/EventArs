import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from './Icon';
import { GoogleButton } from './GoogleButton';
import { LangMenu } from './LangMenu';
import { Toast } from './Toast';
import { Sheet } from './Sheet';
import { installNow, useInstallState } from './InstallHelp';
import { mailHref, privacyHref } from '../lib/contacts';
import { useEffect, useState } from 'react';
import { DemoCard, InAppBox } from './Demo';
import { GuestList, useGuestStart, useStartFromDemo } from './Guest';
import { step } from '../lib/funnel';
import { isReturning } from '../lib/guest';
import { claimTransfer, clearTransfer } from '../lib/moved';
import { fetchTransfer } from '../lib/transfer';
import { Garland, LogoImg } from './Winter';
import { inApp } from '../lib/inapp';
import { addD } from '../lib/dates';

/**
 * Первый экран. Три вида:
 * - новый человек: польза и «Создать первую бронь» без аккаунта, вход — ниже (для тех, у кого аккаунт уже есть);
 * - пришёл с бронями из Instagram в Chrome или Safari (arriving): «Последний шаг» и кнопка Google;
 * - приглашение в команду или устройство, где EventArs уже пользовались: сразу вход, как раньше.
 */
export function LoginGate({ arriving, leave }: { arriving: boolean; leave: () => void }) {
  const app = useApp();
  const { t, lang } = useI18n();
  useEffect(() => { step('open'); }, []);
  const [moved, setMoved] = useState<'load' | 'ok' | null>(arriving ? 'load' : null);
  const [had] = useState(() => isReturning({ records: app.data.venues.length + app.data.bookings.length, company: !!app.activeCompany, companies: app.companies.length }));
  useEffect(() => {
    const code = arriving && claimTransfer();
    if (!code) return;
    const back = (k: 'tf_bad' | 'tf_err') => { app.toast(t(k)); setMoved(null); leave(); };
    fetchTransfer(code).then(async (d) => {
      clearTransfer();
      if (!d) return back('tf_bad');
      await app.mergeData(d);
      step('moved');
      if (!had) app.setGuest(true); // можно войти и позже: брони уже здесь
      setMoved('ok');
    }).catch(() => back('tf_err'));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const fresh = !app.invite && !had && !moved && !app.loginBusy;
  return (
    <>
      <main id="gate" className="gate">
        <Garland />
        <div className="gate-in">
          <div className="gate-hd">
            <div className="logo" style={{ display: 'flex', alignItems: 'center', gap: 10 }}><LogoImg size={44} /><span style={{ fontSize: 26, fontWeight: 800 }}>Event<em style={{ fontStyle: 'normal', color: 'var(--bl, #168BFF)' }}>Ars</em></span></div>
            <LangMenu />
          </div>
          {fresh ? <Fresh /> : moved ? <Arrived load={moved === 'load'} later={had ? undefined : leave} /> : <SignIn />}
          <p style={{ marginTop: 16, textAlign: 'center', color: 'var(--mute)', fontSize: 14 }}>
            <a href={privacyHref(lang)} target="_blank" rel="noopener" style={{ color: 'inherit' }}>{t('acc_privacy')}</a>
            {' · '}
            <a href={mailHref('EventArs')} style={{ color: 'inherit' }}>{t('ct_mail')}</a>
          </p>
        </div>
      </main>
      <Sheet />
      <Toast />
    </>
  );
}

/** Новый человек: зачем это нужно, пример брони и одна главная кнопка. */
function Fresh() {
  const { t } = useI18n();
  const start = useGuestStart();
  useStartFromDemo(true);
  return (
    <>
      <div className="kpi gate-card gate-new" id="gate-new">
        <div className="gate-intro">
          <h1 className="gate-t">{t('gs_h1')}</h1>
          <p className="gate-sub">{t('gs_sub')}</p>
        </div>
        <Sample />
        <div className="gate-act">
          <button type="button" className="btn pri gate-go" id="gate-try" onClick={start}><Icon n="plus" />{t('gs_cta')}</button>
          <small className="gate-free">{t('gs_note')}</small>
        </div>
      </div>
      <DemoCard />
      <div className="gate-have" id="gate-have">
        <b>{t('gs_have')}</b>
        {inApp() ? <InAppBox /> : <GoogleButton quiet />}
      </div>
    </>
  );
}

/** Пример брони, как в календаре: дата, задаток, остаток. */
function Sample() {
  const app = useApp();
  const { t, money, fmtMid } = useI18n();
  const d = addD(app.now, ((6 - app.now.getDay() + 7) % 7) + 21); // суббота через три недели
  return (
    <div className="gate-ex" aria-hidden="true">
      <div className="gate-ex-h"><b>{t('ty_wedding')}</b><small>{fmtMid(d)} · 16:00</small></div>
      <div className="gate-ex-m">
        <span className="ok"><Icon n="check" />{t('deposit')}: {money(1000)}</span>
        <span>{t('balance')}: {money(3000)}</span>
      </div>
    </div>
  );
}

/** Пришёл с бронями из встроенного браузера: осталось войти. */
function Arrived({ load, later }: { load: boolean; later?: () => void }) {
  const { t } = useI18n();
  const app = useApp();
  return (
    <div className="kpi gate-card gate-last gate-arr" id="gate-card">
      {load ? <p className="empty" id="gate-moving">{t('gs_moving')}</p> : (
        <>
          <div>
            <b className="gate-step" id="gate-last">{t('gs_movedT')}</b>
            <GuestList />
            <p className="gs-p">{t('gs_keepS')}</p>
          </div>
          <div className="gate-act">
            {app.loginBusy ? <p className="empty" id="gate-busy">{t('acc_logging')}</p> : <GoogleButton />}
            {later && <button type="button" className="btn ghost" id="gate-later" onClick={later}>{t('gs_later')}</button>}
          </div>
        </>
      )}
    </div>
  );
}

/** Приглашение в команду или устройство, где EventArs уже пользовались: вход через Google. */
function SignIn() {
  const app = useApp();
  const { t } = useI18n();
  const st = useInstallState();
  const why = (i: 'cloud' | 'venues' | 'sync', k: 'acc_why1' | 'acc_why2' | 'acc_why3') => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '7px 0' }}>
      <span style={{ width: 40, height: 40, flex: 'none', borderRadius: 12, background: 'var(--grad)', color: '#fff', display: 'grid', placeItems: 'center' }}><Icon n={i} /></span>
      <span style={{ fontWeight: 600, lineHeight: 1.35 }}>{t(k)}</span>
    </div>
  );
  return (
    <>
      <InAppBox />
      <div className="kpi gate-card" id="gate-card">
        <div className="gate-intro">
          <b className="gate-t">{t(app.invite ? 'gt_inviteT' : 'gt_title')}</b>
          <small style={{ marginTop: 8, fontSize: 15, color: 'var(--ink)', whiteSpace: 'normal' }}>{t(app.invite ? 'gt_invite' : 'gt_text')}</small>
          <div style={{ margin: '10px 0 14px' }}>
            {why('cloud', 'acc_why1')}
            {why('venues', 'acc_why2')}
            {why('sync', 'acc_why3')}
          </div>
        </div>
        <div className="gate-act">
          {app.loginBusy ? <p className="empty" id="gate-busy">{t('acc_logging')}</p> : <GoogleButton />}
          <small style={{ whiteSpace: 'normal' }}>{t('gt_private')}</small>
        </div>
      </div>
      {!app.invite && <DemoCard />}
      {!st.installed && (
        <div className="kpi gate-inst">
          <small style={{ fontSize: 15, color: 'var(--ink)', whiteSpace: 'normal' }}>{t('gt_install')}</small>
          <button className="btn ghost" id="gate-install" style={{ marginTop: 10, width: '100%' }} onClick={() => installNow(app.openSheet)}><Icon n="plus" />{t('in_add')}</button>
        </div>
      )}
    </>
  );
}
