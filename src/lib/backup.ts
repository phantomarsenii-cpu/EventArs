import { endD } from './booking';
import { isHm, isYmd } from './dates';
import { COLORS, FEATS, PAY_METHODS, TYPES, VICONS, type Booking, type Data, type Num, type Payment, type Status, type Venue, type Wait } from './types';

/**
 * Файл бэкапа: { app: 'EventArs', format: 1, exportedAt, data: { venues, bookings } }.
 * Тот же формат, что и в прототипе, поэтому данные из прототипа переносятся через «Восстановить из файла».
 */
export const makeBackup = (d: Data, now = Date.now()) =>
  JSON.stringify({ app: 'EventArs', format: 1, exportedAt: now, data: d });

const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max);
const num = (v: unknown): Num => (v === '' || v == null || !isFinite(+v!) ? '' : Math.max(0, +v!));
const img = (v: unknown) => (typeof v === 'string' && /^data:image\/(png|jpe?g|webp|gif);base64,/.test(v) ? v : '');
const hex = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : COLORS[0]);
const upd = (v: unknown) => (typeof v === 'number' && isFinite(v) && v > 0 ? { updatedAt: Math.round(v) } : {});
const ST: Status[] = ['pending', 'confirmed', 'cancelled'];

export function cleanVenue(x: any): Venue | null {
  if (!x || typeof x !== 'object' || !str(x.id)) return null;
  return {
    id: str(x.id, 64),
    name: str(x.name, 120) || '?',
    cap: Math.max(1, Math.round(+x.cap) || 1),
    color: hex(x.color),
    icon: VICONS.includes(x.icon) ? x.icon : 'venues',
    feat: Array.isArray(x.feat) ? x.feat.filter((f: unknown) => (FEATS as readonly unknown[]).includes(f)) : [],
    desc: str(x.desc),
    photo: img(x.photo),
    on: x.on !== false,
    ...upd(x.updatedAt),
  };
}

/** Оплаты брони: только с датой и суммой больше нуля, не больше 200. Пусто — ключа нет совсем. */
export function cleanPayments(v: unknown): Payment[] {
  if (!Array.isArray(v)) return [];
  const out: Payment[] = [];
  for (const p of v.slice(0, 200)) {
    if (!p || typeof p !== 'object' || !isYmd(p.date)) continue;
    const amount = Math.round(Math.max(0, +p.amount || 0) * 100) / 100;
    if (!(amount > 0)) continue;
    out.push({ id: str(p.id, 64) || 'p' + out.length, date: p.date, amount, method: PAY_METHODS.includes(p.method) ? p.method : 'other' });
  }
  return out;
}
const pays = (v: unknown) => { const p = cleanPayments(v); return p.length ? { payments: p } : {}; };

export function cleanWait(x: any): Wait | null {
  if (!x || typeof x !== 'object' || !str(x.id) || !isYmd(x.date)) return null;
  return {
    id: str(x.id, 64), date: x.date, venue: str(x.venue, 64), client: str(x.client, 200), phone: str(x.phone, 60),
    guests: num(x.guests), note: str(x.note), ...upd(x.updatedAt),
  };
}

export function cleanBooking(x: any): Booking | null {
  if (!x || typeof x !== 'object' || !str(x.id) || !isYmd(x.date)) return null;
  const start = isHm(x.start) ? x.start : '00:00', end = isHm(x.end) ? x.end : '00:00';
  const b: Booking = {
    id: str(x.id, 64),
    venue: str(x.venue, 64),
    date: x.date,
    endDate: '',
    start,
    end,
    client: str(x.client, 200),
    phone: str(x.phone, 60),
    guests: num(x.guests),
    type: (TYPES as readonly string[]).includes(x.type) ? x.type : 'other',
    title: str(x.title, 200),
    total: num(x.total),
    deposit: num(x.deposit),
    paid: num(x.paid),
    status: ST.includes(x.status) ? x.status : 'pending',
    note: str(x.note),
    receipt: img(x.receipt),
    ...pays(x.payments),
    ...upd(x.updatedAt),
  };
  b.endDate = endD({ date: b.date, start, end, endDate: isYmd(x.endDate) ? x.endDate : undefined });
  return b;
}

/** Проверяет и чистит данные. Брони без существующего помещения отбрасываются. */
export function cleanData(d: any): Data {
  const venues = (Array.isArray(d?.venues) ? d.venues : []).map(cleanVenue).filter(Boolean) as Venue[];
  const ids = new Set(venues.map((v) => v.id));
  const bookings = (Array.isArray(d?.bookings) ? d.bookings : [])
    .map(cleanBooking)
    .filter((b: Booking | null): b is Booking => !!b && ids.has(b.venue));
  if (!Array.isArray(d?.waits)) return { venues, bookings };
  const waits = (d.waits as unknown[]).map(cleanWait).filter((w): w is Wait => !!w && (!w.venue || ids.has(w.venue)));
  return { venues, bookings, waits };
}

export type ParsedBackup = { ok: true; data: Data; exportedAt: number } | { ok: false };

export function parseBackup(text: string): ParsedBackup {
  try {
    const o = JSON.parse(text);
    if (!o || o.app !== 'EventArs' || !o.data || !Array.isArray(o.data.venues) || !Array.isArray(o.data.bookings)) return { ok: false };
    return { ok: true, data: cleanData(o.data), exportedAt: +o.exportedAt || Date.now() };
  } catch {
    return { ok: false };
  }
}
