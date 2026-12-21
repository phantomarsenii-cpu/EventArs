/**
 * Синхронизация календарей (iCal): ссылки залов для других сервисов и брони с других площадок.
 * Брони с площадок в базу на устройстве не пишутся: держим их в памяти и в кэше настроек,
 * в календаре показываем отдельно и учитываем при проверке пересечений.
 */
import { api, getAuth } from './api';
import { API } from '../config';
import { addD, pad, pd, ymd } from './dates';
import type { Booking } from './types';

export interface IcalEv { u: string; s: string; e: string; t: string }
export interface Feed { id: string; venue: string; name: string; url: string; fetched: number; okAt: number; error: string | null; events: IcalEv[] }
export interface IcalState { manage: boolean; out: { venue: string; token: string; hits?: Record<string, number> }[]; feeds: Feed[] }
/** Бронь с другой площадки: обычная бронь для календаря, но только для чтения. */
export type ExtBooking = Booking & { ext: string; allDay: boolean };

const authed = async () => {
  const a = await getAuth();
  if (!a) throw new Error('no auth');
  return a;
};
const e = encodeURIComponent;
const base = (c: string) => `/companies/${e(c)}/ical`;

export const loadIcal = async (c: string) => api<IcalState>(base(c), { auth: await authed() });
export const makeLink = async (c: string, venue: string, label: string, reset = false) => api<{ token: string }>(`${base(c)}/out/${e(venue)}`, { method: 'PUT', body: { label, reset }, auth: await authed() });
export const dropLink = async (c: string, venue: string) => api(`${base(c)}/out/${e(venue)}`, { method: 'DELETE', auth: await authed() });
export const addFeed = async (c: string, venue: string, name: string, url: string) => api<{ id: string; error: string | null; n: number | null }>(`${base(c)}/feeds`, { body: { venue, name, url }, auth: await authed() });
export const dropFeed = async (c: string, id: string) => api(`${base(c)}/feeds/${e(id)}`, { method: 'DELETE', auth: await authed() });
export const refreshFeed = async (c: string, id: string) => api(`${base(c)}/feeds/${e(id)}/refresh`, { body: {}, auth: await authed() });

/** Адрес календаря зала: с часами (Google, iPhone) или целыми днями (Booking, Airbnb). */
export const feedUrl = (token: string, days = false) => `${API}/ical/${token}${days ? '-d' : ''}.ics`;
export const webcal = (url: string) => url.replace(/^https?:\/\//, 'webcal://');
export const googleAdd = (url: string) => 'https://calendar.google.com/calendar/render?cid=' + e(webcal(url));

/** Время события в местное время: «2026-12-26» — весь день, «…T16:00» — как есть, «…Z» — из UTC. */
function local(x: string): [string, string] {
  if (x.length === 10) return [x, '00:00'];
  if (x.endsWith('Z')) {
    const d = new Date(x);
    return [ymd(d), pad(d.getHours()) + ':' + pad(d.getMinutes())];
  }
  return [x.slice(0, 10), x.slice(11, 16)];
}

/** События площадок → брони для календаря (только чтение). */
export function extBookings(st: IcalState | null): ExtBooking[] {
  if (!st) return [];
  const out: ExtBooking[] = [];
  for (const f of st.feeds) {
    for (const ev of f.events) {
      const [date, start] = local(ev.s);
      let [endDate, end] = local(ev.e);
      if (endDate < date || (endDate === date && end <= start)) { endDate = ymd(addD(pd(date), 1)); end = start; }
      out.push({
        id: `x:${f.id}:${ev.u}`, venue: f.venue, date, endDate, start, end, client: f.name, phone: '', guests: '', type: 'other', title: ev.t || f.name,
        total: '', deposit: '', paid: '', status: 'confirmed', note: '', receipt: '', ext: f.name, allDay: ev.s.length === 10,
      });
    }
  }
  return out;
}
export const isExt = (b: Booking): b is ExtBooking => typeof (b as ExtBooking).ext === 'string';
