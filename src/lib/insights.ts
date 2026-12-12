import { addD, pd, ymd } from './dates';
import type { Booking, Venue, Wait } from './types';
import { venueFree } from './waits';

/*
 * Подсказки по загрузке и цене — считаются на устройстве по броням, без сервера.
 *  hot  — в ближайшие полгода какой-то день недели (пт/сб/вс) в месяце почти весь занят: можно поднять цену;
 *  cold — в ближайшие 60 дней много свободных пятниц и суббот: стоит сделать акцию;
 *  wait — на дату ждут двое и больше: спрос выше предложения;
 *  best — самый доходный месяц за последний год;
 *  yoy  — открытый месяц по сумме броней против того же месяца год назад.
 */
export type Tip =
  | { kind: 'hot'; y: number; m: number; wd: number; pct: number }
  | { kind: 'cold'; n: number; dates: string[] }
  | { kind: 'wait'; date: string; n: number }
  | { kind: 'best'; y: number; m: number; sum: number }
  | { kind: 'yoy'; y: number; m: number; pct: number };

const act = (all: Booking[]) => all.filter((b) => b.status !== 'cancelled');
const monthSum = (all: Booking[], y: number, m: number) => {
  const a = ymd(new Date(y, m, 1)), z = ymd(new Date(y, m + 1, 0));
  return act(all).reduce((s, b) => s + (b.date >= a && b.date <= z ? +b.total || 0 : 0), 0);
};

export function insights(all: Booking[], venues: Venue[], waits: Wait[], today: string, view: { y: number; m: number }): Tip[] {
  const on = venues.filter((v) => v.on);
  const tips: Tip[] = [];
  const t0 = pd(today);
  // для занятости хватает броней рядом с ближайшим полугодием (длинные брони — до месяца назад)
  const lo = ymd(addD(t0, -31)), hi = ymd(addD(t0, 200));
  const near = act(all).filter((b) => b.date >= lo && b.date <= hi);
  if (on.length) {
    // hot: доля занятых (дата × зал) для пятниц, суббот, воскресений по месяцам ближайшего полугодия
    const hot: Extract<Tip, { kind: 'hot' }>[] = [];
    for (let k = 0; k < 6; k++) {
      const y = t0.getFullYear() + Math.floor((t0.getMonth() + k) / 12), m = (t0.getMonth() + k) % 12;
      for (const wd of [5, 6, 0]) {
        let cap = 0, busy = 0, dates = 0;
        for (let d = new Date(y, m, 1); d.getMonth() === m; d = addD(d, 1)) {
          const ds = ymd(d);
          if (d.getDay() !== wd || ds < today) continue;
          dates++;
          for (const v of on) { cap++; if (!venueFree(near, v.id, ds)) busy++; }
        }
        if (dates >= 2 && cap && busy / cap >= 0.8) hot.push({ kind: 'hot', y, m, wd, pct: Math.round((busy / cap) * 100) });
      }
    }
    tips.push(...hot.sort((a, b) => b.pct - a.pct || a.y * 12 + a.m - (b.y * 12 + b.m)).slice(0, 2));
    // cold: свободные пятницы и субботы в ближайшие 60 дней
    let n = 0;
    const dates: string[] = [];
    for (let i = 1; i <= 60; i++) {
      const d = addD(t0, i), ds = ymd(d);
      if (d.getDay() !== 5 && d.getDay() !== 6) continue;
      const free = on.filter((v) => venueFree(near, v.id, ds)).length;
      if (free) { n += free; if (dates.length < 4) dates.push(ds); }
    }
    if (n >= 3 && act(all).length >= 3) tips.push({ kind: 'cold', n, dates });
  }
  // wait: даты, на которые ждут двое и больше
  const by = new Map<string, number>();
  for (const w of waits) if (w.date >= today) by.set(w.date, (by.get(w.date) || 0) + 1);
  const hotW = [...by.entries()].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
  if (hotW) tips.push({ kind: 'wait', date: hotW[0], n: hotW[1] });
  // best: самый доходный из 12 прошедших месяцев (если доход был хотя бы в трёх)
  const past: { y: number; m: number; sum: number }[] = [];
  for (let k = 1; k <= 12; k++) {
    const d = new Date(t0.getFullYear(), t0.getMonth() - k, 1);
    past.push({ y: d.getFullYear(), m: d.getMonth(), sum: monthSum(all, d.getFullYear(), d.getMonth()) });
  }
  if (past.filter((p) => p.sum > 0).length >= 3) { const b = past.reduce((a, x) => (x.sum > a.sum ? x : a)); tips.push({ kind: 'best', ...b }); }
  // yoy: открытый в статистике месяц против того же месяца год назад
  const was = monthSum(all, view.y - 1, view.m), now = monthSum(all, view.y, view.m);
  if (was > 0 && now > 0) { const pct = Math.round(((now - was) / was) * 100); if (Math.abs(pct) >= 10) tips.push({ kind: 'yoy', y: view.y, m: view.m, pct }); }
  return tips;
}
