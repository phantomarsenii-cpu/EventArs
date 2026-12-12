import { useEffect, useRef, useState } from 'react';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { localeOf } from '../i18n/core';
import { Icon } from './Icon';
import { TYPES } from '../lib/types';
import { parseVoice, speechApi, type Heard } from '../lib/voice';

/** Кнопка «Надиктовать бронь»: слушает речь, разбирает её и отдаёт найденные поля форме. Без распознавания речи в браузере — не видна. */
export function VoiceFill({ onFill }: { onFill: (h: Heard) => void }) {
  const app = useApp();
  const { t } = useI18n();
  const Api = speechApi();
  const [on, setOn] = useState(false);
  const [text, setText] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; s: string } | null>(null);
  const rec = useRef<InstanceType<NonNullable<ReturnType<typeof speechApi>>> | null>(null);
  const got = useRef('');
  const fail = useRef('');
  useEffect(() => () => rec.current?.abort(), []);
  if (!Api) return null;

  const finish = () => {
    setOn(false);
    rec.current = null;
    const said = got.current.trim();
    if (fail.current) { setMsg({ ok: false, s: t(fail.current === 'mic' ? 'vo_err' : 'vo_none') }); return; }
    const h = parseVoice(said, {
      lang: app.lang, locale: localeOf(app.lang), today: app.today,
      venues: app.data.venues.filter((v) => v.on).map((v) => ({ id: v.id, name: v.name })),
      types: Object.fromEntries(TYPES.map((k) => [k, t(('ty_' + k) as 'ty_other')])),
    });
    const n = Object.keys(h).length;
    if (!n) { setMsg({ ok: false, s: said ? t('vo_heard', { t: said }) + ' ' + t('vo_none') : t('vo_none') }); return; }
    onFill(h);
    setMsg({ ok: true, s: t('vo_heard', { t: said }) + ' ' + t('vo_check', { n }) });
  };
  const start = () => {
    if (on) { rec.current?.stop(); return; }
    const r = new Api();
    r.lang = localeOf(app.lang);
    r.interimResults = true;
    r.continuous = true;
    r.maxAlternatives = 1;
    got.current = ''; fail.current = '';
    r.onresult = (e) => {
      const all = Array.from(e.results).map((x) => x[0]?.transcript || '').join(' ').replace(/\s+/g, ' ');
      got.current = all;
      setText(all);
    };
    r.onerror = (e) => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture') fail.current = 'mic'; else if (!got.current) fail.current = 'none'; };
    r.onend = finish;
    rec.current = r;
    setText(''); setMsg(null); setOn(true);
    try { r.start(); } catch { fail.current = 'mic'; finish(); }
  };

  return (
    <div className={'vo' + (on ? ' on' : '')} id="vo">
      <button type="button" className={'btn full ' + (on ? 'pri' : 'ghost')} id="vo-btn" aria-pressed={on} onClick={start}>
        <Icon n="mic" />{t(on ? 'vo_stop' : 'vo_btn')}
      </button>
      {on && <div className="vo-live" aria-live="polite"><b>{t('vo_listen')}</b><span>{text || t('vo_ex')}</span></div>}
      {!on && msg && <p className={'vo-msg' + (msg.ok ? '' : ' bad')} id="vo-msg" role="status">{msg.s}</p>}
    </div>
  );
}
