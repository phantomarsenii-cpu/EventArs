import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { paymentsCsv, type Payment } from './billing';

const pay = (o: Partial<Payment>): Payment => ({ id: 'p1', company_id: 'c1', company_name: 'Зал', owner: 'a@b.c', provider: 'polar', ext_id: null, amount: 4999, tax: 0, currency: 'PLN', plan: 'month', created: Date.UTC(2026, 0, 5), note: null, ...o });

describe('журнал продаж (CSV)', () => {
  it('название компании не превращается в формулу Excel', () => {
    const csv = paymentsCsv([pay({ company_name: '=HYPERLINK("http://x","y")' }), pay({ company_name: '+1+1' }), pay({ company_name: '@SUM(A1)' })]);
    const rows = csv.split('\n').slice(1);
    expect(rows[0]).toContain(`"'=HYPERLINK(""http://x"",""y"")"`);
    expect(rows[1]).toContain(";'+1+1;");
    expect(rows[2]).toContain(";'@SUM(A1);");
  });
  it('суммы и обычные значения не трогаются', () => {
    const row = paymentsCsv([pay({ amount: -4999 })]).split('\n')[1];
    expect(row.startsWith('2026-01-05;-49.99;0.00;PLN;month;polar;;Зал;a@b.c;')).toBe(true);
  });
});
