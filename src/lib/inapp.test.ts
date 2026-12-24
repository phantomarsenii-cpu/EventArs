import { describe, expect, it, beforeEach } from 'vitest';
import { carryUrl, chromeIntent, inApp, isAndroid } from './inapp';
import { step, FUNNEL_URL } from './funnel';

const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k),
  };
});

const IG = 'Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0 Mobile Safari/537.36 Instagram 359.0.0.37.97 Android';
const TT = 'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36 trill_370305 BytedanceWebview/d8a21c6';
const FB = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/494.0]';
const CHROME = 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1';

describe('встроенные браузеры соцсетей', () => {
  it('узнаёт Instagram, TikTok, Facebook', () => {
    expect(inApp(IG)).toBe(true); expect(inApp(TT)).toBe(true); expect(inApp(FB)).toBe(true);
  });
  it('обычные Chrome и Safari — не встроенные', () => {
    expect(inApp(CHROME)).toBe(false); expect(inApp(SAFARI)).toBe(false);
  });
  it('Android / iPhone', () => { expect(isAndroid(IG)).toBe(true); expect(isAndroid(FB)).toBe(false); });
  it('ссылка в Chrome несёт метку соцсети и адрес без хэша', () => {
    const u = carryUrl('https://apstudiomobile.pl/eventars/#account', { src: 'instagram', campaign: 'bio' });
    expect(u).toBe('https://apstudiomobile.pl/eventars/?utm_source=instagram&utm_campaign=bio');
    const i = chromeIntent(u);
    expect(i.startsWith('intent://apstudiomobile.pl/eventars/?utm_source=instagram&utm_campaign=bio#Intent;scheme=https;package=com.android.chrome;')).toBe(true);
    expect(i).toContain('S.browser_fallback_url=' + encodeURIComponent(u));
  });
  it('метку из адреса не дублирует', () => {
    expect(carryUrl('https://x.pl/eventars/?utm_source=tiktok', { src: 'instagram', campaign: '' })).toBe('https://x.pl/eventars/?utm_source=tiktok');
  });
});

describe('воронка', () => {
  it('каждый шаг — один раз на устройство, только название шага', () => {
    const sent: string[] = [];
    expect(step('open', (u) => void sent.push(u))).toBe(true);
    expect(step('open', (u) => void sent.push(u))).toBe(false);
    expect(step('gbtn', (u) => void sent.push(u))).toBe(true);
    expect(sent).toEqual([FUNNEL_URL + 'open', FUNNEL_URL + 'gbtn']);
  });
});
