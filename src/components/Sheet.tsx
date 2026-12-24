import { useEffect, useRef, useState } from 'react';
import { useApp } from '../state';
import { useI18n } from '../i18n';
import { EZ, gesture, motion } from '../lib/motion';
import { Icon } from './Icon';

/** Нижняя панель (на компьютере — справа). Закрывается крестиком, фоном, Esc и жестом вниз. */
export function Sheet() {
  const { sheet, closeSheet } = useApp();
  const { t } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  const [items, setItems] = useState(sheet.stack);
  const lastFocus = useRef<Element | null>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    const el = ref.current!;
    if (sheet.open) {
      const fresh = !wasOpen.current;
      if (fresh) lastFocus.current = document.activeElement;
      wasOpen.current = true;
      setItems(sheet.stack);
      el.style.transform = '';
      el.scrollTop = 0;
      if (!fresh && motion())
        requestAnimationFrame(() => { for (const c of el.querySelectorAll('.sheet-l:not([hidden])')) c.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: EZ }); });
      const id = setTimeout(() => { const h = el.querySelector('.sheet-l:not([hidden]) h2') as HTMLElement | null; if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }, 60);
      return () => clearTimeout(id);
    }
    if (wasOpen.current) {
      wasOpen.current = false;
      const f = lastFocus.current as HTMLElement | null;
      if (f?.focus && document.contains(f)) f.focus({ preventScroll: true });
      const id = setTimeout(() => setItems([]), 520);
      return () => clearTimeout(id);
    }
  }, [sheet]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && sheet.open && !document.querySelector('.lsel.open') && !document.querySelector('.tour.on')) closeSheet(); };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [sheet.open, closeSheet]);

  // жест вниз, чтобы закрыть (только телефон)
  useEffect(() => {
    const el = ref.current!;
    let sy: number | null = null, sdy = 0;
    const desk = () => matchMedia('(min-width:900px)').matches;
    const ts = (e: TouchEvent) => { if (desk() || el.scrollTop > 0 || (e.target as Element).closest('input,select,textarea')) return; sy = e.touches[0].clientY; sdy = 0; };
    const tm = (e: TouchEvent) => {
      if (sy === null) return;
      if (gesture.horizontal) { if (sdy > 4) { el.style.transition = ''; el.style.transform = ''; } sdy = 0; return; }
      sdy = Math.max(0, e.touches[0].clientY - sy);
      if (sdy > 4) { el.style.transition = 'none'; el.style.transform = `translateY(${sdy}px)`; }
    };
    const te = () => { if (sy === null) return; sy = null; el.style.transition = ''; el.style.transform = ''; if (sdy > 110) closeSheet(); };
    el.addEventListener('touchstart', ts, { passive: true });
    el.addEventListener('touchmove', tm, { passive: true });
    el.addEventListener('touchend', te);
    return () => { el.removeEventListener('touchstart', ts); el.removeEventListener('touchmove', tm); el.removeEventListener('touchend', te); };
  }, [closeSheet]);

  return (
    <>
      <div className={'scrim' + (sheet.open ? ' on' : '')} onClick={closeSheet} />
      <div className={'sheet' + (sheet.open ? ' on' : '')} id="sheet" role="dialog" aria-modal="true" ref={ref} aria-hidden={!sheet.open}>
        {items.length > 0 && (
          <>
            <div className="grab" />
            <button className="ib x-close" onClick={closeSheet} aria-label={t('cancel')}><Icon n="x" /></button>
            {/* нижние панели стопки остаются в памяти (с введёнными данными), видна только верхняя */}
            {items.map((it, i) => <div className="sheet-l" key={it.id} hidden={i !== items.length - 1}>{it.node}</div>)}
          </>
        )}
      </div>
    </>
  );
}
