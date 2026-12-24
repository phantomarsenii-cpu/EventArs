import { useState } from 'react';
import { useBackStep } from '../lib/useBackStep';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from './Icon';
import { ApiError, cloudOn } from '../lib/api';
import { copyText } from '../lib/send';
import { addFeed, dropFeed, dropLink, feedUrl, googleAdd, makeLink, refreshFeed, webcal } from '../lib/ical';

/**
 * Синхронизация календаря зала (iCal): ссылка на календарь зала для Booking, Airbnb, Google Календаря
 * и календари других площадок, брони с которых видны в календаре этого зала.
 */
export function IcalPanel({ venue }: { venue: string }) {
  const app = useApp();
  const { t, plural } = useI18n();
  const [open, setOpen] = useState(false);
  useBackStep(open, () => setOpen(false));
  const [busy, setBusy] = useState('');
  const [arm, setArm] = useState('');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [err, setErr] = useState('');
  const cid = app.auth ? app.company?.id : undefined;
  if (!cloudOn()) return null;

  const st = app.ical;
  const out = st?.out.find((o) => o.venue === venue), token = out?.token;
  const hits = Object.entries(out?.hits || {}).sort((a, b) => b[1] - a[1]);
  const android = /Android/i.test(navigator.userAgent);
  const feeds = (st?.feeds || []).filter((f) => f.venue === venue);
  const manage = !!st?.manage && app.can.venues;

  const run = async (key: string, fn: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(key); setErr('');
    try { await fn(); await app.reloadIcal(); } catch (e) {
      const m = e instanceof ApiError ? e.message : '';
      setErr(t(m === 'url' ? 'ic_badUrl' : m === 'too many' ? 'ic_tooMany' : m === 'forbidden' ? 'noRights' : 'tm_err'));
    } finally { setBusy(''); setArm(''); }
  };
  const add = () => {
    if (!cid) return;
    if (!/^(https?|webcals?):\/\/\S+$/i.test(url.trim())) return setErr(t('ic_badUrl'));
    run('add', async () => {
      const r = await addFeed(cid, venue, name.trim(), url.trim());
      setName(''); setUrl('');
      app.toast(r.error ? t('ic_addedErr') : t('ic_added', { n: plural(r.n || 0, 'booking') }));
    });
  };
  const copy = async (s: string) => { if (await copyText(s)) app.toast(t('msg_copied')); };
  const when = (ms: number) => new Date(ms).toLocaleString(app.i18n.loc, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  const link = (title: string, u: string, id: string) => (
    <div className="ic-link">
      <small>{title}</small>
      <div className="ic-row">
        <input id={id} readOnly value={u} onFocus={(e) => e.currentTarget.select()} aria-label={title} />
        <button type="button" className="chipb" onClick={() => copy(u)}><Icon n="copy" /> {t('copy')}</button>
      </div>
    </div>
  );

  return (
    <div className="ic" id="ic">
      <button type="button" className="opt perm-tg" id="ic-tg" aria-expanded={open} onClick={() => { setOpen(!open); if (!open) app.reloadIcal(); }}>
        <Icon n="sync" />
        <span><b>{t('ic_title')}</b><small>{t('ic_sub')}</small></span>
        <i className="perm-chev" aria-hidden="true"><Icon n="r" /></i>
      </button>
      {open && (
        <div className="perm-info">
          {!cid ? <p className="empty">{t('ic_needLogin')}</p> : (
            <>
              <div className="ic-box" id="ic-out">
                <h4>{t('ic_outH')}</h4>
                <p className="empty">{t('ic_outHint')}</p>
                {!manage ? <p className="empty">{t('noRights')}</p> : !token ? (
                  <button type="button" className="btn pri" id="ic-make" disabled={!!busy} onClick={() => run('make', () => makeLink(cid, venue, t('ic_busy')))}><Icon n="plus" />{t('ic_outMake')}</button>
                ) : (
                  <>
                    {link(t('ic_forRent'), feedUrl(token, true), 'ic-days')}
                    {link(t('ic_forCal'), feedUrl(token), 'ic-hours')}
                    <div className="ic-btns">
                      <a className="chipb" href={googleAdd(feedUrl(token))} target="_blank" rel="noopener" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}><Icon n="cal" />{t('ic_addGoogle')}</a>
                      {!android && <a className="chipb" href={webcal(feedUrl(token))} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}><Icon n="cal" />{t('ic_addApple')}</a>}
                    </div>
                    <p className="ic-hint">{t('ic_gHint')}</p>
                    <p className="ic-hits" id="ic-hits">{hits.length
                      ? t('ic_hits', { s: hits.map(([k, v]) => `${k === 'browser' ? t('ic_browser') : k === 'other' ? t('ic_other') : k} — ${when(v)}`).join(' · ') })
                      : t('ic_noHits')}</p>
                    <div className="ic-btns">
                      <button type="button" className="chipb" id="ic-reset" disabled={!!busy} onClick={() => (arm === 'reset' ? run('reset', () => makeLink(cid, venue, t('ic_busy'), true)) : setArm('reset'))}>{t(arm === 'reset' ? 'ic_resetAsk' : 'ic_reset')}</button>
                      <button type="button" className="chipb" id="ic-off" disabled={!!busy} onClick={() => (arm === 'off' ? run('off', () => dropLink(cid, venue)) : setArm('off'))}>{t(arm === 'off' ? 'ic_offAsk' : 'ic_off')}</button>
                    </div>
                  </>
                )}
              </div>
              <div className="ic-box" id="ic-in">
                <h4>{t('ic_inH')}</h4>
                <p className="empty">{t('ic_inHint')}</p>
                {feeds.map((f) => (
                  <div className="ic-feed" key={f.id} data-feed={f.id}>
                    <Icon n="sync" />
                    <span>
                      <b>{f.name}</b>
                      {f.error && <small className="bad">{t('ic_err')} ({f.error})</small>}
                      <small>{f.okAt ? t('ic_upd', { t: when(f.okAt) }) + ' · ' + plural(f.events.length, 'booking') : t('ic_never')}</small>
                    </span>
                    {manage && (
                      <span className="acts2">
                        <button type="button" className="ib" aria-label={t('ic_refresh')} title={t('ic_refresh')} disabled={!!busy} onClick={() => run('r' + f.id, () => refreshFeed(cid, f.id))}><Icon n="sync" /></button>
                        <button type="button" className={'ib' + (arm === f.id ? ' arm' : '')} aria-label={t(arm === f.id ? 'ic_delAsk' : 'ic_del')} title={t(arm === f.id ? 'ic_delAsk' : 'ic_del')} disabled={!!busy}
                          onClick={() => (arm === f.id ? run('d' + f.id, () => dropFeed(cid, f.id)) : setArm(f.id))}><Icon n={arm === f.id ? 'check' : 'trash'} /></button>
                      </span>
                    )}
                  </div>
                ))}
                {manage && (
                  <div className="ic-add" id="ic-add" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }}>
                    <label className="fld" style={{ margin: 0 }}><span>{t('ic_name')}</span><input id="ic-name" value={name} placeholder="Booking.com" onChange={(e) => setName(e.target.value)} /></label>
                    <label className="fld" style={{ margin: 0 }}><span>{t('ic_url')}</span><input id="ic-url" value={url} inputMode="url" placeholder="https://…/calendar.ics" onChange={(e) => { setUrl(e.target.value); setErr(''); }} /></label>
                    <button className="btn ghost" id="ic-addb" type="button" disabled={!!busy || !url.trim()} onClick={add}><Icon n="plus" />{busy === 'add' ? t('ic_adding') : t('ic_add')}</button>
                  </div>
                )}
                <p className="err" id="ic-err" role="alert">{err}</p>
                <p className="empty" style={{ marginBottom: 0 }}>{t('ic_delay')}</p>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
