import { useState } from 'react';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from './Icon';
import { fetchTransfer, findCode, makeTransfer, ownData } from '../lib/transfer';

/** Получить код переноса: помещения и брони с этого устройства уходят на сервер на 24 часа. */
export function TransferOut() {
  const app = useApp();
  const { t } = useI18n();
  const [code, setCode] = useState<{ code: string; expires: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const own = ownData(app.data);
  if (!own.venues.length && !own.bookings.length) return <p className="tr-small" id="tf-nothing">{t('tf_nothing')}</p>;
  const make = async () => {
    setBusy(true);
    try {
      const c = await makeTransfer(app.data);
      setCode(c);
      navigator.clipboard?.writeText(c.code).catch(() => {});
    } catch { app.toast(t('tf_err')); }
    setBusy(false);
  };
  return (
    <div className="tf" id="tf-out">
      {!code ? (
        <button className="btn ghost" id="tf-make" disabled={busy} onClick={make}><Icon n="sync" />{t('tf_out')}</button>
      ) : (
        <div className="kpi" style={{ textAlign: 'center' }}>
          <small>{t('tf_code')}</small>
          <b id="tf-code" style={{ fontSize: 34, letterSpacing: '.08em', userSelect: 'all' }}>{code.code}</b>
          <small style={{ marginTop: 8 }}>{t('tf_codeS')}</small>
        </div>
      )}
      {app.auth && <p className="tr-small">{t('tf_google')}</p>}
    </div>
  );
}

/** Ввести код переноса: данные добавляются к тем, что уже есть (ничего не удаляется). */
export function TransferIn({ onDone }: { onDone?: () => void }) {
  const app = useApp();
  const { t, plural } = useI18n();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const go = async (c = code) => {
    if (!findCode(c)) return setMsg(t('tf_bad'));
    setBusy(true); setMsg('');
    try {
      const d = await fetchTransfer(findCode(c));
      if (!d) { setMsg(t('tf_bad')); setBusy(false); return; }
      await app.mergeData(d);
      app.toast(t('tf_done', { v: plural(d.venues.length, 'venue'), b: plural(d.bookings.length, 'booking') }));
      setCode('');
      onDone?.();
    } catch { setMsg(t('tf_err')); }
    setBusy(false);
  };
  const paste = async () => {
    try {
      const c = findCode(await navigator.clipboard.readText());
      if (c) { setCode(c); go(c); } else setMsg(t('tf_noClip'));
    } catch { setMsg(t('tf_noClip')); }
  };
  return (
    <div className="tf" id="tf-in">
      {'clipboard' in navigator && 'readText' in navigator.clipboard && (
        <button className="btn pri" id="tf-paste" disabled={busy} style={{ marginBottom: 8 }} onClick={paste}><Icon n="copy" />{t('tf_paste')}</button>
      )}
      <form style={{ display: 'flex', gap: 8 }} onSubmit={(e) => { e.preventDefault(); go(); }}>
        <input className="srch" id="tf-input" style={{ margin: 0, flex: 1, minWidth: 0, textTransform: 'uppercase', letterSpacing: '.06em' }} value={code} maxLength={12}
          autoComplete="off" autoCapitalize="characters" placeholder={t('tf_ph')} onChange={(e) => { setCode(e.target.value); setMsg(''); }} />
        <button className="btn ghost" id="tf-go" type="submit" style={{ width: 'auto' }} disabled={busy || !code.trim()}>{t('tf_go')}</button>
      </form>
      {msg && <p className="tr-small" id="tf-msg" style={{ color: 'var(--warn)' }}>{msg}</p>}
    </div>
  );
}
