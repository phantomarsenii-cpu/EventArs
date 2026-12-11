import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, deleteBooking, deleteVenue, putBooking, putVenue, removeDemo, replaceAll, setMeta } from '../db/db';
import { accessLost, applyRemote, syncNow, syncState } from './sync';
import { can, canChange, canManage, grantable } from './roles';
import type { Booking, Venue } from './types';

const V = (id: string, o: Partial<Venue> = {}): Venue => ({ id, name: 'Sala ' + id, cap: 50, color: '#7B6CF6', icon: 'venues', feat: [], desc: '', photo: '', on: true, ...o });
const B = (id: string, o: Partial<Booking> = {}): Booking => ({
  id, venue: 'v1', date: '2027-03-10', endDate: '2027-03-10', start: '12:00', end: '16:00', client: 'Anna', phone: '', guests: 10,
  type: 'wedding', title: '', total: 1000, deposit: 0, paid: 0, status: 'confirmed', note: '', receipt: '', ...o,
});

beforeEach(async () => {
  await Promise.all([db.venues.clear(), db.bookings.clear(), db.outbox.clear(), db.meta.clear()]);
  vi.unstubAllGlobals();
});

describe('очередь изменений', () => {
  it('сохранение и удаление попадают в очередь, примеры — нет', async () => {
    await putVenue(V('v1'));
    await putBooking(B('b1'));
    await putBooking(B('demo-b1'));
    await deleteBooking('b1');
    const keys = (await db.outbox.toArray()).map((o) => o.key).sort();
    expect(keys).toEqual(['booking:b1', 'venue:v1']);
    expect((await db.venues.get('v1'))?.updatedAt).toBeGreaterThan(0);
  });
  it('удаление помещения ставит в очередь и его брони', async () => {
    await putVenue(V('v1'));
    await putBooking(B('b1'));
    await putBooking(B('b2'));
    await db.outbox.clear();
    await deleteVenue('v1');
    expect((await db.outbox.toArray()).map((o) => o.key).sort()).toEqual(['booking:b1', 'booking:b2', 'venue:v1']);
    expect(await db.bookings.count()).toBe(0);
  });
  it('«удалить примеры» не трогает свои данные', async () => {
    await replaceAll({ venues: [V('demo-v1'), V('v1')], bookings: [B('demo-b1', { venue: 'demo-v1' }), B('b1')] });
    await removeDemo();
    expect((await db.venues.toArray()).map((v) => v.id)).toEqual(['v1']);
    expect((await db.bookings.toArray()).map((b) => b.id)).toEqual(['b1']);
  });
});

describe('изменения из облака', () => {
  it('новое применяется, удаление применяется', async () => {
    await applyRemote([
      { kind: 'venue', id: 'v1', data: { ...V('v1') }, updated: 100 },
      { kind: 'booking', id: 'b1', data: { ...B('b1') }, updated: 100 },
    ]);
    expect((await db.bookings.get('b1'))?.updatedAt).toBe(100);
    await applyRemote([{ kind: 'booking', id: 'b1', data: null, updated: 200 }]);
    expect(await db.bookings.get('b1')).toBeUndefined();
    expect(await db.outbox.count()).toBe(0); // применённое из облака обратно не отправляется
  });
  it('более новая правка на устройстве не затирается', async () => {
    await putBooking(B('b1', { client: 'Локально' }));
    await applyRemote([{ kind: 'booking', id: 'b1', data: { ...B('b1', { client: 'Старое из облака' }) }, updated: 1 }]);
    expect((await db.bookings.get('b1'))?.client).toBe('Локально');
    await applyRemote([{ kind: 'booking', id: 'b1', data: null, updated: 1 }]);
    expect(await db.bookings.get('b1')).toBeDefined(); // старое удаление тоже не сработает
  });
  it('данные из облака проверяются (мусор не попадает в базу)', async () => {
    await applyRemote([{ kind: 'booking', id: 'b1', data: { id: 'b1', date: 'не дата' }, updated: 5 }]);
    await applyRemote([{ kind: 'booking', id: 'b2', data: { ...B('b2'), receipt: 'javascript:alert(1)' }, updated: 5 }]);
    expect(await db.bookings.get('b1')).toBeUndefined();
    expect((await db.bookings.get('b2'))?.receipt).toBe('');
  });
});

describe('синхронизация', () => {
  it('отправляет очередь, забирает новое, очищает очередь', async () => {
    await setMeta('auth', { token: 't', email: 'a@b.c', name: '' });
    await putVenue(V('v1'));
    await putBooking(B('b1'));
    const calls: { since: number; changes: { id: string }[] }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => {
      const b = JSON.parse(String(init.body));
      calls.push(b);
      return new Response(JSON.stringify({ cursor: 7, more: false, changes: [{ kind: 'booking', id: 'b9', data: { ...B('b9') }, updated: 50 }] }), { status: 200 });
    }));
    await syncNow();
    expect(calls[0].since).toBe(0);
    expect(calls[0].changes.map((c) => c.id).sort()).toEqual(['b1', 'v1']);
    expect(await db.outbox.count()).toBe(0);
    expect(await db.bookings.get('b9')).toBeDefined();
    expect((await db.meta.get('syncCursor'))?.value).toBe(7);
  });
  it('без сети очередь сохраняется', async () => {
    await setMeta('auth', { token: 't', email: 'a@b.c', name: '' });
    await putBooking(B('b1'));
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    await syncNow();
    expect(await db.outbox.count()).toBe(1);
    expect(await db.bookings.count()).toBe(1);
  });
  it('истёкший вход: выходим, данные остаются', async () => {
    await setMeta('auth', { token: 't', email: 'a@b.c', name: '' });
    await putBooking(B('b1'));
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"session expired"}', { status: 401 })));
    await syncNow();
    expect(await db.meta.get('auth')).toBeUndefined();
    expect(await db.bookings.count()).toBe(1);
    expect(await db.outbox.count()).toBe(1);
  });
});

describe('роли', () => {
  it('правку без прав сервер вернул — восстанавливается серверная версия, даже если локальная новее', async () => {
    await setMeta('auth', { token: 't', email: 'a@b.c', name: '' });
    await putBooking(B('b1', { client: 'Локально' })); // updatedAt = сейчас
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      cursor: 3, more: false, changes: [], role: 'viewer',
      restore: [{ kind: 'booking', id: 'b1', data: { ...B('b1', { client: 'Сервер' }) }, updated: 5 }],
    }), { status: 200 })));
    await syncNow();
    expect((await db.bookings.get('b1'))?.client).toBe('Сервер');
    expect(await db.outbox.count()).toBe(0);
    expect(syncState().role).toBe('viewer');
  });
  it('удалённую без прав запись сервер не знает — restore с null убирает её с устройства', async () => {
    await setMeta('auth', { token: 't', email: 'a@b.c', name: '' });
    await putBooking(B('bx'));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ cursor: 1, more: false, changes: [], restore: [{ kind: 'booking', id: 'bx', data: null, updated: 0 }] }), { status: 200 })));
    await syncNow();
    expect(await db.bookings.get('bx')).toBeUndefined();
  });
  it('доступ к компании закрыт (403): данные на месте, статус denied', async () => {
    await setMeta('auth', { token: 't', email: 'a@b.c', name: '' });
    await putBooking(B('b1'));
    let lost = 0;
    accessLost.addEventListener('lost', () => lost++);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"no access"}', { status: 403 })));
    await syncNow();
    expect(syncState().status).toBe('denied');
    expect(lost).toBe(1);
    expect(await db.bookings.count()).toBe(1);
    expect(await db.meta.get('auth')).toBeDefined();
  });
  it('права ролей', () => {
    expect(can('owner')).toEqual({ editBookings: true, deleteBookings: true, editVenues: true, manageTeam: true, manageData: true });
    expect(can('admin')).toMatchObject({ editVenues: true, manageTeam: true, manageData: false });
    expect(can('manager')).toEqual({ editBookings: true, deleteBookings: false, editVenues: false, manageTeam: false, manageData: false });
    expect(can('viewer')).toEqual({ editBookings: false, deleteBookings: false, editVenues: false, manageTeam: false, manageData: false });
    expect(grantable('owner')).toEqual(['admin', 'manager', 'viewer']);
    expect(grantable('admin')).toEqual(['manager', 'viewer']);
    expect(grantable('manager')).toEqual([]);
    expect(canManage('admin', 'admin')).toBe(false);
    expect(canManage('owner', 'admin')).toBe(true);
    expect(canManage('owner', 'owner')).toBe(false);
    expect(canChange('manager', 'booking', false)).toBe(true);
    expect(canChange('manager', 'booking', true)).toBe(false);
    expect(canChange('manager', 'venue', false)).toBe(false);
  });
});

describe('обновление базы v2 → v3', () => {
  it('брони, залы и настройки сохраняются', async () => {
    const Dexie = (await import('dexie')).default;
    const { EventArsDB } = await import('../db/db');
    const old = new Dexie('migr-v2');
    old.version(1).stores({ venues: 'id', bookings: 'id, venue, date' });
    old.version(2).stores({ meta: 'key' });
    await old.table('venues').put(V('v1'));
    await old.table('bookings').put(B('b1'));
    await old.table('meta').put({ key: 'notify', value: { on: true } });
    old.close();
    const n = new EventArsDB('migr-v2');
    expect(await n.venues.count()).toBe(1);
    expect(await n.bookings.count()).toBe(1);
    expect((await n.meta.get('notify'))?.value).toEqual({ on: true });
    expect(await n.outbox.count()).toBe(0);
    n.close();
  });
});
