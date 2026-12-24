import { readSource } from './source';

/**
 * Встроенные браузеры соцсетей (Instagram, Facebook, TikTok и т.п.). Google не пускает входить через них
 * (ошибка 403 disallowed_useragent), поэтому на экране входа предлагаем открыть EventArs в обычном браузере.
 */
export const inApp = (ua = typeof navigator === 'undefined' ? '' : navigator.userAgent) =>
  /Instagram|FBAN|FBAV|FB_IAB|FBIOS|musical_ly|Bytedance|TikTok|trill_|Snapchat|Line\/|LinkedInApp|Threads|Pinterest/i.test(ua);

export const isAndroid = (ua = typeof navigator === 'undefined' ? '' : navigator.userAgent) => /Android/i.test(ua);

/** Текущий адрес + метка соцсети: у обычного браузера своё хранилище, метку передаём в ссылке. */
export function carryUrl(href = location.href, src = readSource()): string {
  const u = new URL(href);
  u.hash = '';
  if (src && !u.searchParams.get('utm_source')) {
    u.searchParams.set('utm_source', src.src);
    if (src.campaign) u.searchParams.set('utm_campaign', src.campaign);
  }
  return u.toString();
}

/** Android: ссылка, которая открывает адрес в Chrome (если Chrome нет — в браузере по умолчанию). */
export function chromeIntent(url: string): string {
  const u = new URL(url);
  return `intent://${u.host}${u.pathname}${u.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
}
