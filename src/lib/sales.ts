import { csvCell } from './billing';
import { byStart } from './booking';
import { ymd } from './dates';
import type { Booking } from './types';

/*
 * Учёт продаж за месяц (для налоговой): одна строка — одна продажа, сумма нарастающим итогом с начала месяца.
 * Продажа — бронь, которая уже прошла (дата начала в этом месяце и не позже сегодняшнего дня), на сумму брони
 * (или больше, если заплатили больше). Отменённая бронь попадает, только если деньги остались у владельца (задаток).
 * Брони месяца, которые ещё впереди, в учёт не входят: их число и сумма показываются отдельно.
 */
export interface SaleRow { b: Booking; date: string; amount: number; cum: number; kept: boolean }
export interface Sales { rows: SaleRow[]; total: number; later: { n: number; sum: number } }

const n = (v: unknown) => (isFinite(+(v as number)) ? Math.max(0, +(v as number)) : 0);
/** Сумма продажи в копейках, чтобы итог не «плыл» от дробей. */
const cents = (v: number) => Math.round(v * 100);

export function salesOf(all: Booking[], y: number, m: number, today = ymd(new Date())): Sales {
  const a = ymd(new Date(y, m, 1)), z = ymd(new Date(y, m + 1, 0));
  const rows: SaleRow[] = [];
  const later = { n: 0, sum: 0 };
  for (const b of [...all].sort(byStart)) {
    if (b.date < a || b.date > z) continue;
    const kept = b.status === 'cancelled';
    const amount = cents(kept ? n(b.paid) : Math.max(n(b.total), n(b.paid)));
    if (amount <= 0) continue;
    if (b.date > today) { if (!kept) { later.n++; later.sum += amount; } continue; }
    rows.push({ b, date: b.date, amount, cum: 0, kept });
  }
  let cum = 0;
  for (const r of rows) { cum += r.amount; r.cum = cum; }
  return {
    rows: rows.map((r) => ({ ...r, amount: r.amount / 100, cum: r.cum / 100 })),
    total: cum / 100,
    later: { n: later.n, sum: later.sum / 100 },
  };
}

/** Тот же учёт для Excel: разделитель «;», числа с десятичным разделителем языка, BOM — чтобы Excel понял UTF-8. */
export function salesCsv(s: Sales, head: string[], date: (ymd: string) => string, desc: (r: SaleRow) => string, num: (v: number) => string, totalLabel: string) {
  const lines = s.rows.map((r, i) => [i + 1, date(r.date), num(r.amount), num(r.cum), desc(r)].map(csvCell).join(';'));
  return '﻿' + [head.map(csvCell).join(';'), ...lines, [totalLabel, '', num(s.total), '', ''].map(csvCell).join(';')].join('\n');
}
