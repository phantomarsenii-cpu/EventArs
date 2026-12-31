import { describe, expect, it } from 'vitest';
import { parseVoice, type VoiceCtx } from './voice';
import { localeOf, type Lang } from '../i18n/core';
import { ru } from '../i18n/ru';
import { en } from '../i18n/en';
import { pl } from '../i18n/pl';
import { de } from '../i18n/de';
import { uk } from '../i18n/uk';
import { es } from '../i18n/es';
import { fr } from '../i18n/fr';
import { it as it_ } from '../i18n/it';
import { nl } from '../i18n/nl';
import { pt } from '../i18n/pt';
import { ro } from '../i18n/ro';
import { cs } from '../i18n/cs';
import { tr } from '../i18n/tr';

const D: Record<Lang, Record<string, string>> = { ru, en, pl, de, uk, es, fr, it: it_, nl, pt, ro, cs, tr } as never;
const ctx = (lang: Lang, venues: VoiceCtx['venues'] = []): VoiceCtx => ({
  lang, locale: localeOf(lang), today: '2026-12-12', venues,
  types: Object.fromEntries(['wedding', 'birthday', 'corporate', 'anniversary', 'christening', 'prom', 'other'].map((k) => [k, D[lang]['ty_' + k]])),
});
const ex = (lang: Lang) => D[lang].vo_ex.replace(/^[^:：]*:\s*/, '').replace(/^[«„“‘"]|[»“”’"]$/g, '');

describe('голосовая бронь', () => {
  it('пример из подсказки разбирается на каждом языке', () => {
    for (const lang of Object.keys(D) as Lang[]) {
      const h = parseVoice(ex(lang), ctx(lang));
      expect([lang, h.date], ex(lang)).toEqual([lang, '2027-06-15']);
      expect([lang, h.start, h.end]).toEqual([lang, '16:00', '23:00']);
      expect([lang, h.guests, h.total, h.deposit]).toEqual([lang, '80', '5000', '2000']);
      expect([lang, h.type]).toEqual([lang, 'wedding']);
      expect([lang, !!h.client && /^\p{Lu}/u.test(h.client)]).toEqual([lang, true]);
    }
  });
  it('завтра, телефон, зал, тысячи', () => {
    const h = parseVoice('Корпоратив завтра в 18, зал Белый, Петров, телефон +48 600 100 200, 40 человек, стоимость 3 тысячи', ctx('ru', [{ id: 'v1', name: 'Красный' }, { id: 'v2', name: 'Белый' }]));
    expect(h).toMatchObject({ date: '2026-12-13', start: '18:00', venue: 'v2', phone: '+48 600 100 200', guests: '40', total: '3000', type: 'corporate', client: 'Петров' });
  });
  it('английский: pm и дата числом', () => {
    const h = parseVoice('Birthday on 20.01 from 7 pm to 11:30 pm for 25 guests, deposit 300', ctx('en'));
    expect(h).toMatchObject({ date: '2027-01-20', start: '19:00', end: '23:30', guests: '25', deposit: '300', type: 'birthday' });
  });
  it('день недели и пустой текст', () => {
    expect(parseVoice('w sobotę urodziny', ctx('pl')).date).toBe('2026-12-19');
    expect(parseVoice('', ctx('ru'))).toEqual({});
  });
});
