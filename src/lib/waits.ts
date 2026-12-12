import { conflicts } from './booking';
import { addD, pd, ymd } from './dates';
import type { Booking, Venue, Wait } from './types';

/** Свободен ли зал весь день ds (ни одна активная бронь его не задевает). */
export function venueFree(all: Booking[], venue: string, ds: string) {
  const day = { id: '__day', venue, date: ds, endDate: ymd(addD(pd(ds), 1)), start: '00:00', end: '00:00', status: 'confirmed' } as Booking;
  return conflicts(day, all).length === 0;
}

/** Подходит ли ожидающему свободный день: нужный зал (или любой работающий, если зал не важен) свободен. */
export function waitFits(w: Wait, all: Booking[], venues: Venue[]) {
  if (w.venue) return venueFree(all, w.venue, w.date);
  return venues.some((v) => v.on && venueFree(all, v.id, w.date));
}

export interface FreeWait { date: string; list: Wait[]; key: string }

/**
 * Напоминания «освободилась дата»: будущие (и сегодняшние) даты, где кто-то ждёт и место теперь есть.
 * Ключ меняется, когда меняется очередь, — смахнутое напоминание вернётся, если добавится новый ожидающий.
 */
export function freeWaits(waits: Wait[], all: Booking[], venues: Venue[], today: string, dismissed: Set<string>): FreeWait[] {
  const by = new Map<string, Wait[]>();
  for (const w of waits) if (w.date >= today && waitFits(w, all, venues)) by.set(w.date, [...(by.get(w.date) || []), w]);
  return [...by.entries()].sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, list]) => ({ date, list, key: `wait:${date}:${list.map((w) => w.id).sort().join(',')}` }))
    .filter((x) => !dismissed.has(x.key));
}

export const waitsOn = (waits: Wait[] | undefined, ds: string) => (waits || []).filter((w) => w.date === ds);
