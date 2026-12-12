import { describe, expect, it } from 'vitest';
import { salesCsv, salesOf } from './sales';
import type { Booking } from './types';

const bk = (id: string, date: string, x: Partial<Booking> = {}): Booking => ({
  id, venue: 'v1', date, endDate: '', start: '12:00', end: '18:00', client: 'K', phone: '', guests: '', type: 'birthday', title: '',
  total: 100, deposit: '', paid: '', status: 'confirmed', note: '', receipt: '', ...x,
});

describe('учёт продаж', () => {
  const all = [
    bk('b', '2026-12-05', { total: 300.1 }),
    bk('a', '2026-12-01', { total: 20 }),
    bk('c', '2026-12-08', { status: 'cancelled', paid: 50 }), // отменили, задаток остался
    bk('d', '2026-12-09', { status: 'cancelled', paid: '' }), // отменили, денег нет
    bk('e', '2026-12-10', { total: 100, paid: 120 }), // заплатили больше
    bk('f', '2026-12-20', { total: 70 }), // ещё впереди
    bk('g', '2026-11-30', { total: 999 }), // другой месяц
    bk('h', '2026-12-11', { total: '' }), // без суммы
  ];
  const s = salesOf(all, 2026, 11, '2026-12-12');
  it('по дате, только прошедшие, нарастающим итогом', () => {
    expect(s.rows.map((r) => r.b.id)).toEqual(['a', 'b', 'c', 'e']);
    expect(s.rows.map((r) => r.amount)).toEqual([20, 300.1, 50, 120]);
    expect(s.rows.map((r) => r.cum)).toEqual([20, 320.1, 370.1, 490.1]);
    expect(s.total).toBe(490.1);
    expect(s.rows[2].kept).toBe(true);
  });
  it('будущие брони — отдельно', () => expect(s.later).toEqual({ n: 1, sum: 70 }));
  it('CSV: заголовок, строки, итог, экранирование', () => {
    const csv = salesCsv(s, ['Lp', 'Data', 'Wartość', 'Narastająco', 'Opis'], (d) => d, (r) => (r.b.id === 'a' ? '=HYPERLINK("x")' : 'ok'), (v) => v.toFixed(2).replace('.', ','), 'Razem');
    const lines = csv.slice(1).split('\n');
    expect(lines[0]).toBe('Lp;Data;Wartość;Narastająco;Opis');
    expect(lines[1]).toBe(`1;2026-12-01;20,00;20,00;"'=HYPERLINK(""x"")"`);
    expect(lines.at(-1)).toBe('Razem;;490,10;;');
  });
});
