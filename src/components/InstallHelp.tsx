import { useEffect, useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { Icon } from './Icon';
import { canPrompt, installed, installEvents, platform, promptInstall } from '../lib/install';

const STEPS: Record<ReturnType<typeof platform>, Key[]> = {
  ios: ['in_ios1', 'in_ios2', 'in_ios3'],
  android: ['in_and1', 'in_and2', 'in_and3'],
  desktop: ['in_desk1', 'in_desk2'],
};

/** Как добавить EventArs на главный экран: кнопка (где браузер разрешает) и шаги для этого устройства. */
export function InstallHelp({ compact }: { compact?: boolean }) {
  const { t } = useI18n();
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump((n) => n + 1);
    installEvents.addEventListener('change', f);
    return () => installEvents.removeEventListener('change', f);
  }, []);
  if (installed()) return <p className={compact ? 'tr-small' : 'empty'} id="in-done" style={{ color: 'var(--ok)' }}>{t('in_done')}</p>;
  const p = platform();
  return (
    <div className="inst" id="in-help">
      {canPrompt() && (
        <button className="btn pri" id="in-btn" style={{ margin: compact ? '10px 0 4px' : '0 0 10px' }} onClick={() => promptInstall()}>
          <Icon n="plus" />{t('in_btn')}
        </button>
      )}
      {canPrompt() && <span className="tr-small" style={{ marginTop: 4 }}>{t('in_or')}</span>}
      <ol className={compact ? 'inst-ol sm' : 'inst-ol'}>
        {STEPS[p].map((k) => <li key={k}>{t(k)}</li>)}
      </ol>
      {p === 'ios' && <span className="tr-small">{t('in_iosNote')}</span>}
    </div>
  );
}
