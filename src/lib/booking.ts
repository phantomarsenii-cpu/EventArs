import { addD, isYmd, mins, pd, pdT, ymd } from './dates';
import type { Booking, Data, Venue } from './types';

type Slot = Pick<Booking, 'date' | 'start' | 'end'> & { endDate?: string };

/** Дата окончания. У старых записей без endDate: если конец не позже начала — следующий день. */
export const endD = (b: Slot) =>
  isYmd(b.endDate) ? b.endDate : ymd(addD(pd(b.date), mins(b.end) <= mins(b.start) ? 1 : 0));
/** [начало, конец] в миллисекундах. */
export const span = (b: Slot): [number, number] => [pdT(b.date, b.start), pdT(endD(b), b.end)];
/** Бронь заканчивается в другой день. */
export const multi = (b: Slot) => endD(b) > b.date;
/** Бронь началась раньше и продолжается в день ds. */
export const covers = (b: Slot, ds: string) => b.date < ds && (endD(b) > ds || (endD(b) === ds && mins(b.end) > 0));
export const byStart = (a: Slot, b: Slot) => span(a)[0] - span(b)[0];

/** Ближайшая бронь после выбранного дня: начинается позже него и ещё не закончилась. Для прошедших дней — ближайшая от сейчас. */
export const nextAfter = <T extends Slot & Pick<Booking, 'status'>>(all: T[], ds: string, now: number): T | undefined =>
  all.filter((b) => b.status !== 'cancelled' && b.date > ds && span(b)[1] >= now).sort(byStart)[0];

/** Брони того же помещения, которые пересекаются по времени (отменённые не мешают). */
export function conflicts(b: Booking, all: Booking[]): Booking[] {
  if (b.status === 'cancelled') return [];
  const [a, z] = span(b);
  return all.filter((x) => {
    if (x.id === b.id || x.venue !== b.venue || x.status === 'cancelled') return false;
    const [c, d] = span(x);
    return c < z && a < d;
  });
}

/** Сколько дней месяца занято в помещении. */
export function occDays(all: Booking[], vid: string, y: number, m: number) {
  const a = ymd(new Date(y, m, 1)), z = ymd(new Date(y, m + 1, 0)), set = new Set<string>();
  for (const b of all) {
    if (b.venue !== vid || b.status === 'cancelled') continue;
    const e = endD(b);
    let d = pd(b.date);
    for (let k = 0; k < 400; k++) {
      const ds = ymd(d);
      if (ds > e || ds > z) break;
      if (ds >= a && (ds === b.date || covers(b, ds))) set.add(ds);
      d = addD(d, 1);
    }
  }
  return set.size;
}

/** Брони, которые начинаются в месяце (без отменённых). */
export function monthBookings(all: Booking[], y: number, m: number) {
  const a = ymd(new Date(y, m, 1)), z = ymd(new Date(y, m + 1, 0));
  return all.filter((b) => b.date >= a && b.date <= z && b.status !== 'cancelled');
}

export type RemKind = 'nodep' | 'pending' | 'unpaid';
export interface Reminder { b: Booking; kind: RemKind; key: string; amount: number }

/** Напоминания: нет задатка / ждёт подтверждения (ближайшие 45 дней), остаток после мероприятия. */
export function reminders(all: Booking[], now: number, dismissed: Set<string>): Reminder[] {
  const act = all.filter((b) => b.status !== 'cancelled'), out: Reminder[] = [];
  for (const b of act.filter((b) => span(b)[1] >= now).sort(byStart)) {
    if (span(b)[0] - now >= 45 * 864e5) continue;
    if (+b.deposit > 0 && +b.paid < +b.deposit) out.push({ b, kind: 'nodep', key: `${b.id}:nodep:${b.deposit}`, amount: +b.deposit });
    else if (b.status === 'pending') out.push({ b, kind: 'pending', key: `${b.id}:pending`, amount: 0 });
  }
  for (const b of act.filter((b) => span(b)[1] < now && +b.paid < +b.total).sort(byStart)) {
    const rest = +b.total - +b.paid;
    out.push({ b, kind: 'unpaid', key: `${b.id}:unpaid:${rest}`, amount: rest });
  }
  return out.filter((r) => !dismissed.has(r.key));
}

export interface Client { k: string; name: string; phone: string; list: Booking[]; sum: number }

/** Клиенты собираются из броней: один телефон — один клиент. */
export function clients(all: Booking[], locale: string): Client[] {
  const m = new Map<string, Client>();
  for (const b of all) {
    const k = String(b.phone).replace(/\D/g, '') || b.client;
    const c = m.get(k) || { k, name: b.client, phone: b.phone, list: [], sum: 0 };
    c.list.push(b);
    if (b.status !== 'cancelled') c.sum += +b.total || 0;
    m.set(k, c);
  }
  return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, locale));
}

export const balance = (b: Booking) => Math.max(0, (+b.total || 0) - (+b.paid || 0));
/** Задаток назначен, но внесён не полностью. Такая бронь не подтверждена: дата за клиентом не закреплена. */
export const depMissing = (b: Pick<Booking, 'deposit' | 'paid'>) => +b.deposit > 0 && (+b.paid || 0) < +b.deposit;
export const telOf = (p: string) => String(p).replace(/[^\d+]/g, '');
export const venueOf = (venues: Venue[], id: string): Venue =>
  venues.find((v) => v.id === id) || { id, name: '?', color: '#64748B', cap: 0, icon: 'venues', feat: [], desc: '', photo: '', on: false };

export const newId = (p: string) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const isEmpty = (d: Data) => !d.venues.length && !d.bookings.length;
