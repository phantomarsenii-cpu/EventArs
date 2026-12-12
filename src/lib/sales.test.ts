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
  it('квартал: октябрь–декабрь, итог с начала квартала', () => {
    const qs = salesOf([...all, bk('o', '2026-10-15', { total: 1000 }), bk('s', '2026-09-30', { total: 5 })], 2026, 9, '2026-12-12', 'event', 3);
    expect(qs.rows.map((r) => r.b.id)).toEqual(['o', 'g', 'a', 'b', 'c', 'e']);
    expect(qs.rows.at(-1)!.cum).toBe(2489.1);
    expect(qs.later).toEqual({ n: 1, sum: 70 });
  });
  it('CSV: заголовок, строки, итог, экранирование', () => {
    const csv = salesCsv(s, ['Lp', 'Data', 'Wartość', 'Narastająco', 'Opis'], (d) => d, (r) => (r.b.id === 'a' ? '=HYPERLINK("x")' : 'ok'), (v) => v.toFixed(2).replace('.', ','), 'Razem');
    const lines = csv.slice(1).split('\n');
    expect(lines[0]).toBe('Lp;Data;Wartość;Narastająco;Opis');
    expect(lines[1]).toBe(`1;2026-12-01;20,00;20,00;"'=HYPERLINK(""x"")"`);
    expect(lines.at(-1)).toBe('Razem;;490,10;;');
  });
});

describe('оплаты', () => {
  const all = [
    bk('p1', '2026-12-20', { total: 1000, paid: 700, payments: [{ id: 'a', date: '2026-11-03', amount: 300, method: 'cash' }, { id: 'b', date: '2026-12-02', amount: 400, method: 'card' }] }),
    bk('p2', '2026-12-05', { total: 200, paid: 200 }), // старая: одна сумма без даты
    bk('p3', '2026-12-09', { status: 'cancelled', paid: 50, payments: [{ id: 'c', date: '2026-12-01', amount: 50, method: 'transfer' }] }),
    bk('p4', '2026-12-30', { total: 90, paid: 90, payments: [{ id: 'd', date: '2026-12-25', amount: 90, method: 'cash' }] }), // оплата ещё впереди
  ];
  it('учёт по датам оплат', () => {
    const s = salesOf(all, 2026, 11, '2026-12-12', 'pay');
    expect(s.rows.map((r) => [r.date, r.amount, !!r.pay?.legacy])).toEqual([['2026-12-01', 50, false], ['2026-12-02', 400, false], ['2026-12-05', 200, true]]);
    expect(s.total).toBe(650);
    expect(s.later).toEqual({ n: 1, sum: 90 });
  });
  it('поступило за месяц', async () => {
    const { receivedIn } = await import('./pay');
    expect(receivedIn(all, 2026, 11)).toEqual({ sum: 540, undated: 200 });
    expect(receivedIn(all, 2026, 10)).toEqual({ sum: 300, undated: 0 });
  });
  it('чистка оплат: без даты и нулевые выбрасываются, пустой список не хранится', async () => {
    const { cleanBooking } = await import('./backup');
    const b = cleanBooking({ ...bk('x', '2026-12-01'), payments: [{ id: 'a', date: 'bad', amount: 5 }, { id: 'b', date: '2026-12-01', amount: 0 }, { id: 'c', date: '2026-12-02', amount: '12.345', method: 'zzz' }] })!;
    expect(b.payments).toEqual([{ id: 'c', date: '2026-12-02', amount: 12.35, method: 'other' }]);
    expect('payments' in cleanBooking({ ...bk('y', '2026-12-01'), payments: [] })!).toBe(false);
    expect('payments' in cleanBooking(bk('z', '2026-12-01'))!).toBe(false);
  });
});
