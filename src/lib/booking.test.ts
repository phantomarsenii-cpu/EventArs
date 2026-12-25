import { describe, expect, it } from 'vitest';
import { clients, conflicts, covers, endD, multi, nextAfter, occDays, reminders, span } from './booking';
import { cleanData, makeBackup, parseBackup } from './backup';
import { demoData, isDemo } from './demo';
import { range } from './dates';
import type { Booking } from './types';

const B = (o: Partial<Booking>): Booking => ({
  id: 'x', venue: 'v1', date: '2026-12-10', endDate: '2026-12-10', start: '10:00', end: '12:00', client: 'A', phone: '1',
  guests: '', type: 'other', title: '', total: '', deposit: '', paid: '', status: 'confirmed', note: '', receipt: '', ...o,
});

describe('ближайшая бронь после выбранного дня', () => {
  const now = new Date(2026, 11, 25, 13, 9).getTime();
  const day = (n: number, o: Partial<Booking> = {}) => B({ id: 'd' + n, date: `2026-12-${n}`, endDate: `2026-12-${n + 1}`, start: '11:00', end: '11:00', ...o });
  const all = [day(27), day(25), day(26), day(17)];
  it('показывает следующую после выбранного дня, а не идущую сейчас', () => {
    expect(nextAfter(all, '2026-12-26', now)?.id).toBe('d27');
    expect(nextAfter(all, '2026-12-25', now)?.id).toBe('d26');
    expect(nextAfter(all, '2026-12-27', now)).toBeUndefined();
  });
  it('выбран прошедший день — прошедшие брони не показываются', () => {
    expect(nextAfter(all, '2026-12-10', now)?.id).toBe('d25');
  });
  it('отменённые пропускаются', () => {
    expect(nextAfter([day(27, { status: 'cancelled' }), day(28)], '2026-12-26', now)?.id).toBe('d28');
  });
});

describe('даты брони', () => {
  it('старая запись без endDate и с концом после полуночи заканчивается на следующий день', () => {
    expect(endD({ date: '2026-12-10', start: '18:00', end: '02:00' })).toBe('2026-12-11');
    expect(endD({ date: '2026-12-10', start: '10:00', end: '12:00' })).toBe('2026-12-10');
  });
  it('аренда на сутки: 11:00 → 11:00 следующего дня', () => {
    const b = B({ start: '11:00', end: '11:00', endDate: '2026-12-11' });
    const [a, z] = span(b);
    expect((z - a) / 36e5).toBe(24);
    expect(multi(b)).toBe(true);
    expect(covers(b, '2026-12-11')).toBe(true);
    expect(covers(b, '2026-12-12')).toBe(false);
  });
  it('бронь до 00:00 не занимает следующий день', () => {
    expect(covers(B({ start: '18:00', end: '00:00', endDate: '2026-12-11' }), '2026-12-11')).toBe(false);
  });
});

describe('пересечения', () => {
  const all = [B({ id: 'a', start: '11:00', end: '11:00', endDate: '2026-12-11' })];
  it('находит пересечение на следующий день', () => {
    expect(conflicts(B({ id: 'n', date: '2026-12-11', endDate: '2026-12-11', start: '09:00', end: '10:00' }), all)).toHaveLength(1);
  });
  it('стык по времени — не пересечение', () => {
    expect(conflicts(B({ id: 'n', date: '2026-12-11', endDate: '2026-12-11', start: '11:00', end: '13:00' }), all)).toHaveLength(0);
  });
  it('другое помещение и отменённые брони не мешают', () => {
    expect(conflicts(B({ id: 'n', venue: 'v2', start: '12:00', end: '13:00' }), all)).toHaveLength(0);
    expect(conflicts(B({ id: 'n', start: '12:00', end: '13:00' }), [{ ...all[0], status: 'cancelled' }])).toHaveLength(0);
  });
  it('сама с собой не конфликтует', () => {
    expect(conflicts(all[0], all)).toHaveLength(0);
  });
});

describe('статистика и напоминания', () => {
  it('занятые дни месяца считают и продолжение брони', () => {
    expect(occDays([B({ date: '2026-12-31', endDate: '2027-01-01', start: '20:00', end: '04:00' })], 'v1', 2026, 11)).toBe(1);
    expect(occDays([B({ date: '2026-12-31', endDate: '2027-01-01', start: '20:00', end: '04:00' })], 'v1', 2027, 0)).toBe(1);
  });
  it('напоминания: нет задатка, остаток к оплате; скрытые не показываются', () => {
    const now = new Date(2026, 11, 10, 9).getTime();
    const bs = [B({ id: 'f', date: '2026-12-15', endDate: '2026-12-15', deposit: 500, paid: 0 }), B({ id: 'p', date: '2026-12-01', endDate: '2026-12-01', total: 1000, paid: 400 })];
    const r = reminders(bs, now, new Set());
    expect(r.map((x) => x.kind)).toEqual(['nodep', 'unpaid']);
    expect(r[1].amount).toBe(600);
    expect(reminders(bs, now, new Set([r[0].key]))).toHaveLength(1);
  });
  it('клиенты группируются по телефону', () => {
    const c = clients([B({ id: '1', phone: '+48 1 2', total: 100 }), B({ id: '2', phone: '+48 12', total: 50 })], 'ru');
    expect(c).toHaveLength(1);
    expect(c[0].sum).toBe(150);
  });
});

describe('бэкап', () => {
  it('туда и обратно без потерь', () => {
    const d = demoData(new Date(2026, 11, 10));
    const r = parseBackup(makeBackup(d));
    expect(r.ok && r.data).toEqual(d);
  });
  it('читает файл из прототипа и дописывает endDate', () => {
    const r = parseBackup(JSON.stringify({ app: 'EventArs', format: 1, data: { venues: [{ id: 'v1', name: 'Duża Sala', cap: 120, color: '#6738F5', icon: 'glass', feat: [], on: true }], bookings: [{ id: 'b1', venue: 'v1', date: '2026-12-20', start: '18:00', end: '02:00', client: 'K', status: 'confirmed' }] } }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.data.bookings[0].endDate).toBe('2026-12-21');
  });
  it('отклоняет чужие файлы и чистит опасные значения', () => {
    expect(parseBackup('{"app":"Other"}').ok).toBe(false);
    expect(parseBackup('not json').ok).toBe(false);
    const d = cleanData({ venues: [{ id: 'v', name: 'X', color: 'red;}', photo: 'javascript:alert(1)' }], bookings: [{ id: 'b', venue: 'nope', date: '2026-01-01' }] });
    expect(d.venues[0].color).toBe('#6738F5');
    expect(d.venues[0].photo).toBe('');
    expect(d.bookings).toHaveLength(0);
  });
});

describe('примеры и диапазон', () => {
  it('примеры распознаются, свои данные — нет', () => {
    const d = demoData();
    expect(isDemo(d)).toBe(true);
    expect(isDemo({ ...d, venues: [...d.venues, { ...d.venues[0], id: 'v9' }] })).toBe(false);
    expect(isDemo({ venues: [], bookings: [] })).toBe(false);
  });
  it('календарь до 2099 года', () => {
    const r = range(new Date(2026, 5, 1));
    expect(r.minD).toBe('2025-01-01');
    expect(r.maxD).toBe('2099-12-31');
    expect(r.maxI).toBe(2099 * 12 + 11);
  });
});
