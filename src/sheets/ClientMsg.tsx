import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../state';
import { LANGS, loadLang, makeI18n, useI18n, type I18n, type Lang } from '../i18n';
import { Icon } from '../components/Icon';
import { Fold } from '../components/Fold';
import { useBackStep } from '../lib/useBackStep';
import { typeLabel } from '../components/EvCard';
import { balance, endD, multi, venueOf } from '../lib/booking';
import { pd } from '../lib/dates';
import { payLines } from '../lib/pay';
import { prefs } from '../lib/prefs';
import { printAs } from '../lib/print';
import { canShare, copyText, openExt, shareText, smsUrl, waUrl } from '../lib/send';
import type { Booking } from '../lib/types';

export type MsgKind = 'confirm' | 'remind';

/** Продавец для документов: как в «Учёте продаж» (запоминается для компании), иначе название компании. */
export const sellerOf = (app: ReturnType<typeof useApp>) => prefs.get('repName.' + (app.company?.id || 'local')) || app.company?.name || '';

/** Текст сообщения на выбранном языке. */
export function msgText(L: I18n, kind: MsgKind, b: Booking, venue: string, seller: string) {
  const { t, money, fmtLong, fmtMid, plural } = L;
  const when = multi(b) ? `${fmtMid(pd(b.date))}, ${b.start} → ${fmtMid(pd(endD(b)))}, ${b.end}` : `${fmtLong(pd(b.date))}, ${b.start}–${b.end}`;
  const paid = +b.paid || 0, dep = +b.deposit || 0, rest = balance(b);
  const out: string[] = [b.client ? t('msg_hi', { n: b.client }) : t('msg_hi0'), ''];
  if (kind === 'confirm') {
    out.push(t(b.status === 'confirmed' ? 'msg_conf' : 'msg_pre'), `📅 ${when}`, `📍 ${venue}`, `🎉 ${typeLabel(t, b)}${+b.guests > 0 ? ', ' + plural(+b.guests, 'guest') : ''}`);
    const money_: string[] = [];
    if (+b.total > 0) money_.push(t('msg_total', { s: money(b.total) }));
    if (paid > 0) money_.push(t('msg_paid', { s: money(paid) }));
    if (dep > paid) money_.push(t('msg_depDue', { s: money(dep - paid) }));
    else if (rest > 0) money_.push(t('msg_rest', { s: money(rest) }));
    if (money_.length) out.push('', ...money_);
    out.push('', t('msg_bye'));
  } else {
    const d = fmtMid(pd(b.date));
    out.push(dep > paid ? t('msg_remDep', { s: money(dep - paid), d, v: venue }) : t('msg_remRest', { s: money(rest), d, v: venue }), '', t('msg_thanks'));
  }
  if (seller) out.push(seller);
  return out.join('\n');
}

/** Окно «Сообщение клиенту»: подтверждение брони или напоминание об оплате; WhatsApp, SMS, «Поделиться», PDF. */
export function ClientMsg({ id, kind: k0 = 'confirm' }: { id: string; kind?: MsgKind }) {
  const app = useApp();
  const { t } = useI18n();
  const b = app.data.bookings.find((x) => x.id === id);
  // язык сообщения — как у приложения; другой выбирается только для этого окна и не запоминается
  const [picked, setPicked] = useState<Lang | null>(null);
  const lang = picked ?? app.lang;
  const [L, setL] = useState<I18n>(() => makeI18n(app.lang, app.currency));
  const [kind, setKind] = useState<MsgKind>(k0);
  const [text, setText] = useState('');
  const [edit, setEdit] = useState(false); // правка текста — по кнопке, «Назад» возвращает к превью
  useBackStep(edit, () => setEdit(false));
  const venue = b ? venueOf(app.data.venues, b.venue).name : '';
  const seller = sellerOf(app);
  const canRemind = !!b && balance(b) > 0;

  useEffect(() => {
    let on = true;
    loadLang(lang).then(() => { if (on) setL(makeI18n(lang, app.currency)); });
    return () => { on = false; };
  }, [lang, app.currency]);
  useEffect(() => { if (b) setText(msgText(L, kind, b, venue, seller)); }, [L, kind, b?.updatedAt, venue, seller]); // eslint-disable-line react-hooks/exhaustive-deps

  const doc = useMemo(() => (b ? <ConfirmDoc L={L} b={b} venue={venue} seller={seller} /> : null), [L, b, venue, seller]);
  if (!b) return <h2>{t('deleted')}</h2>;
  const copy = () => copyText(text).then((ok) => app.toast(ok ? t('msg_copied') : t('noSave')));

  return (
    <div id="msg">
      <h2>{t('msg_title')}</h2>
      <p className="acc-note" style={{ marginTop: 2 }}>{t('msg_to')}: <b>{b.client || '—'}</b>{b.phone ? ' · ' + b.phone : ''}</p>
      {canRemind && (
        <div className="seg rep-mode" role="radiogroup" aria-label={t('msg_title')}>
          {(['confirm', 'remind'] as const).map((x) => (
            <label key={x}><input type="radio" name="msg-kind" data-kind={x} checked={kind === x} onChange={() => setKind(x)} /><span>{t(x === 'confirm' ? (b.status === 'confirmed' ? 'msg_kConfirm' : 'msg_kPre') : 'msg_kRemind')}</span></label>
          ))}
        </div>
      )}
      <Fold id="msg-langf" icon="globe" title={t('msg_lang')} sub={(LANGS.find(([c]) => c === lang) || LANGS[0])[1]}>
        <label className="fld"><span>{t('msg_lang')}</span>
          <select id="msg-lang" value={lang} onChange={(e) => setPicked(e.target.value as Lang)}>
            {LANGS.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>
      </Fold>
      <h3 className="sec set-g">{t('msg_text')}</h3>
      {edit
        ? <label className="fld" style={{ margin: 0 }}><textarea id="msg-text" className="msg-ta" value={text} rows={11} autoFocus onChange={(e) => setText(e.target.value)} aria-label={t('msg_text')} /></label>
        : <div className="msg-prev" id="msg-prev">{text}</div>}
      <button type="button" className="chipb" id="msg-edit" style={{ marginTop: 8 }} onClick={() => setEdit(!edit)}><Icon n={edit ? 'check' : 'edit'} />{t(edit ? 'msg_editDone' : 'msg_edit')}</button>
      <h3 className="sec set-g">{t('msg_send')}</h3>
      {!b.phone && <p className="acc-note">{t('msg_noPhone')}</p>}
      {b.phone && <button className="btn pri full" id="msg-wa" style={{ width: '100%' }} onClick={() => openExt(waUrl(b.phone, text))}><Icon n="chat" />WhatsApp</button>}
      <div className="msg-acts" style={{ marginTop: 8 }}>
        {b.phone && <button className="btn ghost" id="msg-sms" onClick={() => openExt(smsUrl(b.phone, text))}><Icon n="mail" />SMS</button>}
        {canShare() && <button className="btn ghost" id="msg-share" onClick={() => shareText(text)}><Icon n="ext" />{t('msg_share')}</button>}
        <button className="btn ghost" id="msg-copy" onClick={copy}><Icon n="copy" />{t('copy')}</button>
      </div>
      {kind === 'confirm' && (
        <>
          <h3 className="sec set-g">{t('msg_doc')}</h3>
          <button className="li" id="msg-pdf" onClick={() => printAs(`${L.t(b.status === 'confirmed' ? 'cf_title' : 'cf_titlePre')} ${b.client} ${b.date}`)}>
            <span className="av"><Icon n="clip" /></span><span><b>{t('msg_pdf')}</b><small>{t('msg_pdfS')}</small></span><Icon n="r" />
          </button>
        </>
      )}
      {kind === 'confirm' && createPortal(<div id="print-doc">{doc}</div>, document.body)}
    </div>
  );
}

/** Лист «Подтверждение брони» для печати / PDF — на языке сообщения. */
function ConfirmDoc({ L, b, venue, seller }: { L: I18n; b: Booking; venue: string; seller: string }) {
  const { t, money, fmtLong, fmtMid, fmt, plural } = L;
  const when = multi(b) ? `${fmtMid(pd(b.date))}, ${b.start} → ${fmtMid(pd(endD(b)))}, ${b.end}` : `${fmtLong(pd(b.date))}, ${b.start}–${b.end}`;
  const lines = payLines(b).filter((p) => !p.legacy);
  const row = (k: string, v: string, cls = '') => (v ? <tr><th>{k}</th><td className={cls}>{v}</td></tr> : null);
  return (
    <div className="rep-doc cf-doc">
      <h1>{t(b.status === 'confirmed' ? 'cf_title' : 'cf_titlePre')}</h1>
      {seller && <p className="rep-who">{seller}</p>}
      <p className="rep-gen">{t('cf_gen', { d: fmt(new Date(), { day: '2-digit', month: '2-digit', year: 'numeric' }) })}</p>
      <div className="rep-bar">{b.client || '—'}</div>
      <table className="cf-kv">
        <tbody>
          {row(t('phone'), b.phone)}
          {row(t('venue'), venue)}
          {row(t('cf_when'), when)}
          {row(t('type'), typeLabel(t, b))}
          {row(t('guests'), +b.guests > 0 ? plural(+b.guests, 'guest') : '')}
          {row(t('total'), +b.total > 0 ? money(b.total) : '', 'n')}
          {row(t('deposit'), +b.deposit > 0 ? money(b.deposit) : '', 'n')}
          {row(t('paid'), +b.paid > 0 ? money(b.paid) : '', 'n')}
          {row(t('balance'), +b.total > 0 ? money(balance(b)) : '', 'n')}
        </tbody>
      </table>
      {lines.length > 0 && (
        <>
          <div className="rep-bar" style={{ marginTop: '1em' }}>{t('payments')}</div>
          <table>
            <thead><tr><th>{t('payDate')}</th><th>{t('payMethod')}</th><th className="n">{t('payAmount')}</th></tr></thead>
            <tbody>{lines.map((p) => <tr key={p.id}><td>{fmt(pd(p.date), { day: '2-digit', month: '2-digit', year: 'numeric' })}</td><td>{t(('pm_' + p.method) as 'pm_cash')}</td><td className="n">{money(p.amount)}</td></tr>)}</tbody>
          </table>
        </>
      )}
      {b.status !== 'confirmed' && <p className="cf-pre">{t('cf_preNote')}</p>}
      {b.note && <p className="rep-foot">{t('note')}: {b.note}</p>}
      <p className="rep-foot">{t('cf_foot')}</p>
    </div>
  );
}
