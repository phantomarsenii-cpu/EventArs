import { describe, expect, it } from 'vitest';
import { winterSeason } from './winter';

describe('зимнее оформление', () => {
  it('с 1 декабря до конца февраля', () => {
    expect(winterSeason(new Date(2026, 10, 30))).toBe(false);
    expect(winterSeason(new Date(2026, 11, 1))).toBe(true);
    expect(winterSeason(new Date(2027, 0, 15))).toBe(true);
    expect(winterSeason(new Date(2028, 1, 29))).toBe(true);
    expect(winterSeason(new Date(2027, 2, 1))).toBe(false);
  });
});
