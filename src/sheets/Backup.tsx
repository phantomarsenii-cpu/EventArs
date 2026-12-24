import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from '../components/Icon';
import { makeBackup, parseBackup } from '../lib/backup';
import { ymd } from '../lib/dates';
import type { Data } from '../lib/types';

/** Сохраняет файл бэкапа: на телефоне через «Поделиться», иначе обычной загрузкой. */
export async function saveFile(blob: Blob, name: string): Promise<boolean> {
  try {
    const f = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [f] })) { await navigator.share({ files: [f], title: name }); return true; }
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return false;
  }
  const u = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = u; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 5000);
  return true;
}

/** Бэкап в файл и восстановление из файла (открывается из настроек, «Ещё» и колокольчика). */
export function BackupSheet() {
  const app = useApp();
  const { t, plural, fmtDay } = useI18n();
  const { data } = app;
  const backup = async () => {
    const d = new Date(), name = `EventArs-backup-${ymd(d)}.json`;
    const ok = await saveFile(new Blob([makeBackup(data, d.getTime())], { type: 'application/json' }), name);
    if (ok) { app.markBackup(); app.toast(t('backupDone')); }
  };
  const restore = (f?: File) => {
    if (!f) return;
    f.text().then((txt) => {
      const r = parseBackup(txt);
      if (!r.ok) return app.toast(t('badFile'));
      app.closeSheet();
      setTimeout(() => app.openSheet(<RestoreSheet d={r.data} at={r.exportedAt} />, 'restore'), 300);
    });
  };
  return (
    <>
      <h2 id="bk">{t('backupTitle')}</h2>
      <div className="kpi" style={{ marginBottom: 10 }}>
        <small>{t('lastBackup', { d: '' }).replace(/[:\s]+$/, '')}</small>
        <b style={{ color: app.needBk ? 'var(--warn)' : 'var(--ok)' }}>{app.lastBackup ? fmtDay(new Date(app.lastBackup)) : t('never')}</b>
        <small style={{ marginTop: 6 }}>{plural(data.venues.length, 'venue')} · {plural(data.bookings.length, 'booking')}</small>
      </div>
      <div className="acts" style={{ marginBottom: 10, gridTemplateColumns: '1fr' }}>
        <button className="btn pri" id="bk-now" onClick={backup}><Icon n="backup" />{t('backupNow')}</button>
        {app.can.data && <label className="btn ghost" style={{ cursor: 'pointer' }}><Icon n="restoreI" />{t('restoreFile')}
          <input type="file" accept=".json,application/json" hidden onChange={(e) => { restore(e.target.files?.[0]); e.target.value = ''; }} />
        </label>}
      </div>
      <p className="empty">{t('backupHow')} {t('importHint')}</p>
    </>
  );
}

/** Подтверждение восстановления из файла. */
export function RestoreSheet({ d, at }: { d: Data; at: number }) {
  const app = useApp();
  const { t, plural, fmtDay } = useI18n();
  return (
    <>
      <h2>{t('restoreFile')}</h2>
      <p className="empty">{t('restoreAsk', { v: plural(d.venues.length, 'venue'), b: plural(d.bookings.length, 'booking'), d: fmtDay(new Date(at)) })}</p>
      <div className="acts">
        <button className="btn ghost" onClick={app.closeSheet}>{t('cancel')}</button>
        <button className="btn danger" onClick={() => app.replace(d).then(() => { app.setSel(new Set()); app.closeSheet(); app.go('cal'); app.toast(t('restored')); }, () => app.toast(t('noSave')))}>
          <Icon n="restoreI" />{t('restoreGo')}
        </button>
      </div>
    </>
  );
}
