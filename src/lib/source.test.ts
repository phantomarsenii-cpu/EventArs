import { beforeEach, describe, expect, it } from 'vitest';
// тесты идут в node: простая замена localStorage
const mem = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage ??= { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, String(v)), removeItem: (k: string) => void mem.delete(k), clear: () => mem.clear() };

import { cleanSrc, forgetSource, readSource, rememberSource } from './source';

describe('метка источника (utm_source)', () => {
  beforeEach(() => localStorage.clear());
  it('запоминает метку из адреса', () => {
    rememberSource('?utm_source=TikTok&utm_medium=social&utm_campaign=bio', 1000);
    expect(readSource(2000)).toEqual({ src: 'tiktok', campaign: 'bio' });
  });
  it('первая метка не перезаписывается, пока свежая', () => {
    rememberSource('?utm_source=instagram', 1000);
    rememberSource('?utm_source=youtube', 2000);
    expect(readSource(3000)?.src).toBe('instagram');
  });
  it('через 30 дней забывается и можно записать новую', () => {
    rememberSource('?utm_source=instagram', 0);
    const later = 31 * 864e5;
    expect(readSource(later)).toBeNull();
    rememberSource('?utm_source=facebook', later);
    expect(readSource(later + 1)?.src).toBe('facebook');
  });
  it('без метки ничего не пишет; после входа забывается', () => {
    rememberSource('', 1000);
    expect(readSource(1000)).toBeNull();
    rememberSource('?utm_source=youtube', 1000);
    forgetSource();
    expect(readSource(1000)).toBeNull();
  });
  it('очищает лишние символы', () => {
    expect(cleanSrc('<b>Face book</b>')).toBe('bfacebookb');
    expect(cleanSrc(42)).toBe('');
  });
});
