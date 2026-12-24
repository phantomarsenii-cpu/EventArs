import { useEffect, useState } from 'react';
import { useI18n, type Key } from '../i18n';
import { Icon } from './Icon';
import { TransferOut } from './Transfer';
import { Fold } from './Fold';
import { canPrompt, installed, installEvents, platform, promptInstall, type Platform } from '../lib/install';

const STEPS: Record<Platform, { h: Key; steps: Key[]; note: Key }> = {
  ios: { h: 'in_iosH', steps: ['in_ios1', 'in_ios2', 'in_ios3'], note: 'in_iosNote' },
  android: { h: 'in_andH', steps: ['in_and1', 'in_and2', 'in_and3', 'in_and4'], note: 'in_andNote' },
  desktop: { h: 'in_deskH', steps: ['in_desk1', 'in_desk2'], note: 'in_andNote' },
};

export function useInstallState() {
  const [, bump] = useState(0);
  useEffect(() => {
    const f = () => bump((n) => n + 1);
    installEvents.addEventListener('change', f);
    return () => installEvents.removeEventListener('change', f);
  }, []);
  return { installed: installed(), canPrompt: canPrompt() };
}

/**
 * Как добавить EventArs на главный экран: кнопка (где браузер её даёт) и инструкции для iPhone/iPad, Android и компьютера.
 * Сначала — для этого устройства. На iPhone/iPad — ещё и перенос броней из браузера кодом.
 */
export function InstallHelp({ compact }: { compact?: boolean }) {
  const { t } = useI18n();
  const st = useInstallState();
  if (st.installed) return <p className={compact ? 'tr-small' : 'empty'} id="in-done" style={{ color: 'var(--ok)' }}>{t('in_done')}</p>;
  const p = platform();
  const order: Platform[] = [p, ...(['ios', 'android', 'desktop'] as Platform[]).filter((x) => x !== p)];
  return (
    <div className="inst" id="in-help">
      {st.canPrompt && (
        <button className="btn pri" id="in-btn" style={{ margin: compact ? '10px 0 4px' : '0 0 10px' }} onClick={() => promptInstall()}>
          <Icon n="plus" />{t('in_add')}
        </button>
      )}
      {order.map((k) => {
        const card = (
        <div className={'inst-p' + (k === p ? ' here' : '')} key={k} data-p={k}>
          <b className="inst-h">{t(STEPS[k].h)}{k === p && <span className="inst-tag">{t('in_here')}</span>}</b>
          <ol className={compact ? 'inst-ol sm' : 'inst-ol'}>{STEPS[k].steps.map((s) => <li key={s}>{t(s)}</li>)}</ol>
          <span className="tr-small" style={{ marginTop: 2 }}>{t(STEPS[k].note)}</span>
          {k === 'ios' && p === 'ios' && <div style={{ marginTop: 8 }}><TransferOut /></div>}
        </div>
        );
        return k === p ? card : null;
      })}
      {/* инструкции для других устройств — свёрнуты */}
      <Fold id="in-other" icon="grid" title={t('in_other')} sub={order.slice(1).map((k) => t(STEPS[k].h)).join(', ')}>
        {order.slice(1).map((k) => (
          <div className="inst-p" key={k} data-p={k}>
            <b className="inst-h">{t(STEPS[k].h)}</b>
            <ol className={compact ? 'inst-ol sm' : 'inst-ol'}>{STEPS[k].steps.map((s) => <li key={s}>{t(s)}</li>)}</ol>
            <span className="tr-small" style={{ marginTop: 2 }}>{t(STEPS[k].note)}</span>
          </div>
        ))}
      </Fold>
    </div>
  );
}

/** Окно «Добавить на главный экран» (когда браузер не даёт установить одной кнопкой). */
export function InstallSheet() {
  const { t } = useI18n();
  return (
    <>
      <h2>{t('in_add')}</h2>
      <p className="empty">{t('in_addS')}</p>
      <InstallHelp />
    </>
  );
}

/** Кнопка «Добавить на главный экран»: установка браузера одной кнопкой, иначе — окно с инструкцией. */
export function installNow(openSheet: (n: React.ReactNode, key?: string) => void) {
  if (canPrompt()) promptInstall();
  else openSheet(<InstallSheet />, 'install');
}
