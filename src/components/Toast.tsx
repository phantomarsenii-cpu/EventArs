import { useEffect, useState } from 'react';
import { useApp } from '../state';
import { useI18n } from '../i18n';

/** Короткое сообщение внизу. С кнопкой «Вернуть», если действие можно отменить. */
export function Toast() {
  const { toastS } = useApp();
  const { t } = useI18n();
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!toastS) return;
    setOn(true);
    const id = setTimeout(() => setOn(false), toastS.undo ? 4500 : 2400);
    return () => clearTimeout(id);
  }, [toastS]);
  return (
    <div className={'toast' + (on ? ' on' : '') + (toastS?.undo ? ' act' : '')} id="toast" role="status">
      {toastS?.msg}
      {toastS?.undo && on && (
        <button className="tu" onClick={() => { setOn(false); toastS.undo!(); }}>{t('rm_undo')}</button>
      )}
    </div>
  );
}
