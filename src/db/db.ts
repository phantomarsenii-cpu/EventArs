import Dexie, { type EntityTable } from 'dexie';
import type { Booking, Data, Venue } from '../lib/types';

/** Всё хранится в браузере этого устройства (IndexedDB). Сервера нет. */
export class EventArsDB extends Dexie {
  venues!: EntityTable<Venue, 'id'>;
  bookings!: EntityTable<Booking, 'id'>;
  meta!: EntityTable<{ key: string; value: unknown }, 'key'>;
  constructor(name = 'eventars') {
    super(name);
    // Версии только добавляются, старые не меняются: так данные переживают любые обновления.
    this.version(1).stores({ venues: 'id', bookings: 'id, venue, date' });
    // v2: служебная таблица (настройки уведомлений, показанные уведомления) — нужна и service worker'у.
    this.version(2).stores({ meta: 'key' });
  }
}

export const db = new EventArsDB();

export async function getMeta<T>(key: string, def: T): Promise<T> {
  try { const r = await db.meta.get(key); return (r?.value as T) ?? def; } catch { return def; }
}
export const setMeta = (key: string, value: unknown) => db.meta.put({ key, value });

export async function readAll(): Promise<Data> {
  const [venues, bookings] = await Promise.all([db.venues.toArray(), db.bookings.toArray()]);
  return { venues, bookings };
}

export const putBooking = (b: Booking) => db.bookings.put(b);
export const deleteBooking = (id: string) => db.bookings.delete(id);
export const putVenue = (v: Venue) => db.venues.put(v);

/** Удаляет помещение вместе с его бронями. */
export const deleteVenue = (id: string) =>
  db.transaction('rw', db.venues, db.bookings, async () => {
    await db.bookings.where('venue').equals(id).delete();
    await db.venues.delete(id);
  });

/** Полностью заменяет данные (восстановление из бэкапа, примеры, очистка). */
export const replaceAll = (d: Data) =>
  db.transaction('rw', db.venues, db.bookings, async () => {
    await db.bookings.clear();
    await db.venues.clear();
    await db.venues.bulkPut(d.venues);
    await db.bookings.bulkPut(d.bookings);
  });

/** Просит браузер не удалять данные при нехватке места. */
export async function persist() {
  // persist есть только в окне (не в service worker) — тип расширяем вручную.
  const st = navigator.storage as (StorageManager & { persist?: () => Promise<boolean> }) | undefined;
  try { if (st?.persist) await st.persist(); } catch { /* не поддерживается */ }
}
