export const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const pd = (s: string) => {
  const [a, b, c] = s.split('-').map(Number);
  return new Date(a, b - 1, c);
};
export const addD = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** Понедельник недели, в которую попадает d. */
export const monday = (d: Date) => addD(d, -((d.getDay() + 6) % 7));
export const mins = (s: string) => {
  const [h, m] = String(s).split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
};
/** Метка времени для даты YYYY-MM-DD и времени HH:MM (местное время). */
export const pdT = (ds: string, tm: string) => {
  const d = pd(ds);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, mins(tm)).getTime();
};
export const isYmd = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s);
export const isHm = (s: unknown): s is string => typeof s === 'string' && /^\d{1,2}:\d\d$/.test(s);
export const ddmm = (d: Date) => pad(d.getDate()) + '.' + pad(d.getMonth() + 1);

/** Календарь открыт с января прошлого года по декабрь 2099. Индекс месяца = год*12 + месяц. */
export const LAST_YEAR = 2099;
export function range(now = new Date()) {
  const y0 = now.getFullYear();
  return {
    y0,
    y1: Math.max(LAST_YEAR, y0 + 10),
    minI: (y0 - 1) * 12,
    maxI: Math.max(LAST_YEAR, y0 + 10) * 12 + 11,
    minD: `${y0 - 1}-01-01`,
    maxD: `${Math.max(LAST_YEAR, y0 + 10)}-12-31`,
  };
}
