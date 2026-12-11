import { useEffect, useState } from 'react';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from './Icon';
import { HOME_URL } from '../lib/moved';
import { makeTransfer, ownData } from '../lib/transfer';
import { makeBackup } from '../lib/backup';
import { ymd } from '../lib/dates';
import { standalone } from '../lib/notifier';
import { saveFile } from '../views/Pages';

/**
 * Старый адрес приложения. Броней на устройстве нет — сразу уходим на новый адрес.
 * Есть — переносим их кодом (как «Перенос броней») и открываем новый адрес с этим кодом.
 * Здесь ничего не удаляется: данные остаются на старом адресе.
 */
export function Moved() {
  const app = useApp();
  const { t, plural } = useI18n();
  const own = ownData(app.data);
  const n = own.venues.length + own.bookings.length;
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const host = HOME_URL.replace(/^https:\/\//, '').replace(/\/$/, '');

  useEffect(() => {
    if (!app.ready) return;
    if (app.activeCompany) { app.openCompany(null); return; } // брони своей компании — в основной базе
    if (!n) location.replace(HOME_URL + location.hash);
  }, [app.ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const go = async () => {
    setBusy(true); setErr(false);
    try {
      const { code } = await makeTransfer(app.data);
      location.replace(HOME_URL + '#transfer=' + code);
    } catch { setErr(true); setBusy(false); }
  };
  const backup = async () => {
    const d = new Date();
    await saveFile(new Blob([makeBackup(own, d.getTime())], { type: 'application/json' }), `EventArs-backup-${ymd(d)}.json`);
  };

  if (!app.ready || !n || app.activeCompany) return <div id="moved" />;
  return (
    <main id="moved" style={{ minHeight: '100dvh', display: 'grid', placeItems: 'center', padding: 'calc(24px + env(safe-area-inset-top)) 20px calc(24px + env(safe-area-inset-bottom))' }}>
      <div className="kpi" style={{ maxWidth: 460, width: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          <img src="logo.png" alt="" width={44} height={44} style={{ borderRadius: 12 }} />
          <b style={{ fontSize: 22, whiteSpace: 'normal' }}>{t('mv_title')}</b>
        </div>
        <small style={{ fontSize: 16, color: 'var(--ink)', whiteSpace: 'normal' }}>{t('mv_text', { a: host })}</small>
        <small style={{ marginTop: 8, whiteSpace: 'normal' }}>{t('mv_data', { v: plural(own.venues.length, 'venue'), b: plural(own.bookings.length, 'booking') })}</small>
        <button className="btn pri" id="mv-go" style={{ marginTop: 16, width: '100%' }} disabled={busy} onClick={go}><Icon n="sync" />{t(busy ? 'mv_busy' : 'mv_go')}</button>
        {err && <small id="mv-err" style={{ marginTop: 10, color: 'var(--warn)', whiteSpace: 'normal' }}>{t('mv_err')}</small>}
        {err && <button className="btn ghost" style={{ marginTop: 8, width: '100%' }} onClick={backup}><Icon n="backup" />{t('backupNow')}</button>}
        {standalone() && <small style={{ marginTop: 12, whiteSpace: 'normal' }}>{t('mv_icon')}</small>}
      </div>
    </main>
  );
}
