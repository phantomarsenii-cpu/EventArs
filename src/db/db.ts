import Dexie, { type EntityTable } from 'dexie';
import type { Booking, Data, Venue } from '../lib/types';

/** Всё хранится в браузере этого устройства (IndexedDB). Сервера нет. */
class EventArsDB extends Dexie {
  venues!: EntityTable<Venue, 'id'>;
  bookings!: EntityTable<Booking, 'id'>;
  constructor(name = 'eventars') {
    super(name);
    this.version(1).stores({ venues: 'id', bookings: 'id, venue, date' });
  }
}

export const db = new EventArsDB();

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
  try { if (navigator.storage?.persist) await navigator.storage.persist(); } catch { /* не поддерживается */ }
}
