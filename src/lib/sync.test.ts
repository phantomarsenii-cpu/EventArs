import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db, deleteBooking, deleteVenue, mergeData, putBooking, putVenue, removeDemo, replaceAll, setMeta } from '../db/db';
import { accessLost, applyRemote, syncNow, syncState } from './sync';
import { bookingNeeds, calView, can, canChange, canManage, cleanPerms, cleanTitle, grantablePerms, PERMS, permsOf, PRESET } from './roles';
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

describe('перенос по коду', () => {
  it('добавляет новое, обновляет более старое, ничего не удаляет и ставит в очередь', async () => {
    await putVenue(V('v1'));
    await putBooking(B('keep', { client: 'Местная' }));
    const localAt = (await db.bookings.get('keep'))!.updatedAt!;
    await db.outbox.clear();
    const n = await mergeData({
      venues: [V('v2', { updatedAt: 10 })],
      bookings: [B('new', { updatedAt: 20 }), B('keep', { client: 'Старая из браузера', updatedAt: localAt - 1000 })],
    });
    expect(n).toBe(2);
    expect((await db.bookings.get('keep'))!.client).toBe('Местная'); // на устройстве новее — не затирается
    expect(await db.bookings.get('new')).toBeDefined();
    expect(await db.venues.count()).toBe(2);
    expect((await db.outbox.toArray()).map((o) => o.key).sort()).toEqual(['booking:new', 'venue:v2']);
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
  it('разрешения: что нужно для изменения брони', () => {
    const b = { id: 'b', client: 'Anna', status: 'confirmed', total: 100, updatedAt: 1 };
    expect(bookingNeeds(null, b)).toEqual(['create']);
    expect(bookingNeeds(b, null)).toEqual(['delete']);
    expect(bookingNeeds(b, { ...b, updatedAt: 5 })).toEqual([]);
    expect(bookingNeeds(b, { ...b, status: 'cancelled' })).toEqual(['cancel']);
    expect(bookingNeeds({ ...b, status: 'cancelled' }, b)).toEqual(['cancel']);
    expect(bookingNeeds(b, { ...b, status: 'pending' })).toEqual(['edit']);
    expect(bookingNeeds(b, { ...b, total: 200 })).toEqual(['edit']);
    expect(bookingNeeds(b, { ...b, total: '100' })).toEqual([]); // 100 и "100" — одно и то же
    expect(bookingNeeds(b, { ...b, note: '' })).toEqual([]); // пустое поле = нет поля
    expect(bookingNeeds(b, { ...b, status: 'cancelled', client: 'X' })).toEqual(['cancel', 'edit']);
    expect(canChange(['create'], 'venue', null, { id: 'v' })).toBe(false);
    expect(canChange(['venues'], 'venue', null, null)).toBe(true);
  });
  it('разрешения: кто кому что выдаёт', () => {
    expect(can('owner', [])).toMatchObject({ create: true, delete: true, team: true, data: true });
    expect(can('admin', PRESET.admin)).toMatchObject({ venues: true, team: true, data: false });
    expect(can('manager', ['create'])).toEqual({ create: true, edit: false, cancel: false, delete: false, venues: false, team: false, data: false, clients: true });
    expect(permsOf('manager', null)).toEqual(['create', 'edit', 'cancel']); // старые участники — права по роли
    expect(permsOf('manager', '')).toEqual([]);
    expect(permsOf('viewer', 'delete,create')).toEqual(['create', 'delete']);
    expect(grantablePerms('owner', [])).toContain('team');
    expect(grantablePerms('admin', ['create', 'team'])).toEqual(['create']); // «Команда» — только от владельца
    expect(grantablePerms('manager', ['create'])).toEqual([]);
    expect(canManage('admin', ['create', 'edit', 'team'], 'manager', ['create'])).toBe(true);
    expect(canManage('admin', ['create', 'team'], 'manager', ['create', 'delete'])).toBe(false);
    expect(canManage('admin', PRESET.admin, 'admin', PRESET.admin)).toBe(false);
    expect(canManage('owner', PERMS, 'owner', PERMS)).toBe(false);
    expect(cleanPerms(['team', 'create'])).toEqual(['create', 'team']);
    expect(cleanPerms(['x'])).toBeNull();
  });
  it('«Только календарь»: ничего не может, клиентов не видит', () => {
    expect(permsOf('calendar', 'create,delete,team')).toEqual([]); // даже если в базе что-то записано
    expect(can('calendar', ['create'])).toMatchObject({ create: false, edit: false, delete: false, venues: false, data: false, clients: false });
    expect(canChange(permsOf('calendar', null), 'booking', null, { id: 'b' })).toBe(false);
    expect(canManage('admin', ['create', 'team'], 'calendar', [])).toBe(true); // админ с «Командой» может её менять
    const full = { ...B('b1'), client: 'Anna Kowalska', phone: '+48 600', note: 'код от двери 1234', total: 5000, paid: 1000, deposit: 500, receipt: 'data:image/jpeg;base64,xx', title: 'Wesele Anny', payments: [{ id: 'p', amount: 1000 }] };
    const v = calView(full as unknown as Record<string, unknown>);
    expect(Object.keys(v).sort()).toEqual(['date', 'end', 'endDate', 'guests', 'id', 'start', 'status', 'type', 'venue'].filter((k) => k in full).sort());
    expect(JSON.stringify(v)).not.toMatch(/Anna|600|1234|5000|Wesele|base64/);
    expect(cleanTitle('  Уборщица  ')).toBe('Уборщица');
    expect(cleanTitle('<b>x</b>')).toBe('bx/b');
    expect(cleanTitle('   ')).toBeNull();
    expect(cleanTitle('a'.repeat(99))?.length).toBe(40);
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
