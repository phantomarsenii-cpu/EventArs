import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../state';
import { Icon } from './Icon';
import { AnnBody } from './AnnSheet';
import { adminAnnActive, adminAnnounce, adminAnns, type AdminAnn, type AnnTexts } from '../lib/announce';
import { LANGS } from '../i18n';
import { More, PAGE } from './AdminUsers';

/*
 * Админка: сообщение всем пользователям. Основной текст + переводы (каждый увидит на языке своего приложения).
 * Push — на основном языке. В приложении сообщение показывается один раз окном и остаётся в «Аккаунте».
 */
const RU = {
  h: 'Сообщение всем пользователям', title: 'Заголовок', body: 'Текст сообщения', main: 'Основной', addLang: '+ перевод',
  langHint: 'Переводы необязательны: кто пользуется приложением на этом языке, увидит перевод, остальные — основной текст.',
  push: 'Отправить push-уведомление', pushHint: 'Push уйдёт на основном языке тем, у кого включены уведомления: {n}.', preview: 'Как увидят в приложении',
  send: 'Отправить', ask: 'Отправить сообщение всем: {n} польз.?', askPush: 'Push получат: {n}.', yes: 'Да, отправить', no: 'Отмена',
  sent: 'Отправлено', err: 'Не получилось', hist: 'Отправленные', none: 'Сообщений ещё не было', reads: 'прочитали {r} из {n}', withPush: 'с push',
  hide: 'Скрыть', show: 'Показать снова', hidden: 'скрыто', need: 'Напишите заголовок или текст', write: 'Написать новое сообщение', close: 'Свернуть', more: 'Показать ещё',
};
const EN: typeof RU = {
  h: 'Message to all users', title: 'Title', body: 'Message text', main: 'Main', addLang: '+ translation',
  langHint: 'Translations are optional: users of the app in that language see the translation, everyone else sees the main text.',
  push: 'Send a push notification', pushHint: 'Push goes in the main language to users with notifications on: {n}.', preview: 'How it looks in the app',
  send: 'Send', ask: 'Send this message to all {n} users?', askPush: 'Push recipients: {n}.', yes: 'Yes, send', no: 'Cancel',
  sent: 'Sent', err: 'Failed', hist: 'Sent messages', none: 'No messages yet', reads: 'read by {r} of {n}', withPush: 'with push',
  hide: 'Hide', show: 'Show again', hidden: 'hidden', need: 'Write a title or text', write: 'Write a new message', close: 'Collapse', more: 'Show more',
};
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));

export function AdminAnnounce() {
  const app = useApp();
  const L = app.lang === 'ru' || app.lang === 'uk' ? RU : EN;
  const loc = app.i18n.loc;
  const [d, setD] = useState<Awaited<ReturnType<typeof adminAnns>> | null>(null);
  const [texts, setTexts] = useState<AnnTexts>({ '*': { t: '', b: '' } });
  const [tab, setTab] = useState('*');
  const [push, setPush] = useState(true);
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [compose, setCompose] = useState(false);
  const [n, setN] = useState(PAGE);
  const load = useCallback(() => adminAnns().then(setD, () => {}), []);
  useEffect(() => { load(); }, [load]);
  const cur = texts[tab] || { t: '', b: '' };
  const set = (k: 't' | 'b', v: string) => setTexts((x) => ({ ...x, [tab]: { ...(x[tab] || { t: '', b: '' }), [k]: v } }));
  const main = texts['*'];
  const ready = !!(main.t.trim() || main.b.trim());
  const langs = Object.keys(texts).filter((k) => k !== '*');
  const free = LANGS.map((l) => l[0]).filter((l) => !texts[l]);

  const send = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const clean: AnnTexts = {};
      for (const [k, v] of Object.entries(texts)) if (v.t.trim() || v.b.trim()) clean[k] = { t: v.t.trim(), b: v.b.trim() };
      await adminAnnounce(clean, push);
      setTexts({ '*': { t: '', b: '' } }); setTab('*'); setAsk(false); setCompose(false);
      app.toast(L.sent);
      await load();
    } catch { app.toast(L.err); } finally { setBusy(false); }
  };

  return (
    <>
      <h3 className="sec" id="adm-ann"><Icon n="bell" /> {L.h}</h3>
      {!compose ? (
        <button className="btn pri" id="ann-new" style={{ width: '100%', marginBottom: 12 }} onClick={() => setCompose(true)}><Icon n="plus" />{L.write}</button>
      ) : (
      <div className="kpi adm-ann" style={{ marginBottom: 12 }}>
        <button className="adm-x" aria-label={L.close} onClick={() => setCompose(false)}><Icon n="x" /></button>
        <div className="adm-act" style={{ marginTop: 0 }}>
          <button className={tab === '*' ? 'pri' : ''} onClick={() => setTab('*')}>{L.main}</button>
          {langs.map((l) => <button key={l} className={tab === l ? 'pri' : ''} data-lang={l} onClick={() => setTab(l)}>{l.toUpperCase()}</button>)}
          {free.length > 0 && (
            <select aria-label={L.addLang} value="" onChange={(e) => { const l = e.target.value; if (!l) return; setTexts((x) => ({ ...x, [l]: { t: '', b: '' } })); setTab(l); }}>
              <option value="">{L.addLang}</option>
              {free.map((l) => <option key={l} value={l}>{l.toUpperCase()}</option>)}
            </select>
          )}
        </div>
        <input className="srch" id="ann-t" style={{ marginTop: 8 }} placeholder={L.title + (tab === '*' ? '' : ' · ' + tab.toUpperCase())} maxLength={120} value={cur.t} onChange={(e) => set('t', e.target.value)} />
        <textarea className="srch" id="ann-b" rows={5} style={{ padding: '12px 14px', minHeight: 120 }} placeholder={L.body + (tab === '*' ? '' : ' · ' + tab.toUpperCase())} maxLength={4000} value={cur.b} onChange={(e) => set('b', e.target.value)} />
        <small>{L.langHint}</small>
        <label className="adm-sw" style={{ marginTop: 10, marginBottom: 0 }}>
          <input type="checkbox" id="ann-push" checked={push} onChange={(e) => setPush(e.target.checked)} />
          <span><b>{L.push}</b><small>{fill(L.pushHint, { n: d?.withPush ?? '…' })}</small></span>
        </label>
        {(cur.t || cur.b) && (
          <div className="ann ann-prev"><small>{L.preview}</small>{cur.t && <b>{cur.t}</b>}{cur.b && <AnnBody text={cur.b} />}</div>
        )}
        {!ask ? (
          <div className="adm-act"><button className="pri" id="ann-send" disabled={!ready} onClick={() => setAsk(true)}><Icon n="bell" /> {L.send}</button>{!ready && <small style={{ alignSelf: 'center' }}>{L.need}</small>}</div>
        ) : (
          <div className="adm-ask" id="ann-ask">
            <b>{fill(L.ask, { n: d?.users ?? '…' })}</b>
            {push && <small>{fill(L.askPush, { n: d?.withPush ?? '…' })}</small>}
            <div className="adm-act">
              <button className="pri" id="ann-yes" disabled={busy} onClick={send}>{L.yes}</button>
              <button id="ann-no" disabled={busy} onClick={() => setAsk(false)}>{L.no}</button>
            </div>
          </div>
        )}
      </div>
      )}
      <small style={{ display: 'block', fontWeight: 700, margin: '4px 0 6px' }}>{L.hist}</small>
      {!d ? <p className="empty">…</p> : !d.list.length ? <p className="empty">{L.none}</p> : <>{d.list.slice(0, n).map((a) => <Sent key={a.id} a={a} L={L} loc={loc} reload={load} />)}<More left={d.list.length - n} onMore={() => setN(n + PAGE)} L={L} /></>}
    </>
  );
}

function Sent({ a, L, loc, reload }: { a: AdminAnn; L: typeof RU; loc: string; reload: () => Promise<unknown> }) {
  const app = useApp();
  const [busy, setBusy] = useState(false);
  const m = a.texts['*'];
  return (
    <div className={'adm-row' + (a.active ? '' : ' off')} data-sent={a.id}>
      <b>{m.t || m.b.slice(0, 60)}{!a.active && <span className="adm-tag">{L.hidden}</span>}</b>
      <small>{new Date(a.created).toLocaleString(loc, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} · {fill(L.reads, { r: a.reads, n: a.recipients })}{a.push ? ' · ' + L.withPush : ''}{Object.keys(a.texts).length > 1 ? ' · ' + Object.keys(a.texts).filter((k) => k !== '*').join(', ').toUpperCase() : ''}</small>
      <div className="adm-act">
        <button disabled={busy} data-toggle={a.id} onClick={async () => { setBusy(true); try { await adminAnnActive(a.id, !a.active); await reload(); } catch { app.toast(L.err); } finally { setBusy(false); } }}>{a.active ? L.hide : L.show}</button>
      </div>
    </div>
  );
}
