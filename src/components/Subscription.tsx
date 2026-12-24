import { useEffect, useState } from 'react';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { Icon } from './Icon';
import { getPlans, openPortal, price, startCheckout, trialEndsSoon, type Plan } from '../lib/billing';
import { mailHref, STUDIO_MAIL } from '../lib/contacts';

const fmtDate = (t: number | null, loc: string) => (t ? new Date(t).toLocaleDateString(loc, { day: 'numeric', month: 'long', year: 'numeric' }) : '');

/** Полоса сверху: пробный период вот-вот закончится, не прошла оплата или подписка закончилась. */
export function BillingBanner() {
  const app = useApp();
  const { t, loc } = useI18n();
  const b = app.billing;
  if (!b || !(b.status === 'expired' || b.status === 'grace' || trialEndsSoon(b))) return null;
  const msg = b.status === 'expired' ? t('sub_expired') : b.status === 'grace' ? t('sub_grace', { d: fmtDate((b.paidUntil || 0) + 3 * 864e5, loc) }) : t('sub_trial', { d: fmtDate(b.trialUntil, loc) });
  return (
    <div className={'subbar' + (b.status === 'trial' ? '' : ' bad')} id="subbar" role="status">
      <span>{msg}</span>
      {app.can.team
        ? <button className="btn pri" id="subbar-go" onClick={() => (b.status === 'grace' ? manage(app) : app.openSheet(<PlansSheet />, 'plans'))}>{b.status === 'grace' ? t('sub_manage') : t('sub_renew')}</button>
        : app.company?.owner.email && <small>{t('sub_askOwner', { o: app.company.owner.email })}</small>}
    </div>
  );
}

async function manage(app: ReturnType<typeof useApp>) {
  if (!app.company) return;
  try { location.href = await openPortal(app.company.id); } catch { app.toast(app.i18n.t('tm_err')); }
}

/** Строка состояния подписки для списка в «Аккаунте»; null — подписки нет или она выключена. */
export function useSubLine(): { line: string; color?: string } | null {
  const app = useApp();
  const { t, loc } = useI18n();
  const b = app.billing;
  if (!b || b.status === 'free' || !app.company) return null;
  const line =
    b.status === 'trial' ? t('sub_trial', { d: fmtDate(b.trialUntil, loc) })
    : b.status === 'expired' ? t('sub_expired')
    : b.status === 'grace' ? t('sub_grace', { d: fmtDate((b.paidUntil || 0) + 3 * 864e5, loc) })
    : b.sub === 'canceling' ? t('sub_canceling', { d: fmtDate(b.paidUntil, loc) })
    : t('sub_active', { d: fmtDate(b.paidUntil, loc) });
  return { line, color: b.status === 'expired' || b.status === 'grace' ? 'var(--warn)' : b.status === 'active' ? 'var(--ok)' : undefined };
}

/** Подписка: состояние и кнопки (открывается панелью из «Аккаунта»). */
export function SubscriptionCard() {
  const app = useApp();
  const { t } = useI18n();
  const b = app.billing;
  const sl = useSubLine();
  if (!b || !sl || !app.company) return null;
  const paid = b.status === 'active' || b.status === 'grace';
  return (
    <>
      <div className="kpi" id="sub-card" style={{ marginBottom: 10 }}>
        <small id="sub-status" style={{ fontSize: 15, color: sl.color }}>{sl.line}</small>
        {paid && b.plan && <small style={{ marginTop: 6 }}>{t(b.plan === 'year' ? 'sub_year' : 'sub_month')}{b.provider === 'polar' && b.sub === 'active' ? ' · ' + t('sub_renews') : ''}</small>}
      </div>
      {app.can.team ? (
        <>
          {!(paid && b.provider === 'polar' && b.sub !== 'canceled') && (
            <button className="btn pri" id="sub-buy" style={{ marginBottom: 8, width: '100%' }} onClick={() => app.openSheet(<PlansSheet />, 'plans')}>
              <Icon n="star" />{b.status === 'trial' ? t('sub_buy') : t('sub_renew')}
            </button>
          )}
          {b.provider === 'polar' && (
            <button className="btn ghost" id="sub-manage" style={{ marginBottom: 8, width: '100%' }} onClick={() => manage(app)}><Icon n="ext" />{t('sub_manage')}</button>
          )}
          <p className="empty">{t('sub_info')}</p>
        </>
      ) : (
        app.company.owner.email && <p className="empty">{t('sub_askOwner', { o: app.company.owner.email })}</p>
      )}
    </>
  );
}

/** Выбор тарифа. Цены — с сервера (от поставщика оплаты); если их нет — как продлить вручную. */
export function PlansSheet() {
  const app = useApp();
  const { t, loc } = useI18n();
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  useEffect(() => { getPlans().then((r) => setPlans(r.plans), () => setPlans([])); }, []);
  const m = plans?.find((p) => p.interval === 'month');
  const go = async (p: Plan) => {
    if (!app.company) return;
    setBusy(p.interval);
    try { location.href = await startCheckout(app.company.id, p.interval); }
    catch { setBusy(null); app.toast(t('tm_err')); }
  };
  return (
    <>
      <h2>{t('sub_title')}</h2>
      <p className="empty" style={{ marginTop: -4 }}>{t('sub_info')}</p>
      {plans === null && <p className="empty">…</p>}
      {plans?.map((p) => {
        const save = p.interval === 'year' && m && m.currency === p.currency ? Math.round((1 - p.amount / (m.amount * 12)) * 100) : 0;
        return (
          <button key={p.interval} className={'plan' + (p.interval === 'year' ? ' best' : '')} data-plan={p.interval} disabled={!!busy} onClick={() => go(p)}>
            <span className="plan-t"><b>{t(p.interval === 'year' ? 'sub_year' : 'sub_month')}</b>{save > 0 && <em>{t('sub_save', { n: save })}</em>}</span>
            <span className="plan-p">{t(p.interval === 'year' ? 'sub_perYear' : 'sub_perMonth', { p: price(p.amount, p.currency, loc) })}</span>
            {busy === p.interval ? <small>{t('sub_opening')}</small> : <Icon n="r" />}
          </button>
        );
      })}
      {plans && plans.length > 0 && <p className="empty" id="plans-note">{t('sub_taxNote')}</p>}
      {plans && !plans.length && (
        <>
          <p className="empty" id="plans-soon">{t('sub_soon')}</p>
          <a className="btn pri" href={mailHref('EventArs')}><Icon n="mail" />{STUDIO_MAIL}</a>
        </>
      )}
    </>
  );
}
