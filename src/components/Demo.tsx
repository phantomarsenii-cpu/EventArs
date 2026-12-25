import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from './Icon';
import * as store from '../db/db';
import { step } from '../lib/funnel';
import { markStart } from '../lib/guest';
import { carryUrl, chromeIntent, inApp, isAndroid } from '../lib/inapp';

/** «Посмотреть демо»: включает отдельную базу с примерами и перезапускает приложение. */
export function enterDemo() {
  step('demo');
  store.setDemoMode(true);
  location.reload();
}

/** Выход из демо: база примеров удаляется, снова экран входа. */
export function exitDemo(then: () => void = () => location.reload()) {
  store.setDemoMode(false);
  store.db.delete().catch(() => {}).finally(then);
}

/**
 * «Начать со своим залом» (полоса сверху или приглашение): демо закрывается, и сразу открывается окно «Ваш зал» —
 * без входа, поэтому работает и во встроенном браузере Instagram/TikTok (components/Guest.tsx).
 */
type StartProps = { id: string; className: string; children: ReactNode };
function StartButton({ id, className, children }: StartProps) {
  return <button type="button" id={id} className={className} onClick={() => { step('dstart'); markStart(); exitDemo(); }}>{children}</button>;
}

/** Полоса сверху в демо: напоминает, что данные примерные, и предлагает начать со своим залом. */
export function DemoBar() {
  const app = useApp();
  const { t } = useI18n();
  // в пустой демо-базе сразу появляются примеры
  useEffect(() => {
    if (app.ready && !app.data.venues.length && !app.data.bookings.length) app.loadDemo().catch(() => {});
  }, [app.ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <div className="demo-bar" id="demo-bar" role="status">
        <span title={t('dm_bar')}><Icon n="eye" /><b className="dm-l">{t('dm_bar')}</b><b className="dm-s">{t('dm_barS')}</b></span>
        <StartButton className="demo-go" id="demo-exit">{t('dm_start')}</StartButton>
      </div>
      <DemoInvite />
    </>
  );
}

/**
 * Приглашение начать: карточка снизу, когда человек уже посмотрел демо — через ~40 секунд, после нескольких экранов
 * или сразу после того, как сам добавил бронь. Не больше двух раз за демо; «Смотрю дальше» закрывает.
 */
function DemoInvite() {
  const app = useApp();
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const shown = useRef(0);
  const views = useRef(0);
  const bookings = useRef<number | null>(null);
  const show = () => { if (shown.current < 2 && !open) { shown.current++; setOpen(true); } };
  useEffect(() => { const id = setTimeout(() => { if (!shown.current) show(); }, 40000); return () => clearTimeout(id); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { views.current++; if (views.current === 5 && !shown.current) show(); }, [app.view]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!app.ready) return;
    const n = app.data.bookings.length;
    // своя бронь в демо — лучший момент; загрузка примеров (с нуля до 18) — не в счёт
    if (bookings.current && n > bookings.current) show();
    bookings.current = n;
  }, [app.ready, app.data.bookings.length]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  return (
    <div className="demo-inv" id="demo-invite" role="dialog" aria-labelledby="demo-inv-t">
      <b id="demo-inv-t">{t('dm_invT')}</b>
      <small>{t('dm_invS')}</small>
      <div className="demo-inv-act">
        <button type="button" className="btn ghost" id="demo-invite-later" onClick={() => setOpen(false)}>{t('dm_invLater')}</button>
        <StartButton className="btn pri" id="demo-invite-go">{t('dm_start')}</StartButton>
      </div>
    </div>
  );
}

/** Экран входа во встроенном браузере соцсети: предлагаем открыть EventArs в обычном браузере. */
export function InAppBox() {
  const { t } = useI18n();
  const app = useApp();
  const [shown] = useState(() => inApp());
  useEffect(() => { if (shown) step('inapp'); }, [shown]);
  if (!shown) return null;
  const url = carryUrl();
  const copy = () => {
    navigator.clipboard?.writeText(url).then(() => app.toast(t('ia_copied')), () => app.toast(url));
  };
  return (
    <div className="kpi inapp" id="inapp">
      <b>{t('ia_t')}</b>
      <small>{t('ia_s')}</small>
      {isAndroid()
        ? <a className="btn pri" id="inapp-open" href={chromeIntent(url)} onClick={() => step('chrome')}><Icon n="ext" />{t('ia_open')}</a>
        : <small className="inapp-ios">{t('ia_ios')}</small>}
      <button type="button" className="btn ghost" id="inapp-copy" onClick={() => { step('chrome'); copy(); }}>{t('ia_copy')}</button>
    </div>
  );
}

/** Кнопка демо на экране входа. */
export function DemoCard() {
  const { t } = useI18n();
  return (
    <div className="kpi gate-demo">
      <button type="button" className="btn ghost" id="gate-demo" onClick={enterDemo}><Icon n="eye" />{t('dm_try')}</button>
      <small style={{ whiteSpace: 'normal', marginTop: 8, display: 'block' }}>{t('dm_tryS')}</small>
    </div>
  );
}
