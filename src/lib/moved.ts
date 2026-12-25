import { inApp } from './inapp';
import { prefs } from './prefs';

/**
 * Постоянный адрес приложения — на сайте студии. Старый адрес (GitHub Pages) только
 * переносит брони этого устройства и уводит сюда: хранилище браузера у каждого адреса своё.
 */
export const HOME_URL = 'https://apstudiomobile.pl/eventars/';
const OLD_ORIGINS = ['https://phantomarsenii-cpu.github.io'];

export const isOldAddress = () => typeof location !== 'undefined' && OLD_ORIGINS.includes(location.origin);

/**
 * Брони, перенесённые со старого адреса (…/eventars/#transfer=КОД) или из браузера Instagram/TikTok
 * (…/eventars/?move=КОД, components/Guest.tsx). Код запоминаем до загрузки. В самом встроенном браузере
 * код не трогаем: он одноразовый и предназначен для Chrome или Safari.
 */
function takeTransferFromUrl(): string | null {
  if (typeof location === 'undefined') return null;
  const m = /^#transfer=([A-Za-z0-9-]+)$/.exec(location.hash);
  if (m) {
    prefs.set('pendingTransfer', m[1]);
    prefs.set('tourDone', '1'); // приложение уже знакомо
    history.replaceState(null, '', location.pathname + location.search + '#calendar');
  }
  const u = new URL(location.href), mv = u.searchParams.get('move');
  if (mv && !inApp()) {
    if (/^[A-Za-z0-9-]{8,9}$/.test(mv)) prefs.set('pendingTransfer', mv);
    u.searchParams.delete('move');
    history.replaceState(null, '', u.pathname + u.search + u.hash);
  }
  return prefs.get('pendingTransfer');
}
let pending = isOldAddress() ? null : takeTransferFromUrl();
export const transferPending = () => !!pending;
/** Код отдаётся один раз: его забирает либо экран входа, либо само приложение. */
export const claimTransfer = () => { const c = pending; pending = null; return c; };
export const clearTransfer = () => prefs.del('pendingTransfer');
