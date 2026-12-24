import { prefs } from './prefs';

/**
 * Зимнее оформление (снег, шапки снега на логотипе, гирлянда сверху): само включается с 1 декабря
 * до конца февраля. В Настройках его можно выключить — выбор хранится до следующей зимы.
 */
export const winterSeason = (d = new Date()) => { const m = d.getMonth(); return m === 11 || m === 0 || m === 1; };

/** Ключ выбора привязан к зиме (2026 = декабрь 2026 – февраль 2027): следующей зимой оформление снова включится. */
const winterKey = (d = new Date()) => 'winterOff.' + (d.getMonth() === 11 ? d.getFullYear() : d.getFullYear() - 1);

export const winterOn = (d = new Date()) => winterSeason(d) && prefs.get(winterKey(d)) !== '1';

export function setWinter(on: boolean, d = new Date()) {
  if (on) prefs.del(winterKey(d)); else prefs.set(winterKey(d), '1');
  applyWinter();
}

/** Класс winter на <html>: по нему CSS показывает шапки снега и место под гирлянду. */
export function applyWinter() {
  document.documentElement.classList.toggle('winter', winterOn());
  window.dispatchEvent(new Event('eventars-winter'));
}
