import { prefs } from './prefs';

/**
 * Постоянный адрес приложения — на сайте студии. Старый адрес (GitHub Pages) только
 * переносит брони этого устройства и уводит сюда: хранилище браузера у каждого адреса своё.
 */
export const HOME_URL = 'https://apstudiomobile.pl/eventars/';
const OLD_ORIGINS = ['https://phantomarsenii-cpu.github.io'];

export const isOldAddress = () => typeof location !== 'undefined' && OLD_ORIGINS.includes(location.origin);

/** Брони, перенесённые со старого адреса: …/eventars/#transfer=КОД. Код запоминаем до загрузки. */
function takeTransferFromUrl(): string | null {
  if (typeof location === 'undefined') return null;
  const m = /^#transfer=([A-Za-z0-9-]+)$/.exec(location.hash);
  if (m) {
    prefs.set('pendingTransfer', m[1]);
    prefs.set('tourDone', '1'); // приложение уже знакомо
    history.replaceState(null, '', location.pathname + location.search + '#calendar');
  }
  return prefs.get('pendingTransfer');
}
export const transferOnStart = isOldAddress() ? null : takeTransferFromUrl();
export const clearTransfer = () => prefs.del('pendingTransfer');
