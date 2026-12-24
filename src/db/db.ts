import Dexie, { type EntityTable } from 'dexie';
import type { Booking, Data, Venue, Wait } from '../lib/types';

/** Изменение, которое ещё не отправлено в облако. */
export interface Outbox { key: string; kind: Kind; id: string; at: number }
export type Kind = 'venue' | 'booking' | 'wait';

/**
 * Главная копия данных — в браузере этого устройства (IndexedDB): приложение работает и без интернета.
 * Если пользователь вошёл через Google, изменения дополнительно синхронизируются с облаком (src/lib/sync.ts).
 */
export class EventArsDB extends Dexie {
  venues!: EntityTable<Venue, 'id'>;
  bookings!: EntityTable<Booking, 'id'>;
  meta!: EntityTable<{ key: string; value: unknown }, 'key'>;
  outbox!: EntityTable<Outbox, 'key'>;
  waits!: EntityTable<Wait, 'id'>;
  constructor(name = 'eventars') {
    super(name);
    // Версии только добавляются, старые не меняются: так данные переживают любые обновления.
    this.version(1).stores({ venues: 'id', bookings: 'id, venue, date' });
    // v2: служебная таблица (настройки уведомлений, показанные уведомления) — нужна и service worker'у.
    this.version(2).stores({ meta: 'key' });
    // v3: очередь изменений для отправки в облако.
    this.version(3).stores({ outbox: 'key' });
    // v4: лист ожидания (клиенты, которые ждут занятую дату).
    this.version(4).stores({ waits: 'id, date' });
  }
}

/**
 * Своя компания — база «eventars» (как всегда). Компания, куда пригласили сотрудником, — отдельная база
 * «eventars-<id компании>»: данные разных компаний никогда не смешиваются. Какая открыта — prefs «company».
 */
export const companyDbName = (company: string | null) => (company ? 'eventars-' + company : 'eventars');
export function activeCompanyPref(): string | null {
  if (demoMode()) return null;
  try { return (globalThis as { localStorage?: { getItem(k: string): string | null } }).localStorage?.getItem('eventars.company') ?? null; } catch { return null; } // в service worker localStorage нет
}
/**
 * Демо без входа: отдельная база «eventars-demo» с примерами. Она живёт только на устройстве,
 * в облако не попадает (входа нет) и удаляется при выходе из демо или при входе через Google.
 */
export const DEMO_DB = 'eventars-demo';
export function demoMode(): boolean {
  try { return (globalThis as { localStorage?: { getItem(k: string): string | null } }).localStorage?.getItem('eventars.demoMode') === '1'; } catch { return false; }
}
export function setDemoMode(on: boolean) {
  const ls = (globalThis as { localStorage?: { setItem(k: string, v: string): void; removeItem(k: string): void } }).localStorage;
  try { if (on) ls?.setItem('eventars.demoMode', '1'); else ls?.removeItem('eventars.demoMode'); } catch { /* нет хранилища */ }
}
/** База своей компании: здесь же общие настройки (вход, уведомления, язык). */
export const home = new EventArsDB('eventars');
const activeName = demoMode() ? DEMO_DB : companyDbName(activeCompanyPref());
/** База открытой компании (помещения, брони, очередь синхронизации). */
export const db = activeName === 'eventars' ? home : new EventArsDB(activeName);

export async function getMeta<T>(key: string, def: T): Promise<T> {
  try { const r = await home.meta.get(key); return (r?.value as T) ?? def; } catch { return def; }
}
export const setMeta = (key: string, value: unknown) => home.meta.put({ key, value });
export const delMeta = (key: string) => home.meta.delete(key);

export async function readAll(): Promise<Data> {
  const [venues, bookings, waits] = await Promise.all([db.venues.toArray(), db.bookings.toArray(), db.waits.toArray()]);
  return { venues, bookings, waits };
}

/** Примеры (id «demo-…») живут только на устройстве и в облако не попадают. */
export const isDemoId = (id: string) => id.startsWith('demo-');

/** Сообщает синхронизации, что на устройстве что-то изменилось. */
export const localChange = new EventTarget();
const changed = <T>(x: T) => { localChange.dispatchEvent(new Event('change')); return x; };
const mark = (kind: Kind, id: string, at: number) => (isDemoId(id) ? undefined : db.outbox.put({ key: `${kind}:${id}`, kind, id, at }));

export const putBooking = (b: Booking) => {
  const at = Date.now();
  return db.transaction('rw', db.bookings, db.outbox, async () => {
    await db.bookings.put({ ...b, updatedAt: at });
    await mark('booking', b.id, at);
  }).then(changed);
};
export const deleteBooking = (id: string) =>
  db.transaction('rw', db.bookings, db.outbox, async () => {
    await db.bookings.delete(id);
    await mark('booking', id, Date.now());
  }).then(changed);
export const putVenue = (v: Venue) => {
  const at = Date.now();
  return db.transaction('rw', db.venues, db.outbox, async () => {
    await db.venues.put({ ...v, updatedAt: at });
    await mark('venue', v.id, at);
  }).then(changed);
};

export const putWait = (w: Wait) => {
  const at = Date.now();
  return db.transaction('rw', db.waits, db.outbox, async () => {
    await db.waits.put({ ...w, updatedAt: at });
    await mark('wait', w.id, at);
  }).then(changed);
};
export const deleteWait = (id: string) =>
  db.transaction('rw', db.waits, db.outbox, async () => {
    await db.waits.delete(id);
    await mark('wait', id, Date.now());
  }).then(changed);

/** Удаляет помещение вместе с его бронями. */
export const deleteVenue = (id: string) =>
  db.transaction('rw', db.venues, db.bookings, db.outbox, async () => {
    const at = Date.now();
    const ids = (await db.bookings.where('venue').equals(id).primaryKeys()) as string[];
    await db.bookings.bulkDelete(ids);
    for (const b of ids) await mark('booking', b, at);
    await db.venues.delete(id);
    await mark('venue', id, at);
  }).then(changed);

/**
 * Полностью заменяет данные (восстановление из бэкапа, примеры, очистка) — только по действию пользователя.
 * При входе в аккаунт замена уходит и в облако: восстановленные записи считаются самыми новыми.
 * Лист ожидания меняется, только если он передан (в старых бэкапах его нет — тогда он остаётся как был).
 */
export const replaceAll = (d: Data) =>
  db.transaction('rw', db.venues, db.bookings, db.waits, db.outbox, async () => {
    if (Array.isArray(d.waits)) {
      const at = Date.now();
      for (const id of (await db.waits.toCollection().primaryKeys()) as string[]) await mark('wait', id, at);
      await db.waits.clear();
      await db.waits.bulkPut(d.waits.map((w) => ({ ...w, updatedAt: at })));
      for (const w of d.waits) await mark('wait', w.id, at);
    }
    const at = Date.now();
    for (const id of (await db.bookings.toCollection().primaryKeys()) as string[]) await mark('booking', id, at);
    for (const id of (await db.venues.toCollection().primaryKeys()) as string[]) await mark('venue', id, at);
    await db.bookings.clear();
    await db.venues.clear();
    await db.venues.bulkPut(d.venues.map((v) => ({ ...v, updatedAt: at })));
    await db.bookings.bulkPut(d.bookings.map((b) => ({ ...b, updatedAt: at })));
    for (const v of d.venues) await mark('venue', v.id, at);
    for (const b of d.bookings) await mark('booking', b.id, at);
  }).then(changed);

/**
 * Добавить данные, перенесённые с другого устройства или из браузера (по коду). Ничего не удаляет:
 * новые записи добавляются, более свежие заменяют старые. Возвращает, сколько записей добавлено или обновлено.
 */
export const mergeData = (d: Data) =>
  db.transaction('rw', db.venues, db.bookings, db.waits, db.outbox, async () => {
    const now = Date.now();
    let n = 0;
    for (const w of d.waits || []) {
      const at = w.updatedAt || now, cur = await db.waits.get(w.id);
      if (cur && (cur.updatedAt || 0) >= at) continue;
      await db.waits.put({ ...w, updatedAt: at });
      await mark('wait', w.id, at);
      n++;
    }
    for (const v of d.venues) {
      const at = v.updatedAt || now, cur = await db.venues.get(v.id);
      if (cur && (cur.updatedAt || 0) >= at) continue;
      await db.venues.put({ ...v, updatedAt: at });
      await mark('venue', v.id, at);
      n++;
    }
    for (const b of d.bookings) {
      const at = b.updatedAt || now, cur = await db.bookings.get(b.id);
      if (cur && (cur.updatedAt || 0) >= at) continue;
      await db.bookings.put({ ...b, updatedAt: at });
      await mark('booking', b.id, at);
      n++;
    }
    return n;
  }).then(changed);

/** Убрать только примеры (свои данные не трогает). */
export const removeDemo = () =>
  db.transaction('rw', db.venues, db.bookings, async () => {
    await db.bookings.filter((b) => isDemoId(b.id)).delete();
    await db.venues.filter((v) => isDemoId(v.id)).delete();
  }).then(changed);

/** Просит браузер не удалять данные при нехватке места. */
export async function persist() {
  // persist есть только в окне (не в service worker) — тип расширяем вручную.
  const st = navigator.storage as (StorageManager & { persist?: () => Promise<boolean> }) | undefined;
  try { if (st?.persist) await st.persist(); } catch { /* не поддерживается */ }
}
