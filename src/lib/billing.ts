/**
 * Подписки компании (см. server/src/billing.ts). Приложение знает только статус и сроки;
 * цены приходят с сервера (от поставщика оплаты), здесь их нет.
 */
import { api, getAuth } from './api';

export type BillStatus = 'free' | 'trial' | 'active' | 'grace' | 'expired';
export interface Billing { status: BillStatus; trialUntil: number | null; paidUntil: number | null; plan: string | null; sub: string | null; provider: string | null }
export interface Plan { interval: 'month' | 'year'; product: string; amount: number; currency: string; name: string }

const authed = async () => {
  const a = await getAuth();
  if (!a) throw new Error('no auth');
  return a;
};
const e = encodeURIComponent;

export const getPlans = () => api<{ enabled: boolean; plans: Plan[] }>('/billing/plans');
export const startCheckout = async (company: string, plan: Plan['interval']) => (await api<{ url: string }>(`/companies/${e(company)}/checkout`, { body: { plan }, auth: await authed() })).url;
export const openPortal = async (company: string) => (await api<{ url: string }>(`/companies/${e(company)}/portal`, { body: {}, auth: await authed() })).url;
export const isAdmin = async () => !!(await api<{ admin?: boolean }>('/me', { auth: await authed() })).admin;

/** Сколько полных дней осталось (0 — сегодня последний). */
export const daysLeft = (t: number | null, now = Date.now()) => (t ? Math.max(0, Math.ceil((t - now) / 864e5)) : 0);
/** Предупреждать заранее: пробный период — за 3 дня. */
export const trialEndsSoon = (b: Billing | null, now = Date.now()) => !!b && b.status === 'trial' && !!b.trialUntil && b.trialUntil - now < 3 * 864e5;
/** Сумма в минимальных единицах валюты (гроши, центы) → строка с валютой. */
export function price(amount: number, currency: string, locale: string) {
  try {
    const f = new Intl.NumberFormat(locale, { style: 'currency', currency, currencyDisplay: 'narrowSymbol' });
    const d = f.resolvedOptions().maximumFractionDigits ?? 2;
    return f.format(amount / 10 ** d);
  } catch { return (amount / 100).toFixed(2) + ' ' + currency; }
}

/** Возврат со страницы оплаты: …#billing=ok. Забираем до запуска приложения. */
export function takeBillingFromUrl(): boolean {
  if (typeof location === 'undefined' || location.hash !== '#billing=ok') return false;
  history.replaceState(null, '', location.pathname + location.search + '#account');
  return true;
}
export const billingOnStart = takeBillingFromUrl();

// ---------- админка разработчика ----------
export interface AdminCompany { id: string; name: string; created: number; owner: string; members: number; bookings: number; lastSeen: number | null; status: BillStatus; trialUntil: number | null; paidUntil: number | null; plan: string | null; sub: string | null; provider: string | null }
export interface AdminOverview { billing: boolean; polar: boolean; webhook: boolean; trialDays: number; quarter: { from: number; sums: { currency: string; amount: number; tax: number; n: number }[]; limit: { amount: number; currency: string } }; companies: AdminCompany[] }
export interface Payment { id: string; company_id: string; company_name: string | null; owner: string | null; provider: string; ext_id: string | null; amount: number; tax: number; currency: string; plan: string | null; created: number; note: string | null }

export const adminOverview = async () => api<AdminOverview>('/admin/overview', { auth: await authed() });
export const adminPayments = async (from: number, to: number) => (await api<{ payments: Payment[] }>(`/admin/payments?from=${from}&to=${to}`, { auth: await authed() })).payments;
export const adminExtend = async (company: string, b: { months?: number; days?: number; trialDays?: number; amount?: number; currency?: string; note?: string }) =>
  api(`/admin/companies/${e(company)}/extend`, { body: b, auth: await authed() });
export interface AccessSnap { paid_until: number | null; trial_until: number | null; plan: string | null; sub_provider: string | null; sub_status: string | null }
export interface AdminAction { id: string; action: 'extend' | 'trial' | 'revoke'; months: number | null; days: number | null; before: AccessSnap; after: AccessSnap; amount: number | null; currency: string | null; note: string | null; created: number; undone: number | null }
export interface AdminStats {
  now: number;
  totals: { users: number; companies: number; teams: number; bookings: number; paying: number; trial: number; active7: number; active30: number; deleting: number };
  base: { users: number; companies: number };
  users: { d: number; n: number }[]; companies: { d: number; n: number }[]; payments: { d: number; currency: string; n: number }[];
  /** новые пользователи по дням и метке соцсети ('' — без метки); у старого сервера поля нет */
  sources?: { d: number; src: string; n: number }[];
}
export const adminRevoke = async (company: string, b: { refund?: number; currency?: string; note?: string }) => api(`/admin/companies/${e(company)}/revoke`, { body: b, auth: await authed() });
export const adminHistory = async (company: string) => api<{ actions: AdminAction[]; payments: { id: string; provider: string; amount: number; currency: string; plan: string | null; created: number; note: string | null }[] }>(`/admin/companies/${e(company)}/history`, { auth: await authed() });
export const adminUndo = async (id: string) => api(`/admin/actions/${e(id)}/undo`, { body: {}, auth: await authed() });
export const adminStats = async () => api<AdminStats>('/admin/stats', { auth: await authed() });
export const adminSetLimit = async (amount: number, currency: string) => api('/admin/settings', { method: 'PUT', body: { quarterLimit: { amount, currency } }, auth: await authed() });

/** Журнал продаж в CSV (для ewidencja sprzedaży / бухгалтера). */
/** Ячейка CSV (разделитель «;»). Тексты пишут пользователи: «=…», «+…», «@…» Excel принял бы за формулу — экранируем апострофом. */
export const csvCell = (v: unknown) => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s)) s = "'" + s; return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

export function paymentsCsv(rows: Payment[]) {
  const q = csvCell;
  const head = ['date', 'amount', 'tax', 'currency', 'plan', 'provider', 'order', 'company', 'owner', 'note'];
  const lines = rows.map((p) => [new Date(p.created).toISOString().slice(0, 10), (p.amount / 100).toFixed(2), (p.tax / 100).toFixed(2), p.currency, p.plan, p.provider, p.ext_id, p.company_name, p.owner, p.note].map(q).join(';'));
  return '﻿' + [head.join(';'), ...lines].join('\n');
}
