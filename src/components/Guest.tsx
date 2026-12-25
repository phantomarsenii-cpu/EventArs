import { useEffect, useRef, useState } from 'react';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from './Icon';
import { GoogleButton } from './GoogleButton';
import { BookingForm } from '../sheets/BookingForm';
import { newId, venueOf } from '../lib/booking';
import { pd } from '../lib/dates';
import { step } from '../lib/funnel';
import { takeStart } from '../lib/guest';
import { carryUrl, chromeIntent, inApp, isAndroid } from '../lib/inapp';
import { motion } from '../lib/motion';
import { makeTransfer } from '../lib/transfer';
import { COLORS } from '../lib/types';

/** «Создать первую бронь»: приложение открывается без входа, сразу окно «Ваш зал», затем форма брони. */
export function useGuestStart() {
  const app = useApp();
  const start = () => {
    step('try');
    app.setGuest(true);
    setTimeout(() => app.openSheet(<FirstVenue />, 'first'), motion() ? 350 : 0);
  };
  return start;
}

/** Пришли из демо («Начать со своим залом») — начинаем сразу, без лишнего нажатия. */
export function useStartFromDemo(can: boolean) {
  const start = useGuestStart();
  useEffect(() => { if (can && takeStart()) start(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Первый шаг: только название и вместимость. Остальное можно заполнить позже в «Помещениях». */
export function FirstVenue() {
  const app = useApp();
  const { t } = useI18n();
  const [name, setName] = useState('');
  const [cap, setCap] = useState('100');
  const [err, setErr] = useState('');
  const [wait, setWait] = useState(false);
  // форма брони выбирает зал при открытии — ждём, пока он появится в списке
  useEffect(() => { if (wait && app.data.venues.length) app.openSheet(<BookingForm />, 'form-new', 'replace'); }, [wait, app.data.venues.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (wait) return;
    if (!name.trim()) { setErr(t('needVname')); return; }
    app.saveVenue({ id: newId('v'), name: name.trim(), cap: Math.max(1, Math.round(+cap) || 1), color: COLORS[0], icon: 'venues', feat: [], desc: '', photo: '', on: true })
      .then(() => setWait(true), () => app.toast(t('noSave')));
  };
  return (
    <form id="first-venue" noValidate onSubmit={save}>
      <h2>{t('gs_vT')}</h2>
      <label className="fld"><span>{t('gs_vName')}</span><input id="gs-name" value={name} maxLength={120} autoComplete="off" onChange={(e) => { setName(e.target.value); setErr(''); }} /></label>
      <label className="fld"><span>{t('capacity')}</span><input id="gs-cap" type="number" min={1} inputMode="numeric" value={cap} onChange={(e) => setCap(e.target.value)} /></label>
      <p className="err" role="alert">{err}</p>
      <button className="btn pri" id="gs-next" type="submit">{t('gs_vNext')}</button>
    </form>
  );
}

/** Полоса сверху без входа: брони лежат только на этом устройстве, кнопка ведёт ко входу. */
export function GuestBar() {
  const app = useApp();
  const { t } = useI18n();
  const seen = useRef(0);
  // форму новой брони остановил state.openSheet: нет зала или закончились брони без входа
  useEffect(() => {
    const a = app.guestAsk;
    if (!a || a.n === seen.current) return;
    seen.current = a.n;
    app.openSheet(a.why === 'venue' ? <FirstVenue /> : <KeepSheet full />, a.why === 'venue' ? 'first' : 'keep');
  }, [app.guestAsk]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <div className="demo-bar" id="guest-bar" role="status">
        <span><Icon n="backup" /><b>{t('gs_bar')}</b></span>
        <button type="button" className="demo-go" id="guest-keep" onClick={() => app.openSheet(<KeepSheet />, 'keep')}>{t('gs_keep')}</button>
      </div>
      <SavedCard />
    </>
  );
}

/** Карточка сразу после сохранения брони: предлагает войти, чтобы её не потерять. */
function SavedCard() {
  const app = useApp();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const count = useRef<number | null>(null);
  const n = app.data.bookings.length;
  useEffect(() => {
    if (!app.ready) return;
    const more = count.current !== null && n > count.current;
    count.current = n;
    if (!more) return;
    step('bk');
    const id = setTimeout(() => setOpen(true), 1500); // сначала видно, как бронь появилась в календаре
    return () => clearTimeout(id);
  }, [app.ready, n]);
  if (!open || app.sheet.open) return null;
  return (
    <div className="demo-inv" id="guest-saved" role="dialog" aria-labelledby="guest-saved-t">
      <b id="guest-saved-t">{t('saved')}</b>
      <small>{t('gs_savedS')}</small>
      <div className="demo-inv-act">
        <button type="button" className="btn ghost" id="guest-later" onClick={() => setOpen(false)}>{t('gs_later')}</button>
        <button type="button" className="btn pri" id="guest-saved-go" onClick={() => { setOpen(false); app.openSheet(<KeepSheet />, 'keep'); }}>{t('gs_keep')}</button>
      </div>
    </div>
  );
}

/** Брони, которые ждут сохранения в аккаунте. */
export function GuestList() {
  const app = useApp();
  const { fmtMid } = useI18n();
  const l = [...app.data.bookings].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3).reverse();
  if (!l.length) return null;
  return (
    <div className="gs-list">
      {l.map((b) => {
        const v = venueOf(app.data.venues, b.venue);
        return <div key={b.id} style={{ '--c': v.color } as React.CSSProperties}><b>{b.client}</b><small>{fmtMid(pd(b.date))} · {v.name}</small></div>;
      })}
    </div>
  );
}

/** «Сохранить»: вход через Google, а во встроенном браузере соцсети — переход в Chrome или Safari вместе с бронями. */
export function KeepSheet({ full }: { full?: boolean }) {
  const { t } = useI18n();
  useEffect(() => { step('keep'); }, []);
  return (
    <div id="keep">
      <h2>{t(full ? 'gs_fullT' : 'gs_keepT')}</h2>
      <GuestList />
      <p className="gs-p">{t('gs_keepS')}</p>
      {inApp() ? <MoveBox /> : <GoogleButton />}
      <p className="gs-note">{t('gt_private')}</p>
    </div>
  );
}

/**
 * Переход из браузера Instagram/TikTok/Facebook: Google там не пускает, а у обычного браузера своё хранилище.
 * Брони кладём на сервер по одноразовому коду (как «Перенос по коду»), код едет в ссылке ?move=….
 * Код готовим заранее: Instagram пропускает переход в Chrome только по прямому нажатию на ссылку.
 */
function MoveBox() {
  const app = useApp();
  const { t } = useI18n();
  const [url, setUrl] = useState('');
  const [bad, setBad] = useState(false);
  const gone = useRef(false);
  const alive = useRef(true);
  const prepare = () => {
    setUrl(''); setBad(false);
    makeTransfer(app.data).then(({ code }) => {
      if (!alive.current) return;
      const u = new URL(carryUrl());
      u.searchParams.set('move', code);
      setUrl(u.toString());
      // iPhone: «Открыть в браузере» в меню Instagram открывает текущий адрес — кладём код и в него
      if (!isAndroid()) history.replaceState(history.state, '', u.pathname + u.search + location.hash);
    }).catch(() => { if (alive.current) setBad(true); });
  };
  useEffect(() => {
    alive.current = true;
    prepare();
    // вернулись, не войдя: код одноразовый и уже мог быть использован — готовим новый
    const vis = () => { if (document.visibilityState === 'visible' && gone.current) { gone.current = false; prepare(); } };
    document.addEventListener('visibilitychange', vis);
    return () => { alive.current = false; document.removeEventListener('visibilitychange', vis); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const leave = () => { gone.current = true; step('chrome'); };
  const copy = () => { leave(); navigator.clipboard?.writeText(url).then(() => app.toast(t('ia_copied')), () => app.toast(url)); };
  return (
    <div className="gs-move" id="gs-move">
      <p className="gs-p">{t('gs_moveS')}</p>
      {bad ? (
        <>
          <p className="err" role="alert">{t('gs_moveErr')}</p>
          <button type="button" className="btn pri" id="gs-retry" onClick={prepare}>{t('gs_retry')}</button>
        </>
      ) : !url ? (
        <button type="button" className="btn pri" disabled aria-busy="true"><span className="gspin gs-spin" />{t('gs_prep')}</button>
      ) : isAndroid() ? (
        <a className="btn pri" id="gs-open" href={chromeIntent(url)} onClick={leave}><Icon n="ext" />{t('ia_open')}</a>
      ) : (
        <>
          <p className="gs-p"><b>{t('ia_ios')}</b></p>
          <button type="button" className="btn pri" id="gs-copy" onClick={copy}><Icon n="ext" />{t('ia_copy')}</button>
        </>
      )}
    </div>
  );
}
