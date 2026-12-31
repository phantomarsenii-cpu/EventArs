import { useEffect } from 'react';
import { isAndroid } from './inapp';

/**
 * Android: прокручивается сама страница (styles/page.css), чтобы работал длинный снимок экрана
 * («Захват с прокруткой»). На iPhone и компьютере всё по-прежнему: листается блок #main.
 */
export function initPageScroll() {
  if (!isAndroid()) return;
  document.documentElement.classList.add('pg');
  // «Назад» закрывает окна через историю браузера — он не должен при этом сам двигать страницу
  try { history.scrollRestoration = 'manual'; } catch { /* старый браузер */ }
}

/**
 * Высота шапки (--th) и верхней полосы (--dh: демо или «Только на этом устройстве», 0 — полосы нет).
 * По --dh окна и обучение не заезжают под полосу на любом устройстве. locked — открыто окно, страница под ним стоит (Android).
 */
export function usePageScroll(locked: boolean) {
  useEffect(() => {
    const root = document.documentElement;
    const top = document.querySelector<HTMLElement>('.top'), bar = document.querySelector<HTMLElement>('.demo-bar');
    const set = () => {
      const dh = bar?.offsetHeight || 0;
      root.style.setProperty('--dh', dh + 'px');
      root.style.setProperty('--th', dh + (top?.offsetHeight || 0) + 'px');
    };
    set();
    const ro = new ResizeObserver(set);
    for (const el of [top, bar]) if (el) ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const c = document.documentElement.classList;
    if (!c.contains('pg')) return;
    c.toggle('lock', locked);
    return () => c.remove('lock');
  }, [locked]);
}
