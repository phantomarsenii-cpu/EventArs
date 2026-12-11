import { useEffect, useRef, useState } from 'react';
import { API } from '../config';
import { useI18n } from '../i18n';
import { serverConfig } from '../lib/api';
import { newNonce } from '../lib/sync';

/* Официальная кнопка «Войти через Google» (Google Identity Services), режим redirect:
   работает и в приложении на главном экране iPhone, где всплывающие окна не годятся. */
interface Gis { accounts: { id: { initialize(o: object): void; renderButton(el: HTMLElement, o: object): void } } }
declare global { interface Window { google?: Gis } }

let gis: Promise<void> | null = null;
const loadGis = () =>
  (gis ??= new Promise<void>((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => res();
    s.onerror = () => { gis = null; s.remove(); rej(new Error('gis')); };
    document.head.appendChild(s);
  }));

export function GoogleButton() {
  const { t, lang } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const [st, setSt] = useState<'loading' | 'ok' | 'fail'>('loading');
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const cfg = await serverConfig();
        if (!cfg?.googleClientId) throw new Error('no client id');
        await loadGis();
        const el = ref.current;
        if (!alive || !el || !window.google) return;
        window.google.accounts.id.initialize({
          client_id: cfg.googleClientId,
          ux_mode: 'redirect',
          login_uri: API + '/auth/google',
          nonce: newNonce(),
          auto_select: false,
        });
        window.google.accounts.id.renderButton(el, { theme: 'filled_black', size: 'large', shape: 'pill', text: 'signin_with', locale: lang, width: Math.min(400, el.clientWidth || 300) });
        setSt('ok');
      } catch {
        if (alive) setSt('fail');
      }
    })();
    return () => { alive = false; };
  }, [lang]);
  return (
    <div style={{ marginBottom: 10 }}>
      {st === 'loading' && <p className="empty">{t('acc_btnLoading')}</p>}
      {st === 'fail' && <p className="empty" style={{ color: 'var(--warn)' }}>{t('acc_btnFail')}</p>}
      <div ref={ref} id="gbtn" style={{ minHeight: st === 'ok' ? 44 : 0, colorScheme: 'normal' }} />
    </div>
  );
}
