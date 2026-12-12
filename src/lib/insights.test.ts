import { describe, expect, it } from 'vitest';
import { insights } from './insights';
import type { Booking, Venue } from './types';

const V: Venue = { id: 'v1', name: 'Зал', cap: 50, color: '#000000', icon: 'venues', feat: [], desc: '', photo: '', on: true };
const bk = (id: string, date: string, total = 100, x: Partial<Booking> = {}): Booking => ({
  id, venue: 'v1', date, endDate: date, start: '16:00', end: '23:00', client: 'K', phone: '', guests: '', type: 'wedding', title: '',
  total, deposit: '', paid: '', status: 'confirmed', note: '', receipt: '', ...x,
});

describe('подсказки', () => {
  it('субботы месяца заняты — «можно поднять цену»; свободные пятницы — «акция»', () => {
    // январь 2027: субботы 2, 9, 16, 23, 30 — все заняты; сегодня 12.12.2026
    const sats = ['2027-01-02', '2027-01-09', '2027-01-16', '2027-01-23', '2027-01-30'].map((d, i) => bk('s' + i, d));
    const tips = insights(sats, [V], [], '2026-12-12', { y: 2026, m: 11 });
    const hot = tips.find((x) => x.kind === 'hot');
    expect(hot).toMatchObject({ kind: 'hot', y: 2027, m: 0, wd: 6, pct: 100 });
    const cold = tips.find((x) => x.kind === 'cold');
    expect(cold && cold.kind === 'cold' && cold.n).toBeGreaterThan(3);
  });
  it('очередь на дату, лучший месяц, сравнение с прошлым годом', () => {
    const all = [bk('a', '2026-06-13', 5000), bk('b', '2026-03-07', 1000), bk('c', '2026-09-05', 2000), bk('d', '2025-12-06', 1000), bk('e', '2026-12-05', 1500)];
    const waits = [{ id: 'w1', date: '2027-02-13', venue: '', client: 'A', phone: '', guests: '' as const, note: '' }, { id: 'w2', date: '2027-02-13', venue: '', client: 'B', phone: '', guests: '' as const, note: '' }];
    const tips = insights(all, [V], waits, '2026-12-12', { y: 2026, m: 11 });
    expect(tips.find((x) => x.kind === 'wait')).toEqual({ kind: 'wait', date: '2027-02-13', n: 2 });
    expect(tips.find((x) => x.kind === 'best')).toEqual({ kind: 'best', y: 2026, m: 5, sum: 5000 });
    expect(tips.find((x) => x.kind === 'yoy')).toEqual({ kind: 'yoy', y: 2026, m: 11, pct: 50 });
  });
  it('без залов и броней — ничего не советует', () => expect(insights([], [], [], '2026-12-12', { y: 2026, m: 11 })).toEqual([]));
});
