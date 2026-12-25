import { describe, expect, it } from 'vitest';
import { GUEST_LIMIT, guestAsk, isReturning } from './guest';

describe('начало без аккаунта', () => {
  it('сначала зал, потом до трёх броней, дальше — вход', () => {
    expect(guestAsk(0, 0)).toBe('venue');
    expect(guestAsk(1, 0)).toBe(null);
    expect(guestAsk(1, GUEST_LIMIT - 1)).toBe(null);
    expect(guestAsk(1, GUEST_LIMIT)).toBe('full');
  });
  it('на устройстве с данными или аккаунтом первым показываем вход', () => {
    expect(isReturning({ records: 0, company: false, companies: 0 })).toBe(false);
    expect(isReturning({ records: 2, company: false, companies: 0 })).toBe(true);
    expect(isReturning({ records: 0, company: true, companies: 0 })).toBe(true);
    expect(isReturning({ records: 0, company: false, companies: 1 })).toBe(true);
  });
});
