import { ymd } from './dates';
import type { Booking, Payment } from './types';

/** Сумма в копейках — чтобы 0,1 + 0,2 не превращалось в 0,30000000000000004. */
const c = (v: number) => Math.round(v * 100);
export const paySum = (p: { amount: number }[]) => p.reduce((s, x) => s + c(+x.amount || 0), 0) / 100;

/**
 * Оплаты брони для показа и отчётов. У старых броней списка нет — тогда одна оплата на сумму paid без даты
 * (date = '', legacy = true): дата неизвестна, но деньги не теряются.
 */
export type PayLine = Payment & { legacy?: boolean };
export function payLines(b: Booking): PayLine[] {
  if (b.payments?.length) return [...b.payments].sort((a, z) => (a.date < z.date ? -1 : a.date > z.date ? 1 : 0));
  return +b.paid > 0 ? [{ id: 'legacy', date: '', amount: +b.paid, method: 'other', legacy: true }] : [];
}

/** Сколько денег пришло в месяце (по датам оплат). Старые оплаты без даты сюда не попадают — их считаем отдельно. */
export function receivedIn(all: Booking[], y: number, m: number) {
  const a = ymd(new Date(y, m, 1)), z = ymd(new Date(y, m + 1, 0));
  let sum = 0, undated = 0;
  for (const b of all) {
    if (!b.payments?.length) { if (+b.paid > 0 && b.date >= a && b.date <= z) undated += c(+b.paid); continue; }
    for (const p of b.payments) if (p.date >= a && p.date <= z) sum += c(p.amount);
  }
  return { sum: sum / 100, undated: undated / 100 };
}
