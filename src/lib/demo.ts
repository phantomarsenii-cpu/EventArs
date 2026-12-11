import { addD, mins, ymd } from './dates';
import type { Booking, Data, Venue } from './types';

/** Примеры для знакомства с приложением: 3 помещения и 18 броней вокруг сегодняшнего дня. */
export function demoData(now = new Date()): Data {
  const venues: Venue[] = [
    { id: 'demo-v1', name: 'Crystal', cap: 180, color: '#6738F5', icon: 'glass', feat: ['tables', 'lights', 'stage', 'sound', 'kitchen'], desc: '', photo: '', on: true },
    { id: 'demo-v2', name: 'Loft 42', cap: 70, color: '#168BFF', icon: 'sofa', feat: ['sofas', 'projector', 'sound'], desc: '', photo: '', on: true },
    { id: 'demo-v3', name: 'Aurora', cap: 40, color: '#E0479E', icon: 'star', feat: ['tables', 'sofas', 'parking'], desc: '', photo: '', on: true },
  ];
  const C = [['Anna Kowalska', '+48 512 345 678'], ['Ирина Смирнова', '+48 601 222 914'], ['Marek Nowak', '+48 698 110 455'], ['Олег Петров', '+48 533 870 021'], ['Katarzyna Wiśniewska', '+48 507 664 309'], ['Tomasz Zieliński', '+48 790 431 552'], ['Мария Ковальчук', '+48 728 019 664']];
  type Row = [number, number, string, string, number, number, string, number, number, number, Booking['status'], number?];
  const R: Row[] = [[-6, 0, '16:00', '23:00', 2, 120, 'wedding', 14000, 4000, 14000, 'confirmed'], [-3, 1, '19:00', '01:00', 3, 45, 'birthday', 3200, 800, 800, 'confirmed'], [-1, 2, '12:00', '15:00', 1, 18, 'christening', 1200, 300, 1200, 'confirmed'], [0, 0, '18:00', '02:00', 0, 150, 'wedding', 16500, 5000, 5000, 'confirmed'], [0, 2, '12:00', '16:00', 6, 25, 'christening', 1800, 500, 500, 'confirmed'], [1, 1, '10:00', '13:00', 5, 30, 'corporate', 1500, 400, 400, 'confirmed'], [2, 1, '20:00', '03:00', 5, 60, 'corporate', 5400, 1500, 0, 'pending'], [3, 0, '11:00', '11:00', 4, 40, 'anniversary', 3600, 1000, 1000, 'confirmed', 1], [4, 2, '15:00', '20:00', 1, 30, 'birthday', 2100, 600, 600, 'confirmed'], [5, 0, '17:00', '23:30', 4, 90, 'anniversary', 9000, 2500, 2500, 'confirmed'], [7, 1, '18:00', '23:00', 2, 35, 'other', 2600, 0, 0, 'cancelled'], [11, 0, '16:00', '01:00', 4, 170, 'wedding', 17800, 5000, 5000, 'confirmed'], [14, 1, '11:00', '11:00', 6, 40, 'birthday', 2400, 600, 0, 'pending', 1], [18, 2, '13:00', '17:00', 1, 20, 'christening', 1500, 400, 400, 'confirmed'], [22, 0, '18:00', '02:30', 5, 130, 'corporate', 12000, 3000, 3000, 'confirmed'], [26, 1, '20:00', '02:00', 3, 55, 'prom', 4800, 1200, 1200, 'confirmed'], [33, 2, '12:00', '12:00', 0, 28, 'anniversary', 4300, 1200, 0, 'pending', 2], [40, 0, '15:00', '23:30', 2, 160, 'wedding', 16000, 5000, 5000, 'confirmed']];
  const bookings = R.map((r, i): Booking => ({
    id: 'demo-b' + (i + 1), venue: venues[r[1]].id,
    date: ymd(addD(now, r[0])),
    endDate: ymd(addD(now, r[0] + (r[11] ?? (mins(r[3]) <= mins(r[2]) ? 1 : 0)))),
    start: r[2], end: r[3], client: C[r[4]][0], phone: C[r[4]][1], guests: r[5], type: r[6], title: '',
    total: r[7], deposit: r[8], paid: r[9], status: r[10], note: '', receipt: '',
  }));
  return { venues, bookings };
}

/** Данные — нетронутые примеры: можно предложить «начать с чистого листа». */
export const isDemo = (d: Data) =>
  d.venues.length > 0 && d.venues.every((v) => v.id.startsWith('demo-')) && d.bookings.every((b) => b.id.startsWith('demo-'));
