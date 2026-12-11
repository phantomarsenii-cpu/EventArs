import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from './Icon';
import { GoogleButton } from './GoogleButton';
import { LangMenu } from './LangMenu';
import { Toast } from './Toast';
import { Sheet } from './Sheet';
import { installNow, useInstallState } from './InstallHelp';
import { mailHref, privacyHref } from '../lib/contacts';

/**
 * Первый экран: вход через Google обязателен. Так брони сразу сохраняются в облаке
 * и не пропадут вместе с телефоном или браузером. Данные на устройстве не трогаем:
 * после входа они отправятся в облако как обычно.
 */
export function LoginGate() {
  const app = useApp();
  const { t, lang } = useI18n();
  const st = useInstallState();
  const why = (i: 'cloud' | 'venues' | 'sync', k: 'acc_why1' | 'acc_why2' | 'acc_why3') => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '7px 0' }}>
      <span style={{ width: 40, height: 40, flex: 'none', borderRadius: 12, background: 'var(--grad)', color: '#fff', display: 'grid', placeItems: 'center' }}><Icon n={i} /></span>
      <span style={{ fontWeight: 600, lineHeight: 1.35 }}>{t(k)}</span>
    </div>
  );
  return (
    <>
      <main id="gate" style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 'calc(16px + env(safe-area-inset-top)) 18px calc(20px + env(safe-area-inset-bottom))' }}>
        <div style={{ maxWidth: 460, width: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 18 }}>
            <div className="logo" style={{ display: 'flex', alignItems: 'center', gap: 10 }}><img src="logo.png" alt="" width={44} height={44} style={{ borderRadius: 12 }} /><span style={{ fontSize: 26, fontWeight: 800 }}>Event<em style={{ fontStyle: 'normal', color: 'var(--bl, #168BFF)' }}>Ars</em></span></div>
            <LangMenu />
          </div>
          <div className="kpi">
            <b style={{ fontSize: 22, whiteSpace: 'normal' }}>{t(app.invite ? 'gt_inviteT' : 'gt_title')}</b>
            <small style={{ marginTop: 8, fontSize: 15, color: 'var(--ink)', whiteSpace: 'normal' }}>{t(app.invite ? 'gt_invite' : 'gt_text')}</small>
            <div style={{ margin: '10px 0 14px' }}>
              {why('cloud', 'acc_why1')}
              {why('venues', 'acc_why2')}
              {why('sync', 'acc_why3')}
            </div>
            {app.loginBusy ? <p className="empty" id="gate-busy">{t('acc_logging')}</p> : <GoogleButton />}
            <small style={{ whiteSpace: 'normal' }}>{t('gt_private')}</small>
          </div>
          {!st.installed && (
            <div className="kpi" style={{ marginTop: 12 }}>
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
