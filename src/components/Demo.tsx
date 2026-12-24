import { useEffect, useState } from 'react';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from './Icon';
import * as store from '../db/db';
import { step } from '../lib/funnel';
import { carryUrl, chromeIntent, inApp, isAndroid } from '../lib/inapp';

/** «Посмотреть демо»: включает отдельную базу с примерами и перезапускает приложение. */
export function enterDemo() {
  step('demo');
  store.setDemoMode(true);
  location.reload();
}

/** Выход из демо: база примеров удаляется, снова экран входа. */
export function exitDemo() {
  store.setDemoMode(false);
  store.db.delete().catch(() => {}).finally(() => location.reload());
}

/** Полоса сверху в демо: напоминает, что данные примерные, и ведёт ко входу. */
export function DemoBar() {
  const app = useApp();
  const { t } = useI18n();
  // в пустой демо-базе сразу появляются примеры
  useEffect(() => {
    if (app.ready && !app.data.venues.length && !app.data.bookings.length) app.loadDemo().catch(() => {});
  }, [app.ready]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="demo-bar" id="demo-bar" role="status">
      <span title={t('dm_bar')}><Icon n="eye" /><b className="dm-l">{t('dm_bar')}</b><b className="dm-s">{t('dm_barS')}</b></span>
      <button type="button" className="demo-go" id="demo-exit" onClick={exitDemo}>{t('dm_start')}</button>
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
