import 'fake-indexeddb/auto';
import Dexie from 'dexie';
import { describe, expect, it } from 'vitest';
import { dueReminders, nextAt, noteText, NOTIFY_DEFAULT } from './notify';
import { LANGS, langLoaded, makeI18n, notePack } from '../i18n/core';
import { loadLang } from '../i18n/load';
import { EventArsDB } from '../db/db';
import type { Booking, Data } from './types';

const B = (o: Partial<Booking>): Booking => ({
  id: 'b1', venue: 'v1', date: '2026-06-10', endDate: '2026-06-10', start: '14:00', end: '18:00', client: 'Anna', phone: '',
  guests: 40, type: 'wedding', title: '', total: 5000, deposit: 1000, paid: 0, status: 'confirmed', note: '', receipt: '', ...o,
});
const D = (bs: Booking[]): Data => ({ venues: [{ id: 'v1', name: 'Sala A', color: '#7B6CF6', icon: 'hall', cap: 100, price: 0, feats: [], photo: '', note: '' } as never], bookings: bs });
const at = (s: string) => new Date(s).getTime();
const ON = { ...NOTIFY_DEFAULT, on: true };

describe('push-напоминания', () => {
  it('выключено — ничего', () => {
    expect(dueReminders(D([B({})]), NOTIFY_DEFAULT, at('2026-06-10T13:00'), Date.now())).toEqual([]);
  });
  it('накануне в 18:00, за 2 часа, задаток за 3 дня', () => {
    const d = D([B({})]);
    const lb = at('2026-06-09T00:00');
    expect(dueReminders(d, ON, at('2026-06-07T09:59'), lb)).toEqual([]);
    expect(dueReminders(d, ON, at('2026-06-07T10:00'), lb).map((x) => x.kind)).toEqual(['deposit']);
    expect(dueReminders(d, ON, at('2026-06-09T18:00'), lb).map((x) => x.kind)).toEqual(['deposit', 'day']);
    expect(dueReminders(d, ON, at('2026-06-09T23:59'), lb).map((x) => x.kind)).toEqual(['deposit', 'day']);
    expect(dueReminders(d, ON, at('2026-06-10T12:00'), lb).map((x) => x.kind)).toEqual(['deposit', 'soon']); // в день брони «завтра» уже не пишем
    expect(dueReminders(d, ON, at('2026-06-10T14:00'), lb)).toEqual([]); // уже началась
  });
  it('отменённые и оплаченные задатки не напоминают', () => {
    const lb = at('2026-06-09T00:00');
    expect(dueReminders(D([B({ status: 'cancelled' })]), ON, at('2026-06-10T12:00'), lb)).toEqual([]);
    expect(dueReminders(D([B({ paid: 1000 })]), ON, at('2026-06-10T12:00'), lb).map((x) => x.kind)).toEqual(['soon']);
  });
  it('отдельные пункты отключаются', () => {
    const s = { ...ON, dayBefore: false, hoursBefore: 0, deposit: false };
    expect(dueReminders(D([B({})]), s, at('2026-06-10T12:00'), at('2026-06-09T00:00'))).toEqual([]);
  });
  it('бэкап раз в неделю, новый tag каждую неделю', () => {
    const lb = at('2026-06-01T12:00');
    const d = D([]); d.bookings = []; // есть зал — есть что сохранять
    const s = { ...ON, dayBefore: false, hoursBefore: 0, deposit: false };
    expect(dueReminders(d, s, at('2026-06-08T11:00'), lb)).toEqual([]);
    const w1 = dueReminders(d, s, at('2026-06-08T13:00'), lb);
    const w2 = dueReminders(d, s, at('2026-06-15T13:00'), lb);
    expect(w1[0].kind).toBe('backup');
    expect(w1[0].tag).not.toBe(w2[0].tag);
    expect(dueReminders({ venues: [], bookings: [] }, s, at('2026-06-15T13:00'), lb)).toEqual([]);
  });
  it('таймер на ближайшее напоминание', () => {
    expect(nextAt(D([B({ deposit: 0 })]), ON, at('2026-06-09T12:00'), at('2026-06-09T00:00'))).toBe(at('2026-06-09T18:00'));
  });
  it('текст на всех языках, в т.ч. из notePack фонового воркера', async () => {
    const d = D([B({})]);
    const [x] = dueReminders(d, ON, at('2026-06-10T12:00'), at('2026-06-09T00:00')).filter((y) => y.kind === 'soon');
    const en = makeI18n('en');
    const enTitle = noteText(x, d, en.t, en.fmtMid, en.money, en.fmtDay, 0).title;
    for (const [l] of LANGS) {
      await loadLang(l);
      expect(langLoaded(l)).toBe(true);
      const pack = notePack(l, 'PLN');
      for (const i of [makeI18n(l, 'PLN'), makeI18n(l, pack.currency, pack.dict)]) {
        const n = noteText(x, d, i.t, i.fmtMid, i.money, i.fmtDay, 0);
        expect(n.title).toContain('Sala A');
        expect(n.title).toContain('14:00');
        expect(n.body).toContain('Anna');
        expect(n.title + n.body).not.toMatch(/\{\w+\}/);
        if (l !== 'en') expect(n.title).not.toBe(enTitle);
      }
    }
  });
  it('сумма в выбранной валюте', () => {
    expect(makeI18n('en', 'USD').money(1500)).toMatch(/\$/);
    expect(makeI18n('en', 'PLN').money(1500)).toMatch(/zł/);
    expect(makeI18n('en', 'UAH').money(1500)).toMatch(/₴/);
  });
});

describe('обновление базы v1 → v2 не трогает данные', () => {
  it('брони и залы сохраняются', async () => {
    const name = 'migr-test';
    const old = new Dexie(name);
    old.version(1).stores({ venues: 'id', bookings: 'id, venue, date' });
    await old.table('venues').put({ id: 'v1', name: 'Sala A' });
    await old.table('bookings').bulkPut([B({ id: 'x1' }), B({ id: 'x2', date: '2027-01-01' })]);
    old.close();

    const db = new EventArsDB(name);
    expect(await db.venues.count()).toBe(1);
    expect((await db.bookings.toArray()).map((b) => b.id).sort()).toEqual(['x1', 'x2']);
    await db.meta.put({ key: 'notify', value: ON });
    expect((await db.meta.get('notify'))?.value).toEqual(ON);
    db.close();
  });
});
