import { useEffect, useState } from 'react';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from '../components/Icon';
import { listTrash, restoreTrash, type Trash, type TrashItem } from '../lib/trash';

const str = (v: unknown) => (typeof v === 'string' ? v : '');

/** «Недавно удалённые»: брони и помещения, удалённые за 14 дней, можно вернуть — на все устройства сразу. */
export function TrashSheet() {
  const app = useApp();
  const { t, loc } = useI18n();
  const co = app.company?.id;
  const [tr, setTr] = useState<Trash | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!co) return;
    listTrash(co).then(setTr, () => { setTr({ days: 14, canRestore: [], items: [] }); app.toast(t('tm_err')); });
  }, [co]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = (x: TrashItem) => x.kind + ':' + x.id;
  const can = (x: TrashItem) => !!tr?.canRestore.includes(x.kind);
  const restore = async (keys?: string[]) => {
    if (!co || busy) return;
    setBusy(true);
    try {
      const n = await restoreTrash(co, keys);
      await app.syncNow();
      app.toast(t('bin_done', { n }));
      if (!keys) app.closeSheet();
      else setTr((p) => (p ? { ...p, items: p.items.filter((x) => !keys.includes(key(x))) } : p));
    } catch { app.toast(t('tm_err')); } finally { setBusy(false); }
  };
  // название помещения брони: из удалённых или из текущих
  const vname = (id: string | null | undefined) => str(tr?.items.find((x) => x.kind === 'venue' && x.id === id)?.name) || app.data.venues.find((v) => v.id === id)?.name || '';
  const day = (d: string | null | undefined) => (d && /^\d{4}-\d\d-\d\d$/.test(d) ? new Date(d + 'T12:00').toLocaleDateString(loc, { day: 'numeric', month: 'short', ...(d.slice(0, 4) === String(new Date().getFullYear()) ? {} : { year: 'numeric' }) }) : '');
  const when = (ms: number) => t('bin_when', { d: new Date(ms).toLocaleString(loc, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) });
  const items = tr?.items || [];
  const n = items.filter(can).length;
  return (
    <>
      <h2>{t('bin_title')}</h2>
      <p className="empty" style={{ marginTop: -4 }}>{t('bin_info')}</p>
      {!tr && <p className="empty">…</p>}
      {tr && !items.length && <p className="empty" id="bin-empty">{t('bin_empty')}</p>}
      {app.billing?.status === 'expired' && !!items.length && <p className="empty" style={{ color: 'var(--warn)' }}>{t('sub_readOnly')}</p>}
      {n > 0 && <button className="btn pri" id="bin-all" disabled={busy} style={{ marginBottom: 10 }} onClick={() => restore()}><Icon n="restoreI" />{t('bin_all', { n })}</button>}
      <div id="bin-list">
        {items.map((x) => {
          const title = x.kind === 'venue' ? str(x.name) : str(x.title) || str(x.client) || '—';
          const sub = x.kind === 'venue' ? when(x.deleted_at)
            : [[day(x.date), str(x.start)].filter(Boolean).join(' '), vname(x.venue), when(x.deleted_at)].filter(Boolean).join(' · ');
          return (
            <div className="li" key={key(x)} data-bin={key(x)}>
              <span className="av" style={x.kind === 'venue' && /^#[0-9a-f]{6}$/i.test(str(x.color)) ? { background: str(x.color), color: '#fff' } : undefined}><Icon n={x.kind === 'venue' ? 'venues' : 'cal'} /></span>
              <span><b>{title}</b><small>{sub}</small></span>
              {can(x) ? <button className="btn ghost" style={{ width: 'auto', padding: '0 14px', minHeight: 40 }} disabled={busy} onClick={() => restore([key(x)])}>{t('bin_one')}</button> : <span />}
            </div>
          );
        })}
      </div>
    </>
  );
}
