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
import { DemoCard, InAppBox, fromDemo } from './Demo';
import { step } from '../lib/funnel';
import { Garland, LogoImg } from './Winter';
import { inApp } from '../lib/inapp';

/**
 * Первый экран: вход через Google обязателен. Так брони сразу сохраняются в облаке
 * и не пропадут вместе с телефоном или браузером. Данные на устройстве не трогаем:
 * после входа они отправятся в облако как обычно.
 */
export function LoginGate() {
  const app = useApp();
  const { t, lang } = useI18n();
  const st = useInstallState();
  useEffect(() => { step('open'); }, []);
  // после «Начать со своим залом» в демо: остался один шаг — вход; сразу показываем кнопку Google
  const [last] = useState(() => fromDemo() && !inApp()); // во встроенном браузере войти нельзя — там своя плашка
  useEffect(() => { if (last) document.getElementById('gate-card')?.scrollIntoView({ block: 'center' }); }, [last]);
  const why = (i: 'cloud' | 'venues' | 'sync', k: 'acc_why1' | 'acc_why2' | 'acc_why3') => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '7px 0' }}>
      <span style={{ width: 40, height: 40, flex: 'none', borderRadius: 12, background: 'var(--grad)', color: '#fff', display: 'grid', placeItems: 'center' }}><Icon n={i} /></span>
      <span style={{ fontWeight: 600, lineHeight: 1.35 }}>{t(k)}</span>
    </div>
  );
  return (
    <>
      <main id="gate" className="gate">
        <Garland />
        <div className="gate-in">
          <div className="gate-hd">
            <div className="logo" style={{ display: 'flex', alignItems: 'center', gap: 10 }}><LogoImg size={44} /><span style={{ fontSize: 26, fontWeight: 800 }}>Event<em style={{ fontStyle: 'normal', color: 'var(--bl, #168BFF)' }}>Ars</em></span></div>
            <LangMenu />
          </div>
          <InAppBox />
          <div className={'kpi gate-card' + (last ? ' gate-last' : '')} id="gate-card">
            {last && <b className="gate-step" id="gate-last">{t('gt_lastStep')}</b>}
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
