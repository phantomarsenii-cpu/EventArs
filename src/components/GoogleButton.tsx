import { useEffect, useState } from 'react';
import { API } from '../config';
import { useI18n } from '../i18n';
import { serverConfig } from '../lib/api';
import { newNonce } from '../lib/sync';
import { step } from '../lib/funnel';
import { setDemoMode } from '../db/db';

/* Кнопка «Войти через Google» в стиле приложения.
   Вход — стандартный OpenID Connect Google с переходом на страницу Google (без всплывающих окон:
   работает и в приложении на главном экране iPhone). Google отправляет ID-токен формой на сервер
   (`/auth/google`, поле id_token), сервер возвращает в приложение с одноразовым кодом.
   Логотип Google — оригинальный, на белом круге (требование Google к своим кнопкам). */

const AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';

export function GoogleLogo() {
  return (
    <svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

/** quiet — спокойный вид, когда главная кнопка на экране другая. */
export function GoogleButton({ quiet }: { quiet?: boolean }) {
  const { t, lang } = useI18n();
  const [cid, setCid] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    serverConfig().then((c) => alive && setCid(c?.googleClientId || null)).catch(() => alive && setCid(null));
    // «Назад» со страницы Google возвращает страницу из кэша — кнопка снова должна работать
    const back = () => setBusy(false);
    addEventListener('pageshow', back);
    return () => { alive = false; removeEventListener('pageshow', back); };
  }, []);

  const go = () => {
    if (!cid || busy) return;
    const q = new URLSearchParams({
      client_id: cid,
      redirect_uri: API + '/auth/google',
      response_type: 'id_token',
      response_mode: 'form_post',
      scope: 'openid email profile',
      nonce: newNonce(),
      prompt: 'select_account',
      hl: lang,
    });
    setBusy(true);
    step('gbtn');
    setDemoMode(false); // из демо — во вход: после возврата откроется обычная база, демо-база удалится при запуске
    location.assign(AUTH + '?' + q.toString());
  };

  return (
    <div className="gwrap">
      <button type="button" id="gbtn" className={'gbtn' + (quiet ? ' quiet' : '') + (busy ? ' busy' : '')} onClick={go} disabled={cid === null} aria-busy={busy || cid === undefined}>
        <span className="glogo">{busy ? <span className="gspin" /> : <GoogleLogo />}</span>
        <span className="gtxt">{busy ? t('gb_opening') : t('acc_signin')}</span>
        <svg className="garr" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
      {cid === null && <p className="empty" style={{ color: 'var(--warn)', marginTop: 8 }}>{t('acc_btnFail')}</p>}
    </div>
  );
}
