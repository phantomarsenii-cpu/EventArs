/** Анимации интерфейса (Web Animations API). Уважают «уменьшить движение» в системе. */
export const EZ = 'cubic-bezier(.32,.72,0,1)';
export const motion = () => typeof matchMedia === 'function' && !matchMedia('(prefers-reduced-motion: reduce)').matches;

export function stagger(root: Element | null) {
  if (!motion() || !root) return;
  [...root.querySelectorAll('.ev-card,.li,.venue,.kpi,.bar,.vc,.opt,.empty')].slice(0, 16).forEach((e, i) =>
    e.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: i * 35, easing: EZ, fill: 'backwards' }),
  );
}

export function enter(el: Element | null) {
  if (!motion() || !el) return;
  el.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: EZ });
  stagger(el);
}

/** Плавно убирает карточки брони перед удалением. */
export function vanish(id: string): Promise<void> {
  const els = [...document.querySelectorAll<HTMLElement>('#main [data-b="' + CSS.escape(id) + '"]')];
  if (!motion() || !els.length) return Promise.resolve();
  return Promise.all(
    els.map((e) => {
      e.style.overflow = 'hidden';
      const h = e.offsetHeight;
      const k = e.classList.contains('blk2')
        ? [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.85)' }]
        : [
            { opacity: 1, transform: 'none', height: h + 'px', marginBottom: '8px' },
            { opacity: 0, transform: 'translateX(48px)', height: h + 'px', marginBottom: '8px', offset: 0.55 },
            { opacity: 0, transform: 'translateX(48px)', height: '0px', paddingTop: '0px', paddingBottom: '0px', marginBottom: '0px' },
          ];
      return e.animate(k, { duration: 520, easing: EZ, fill: 'forwards' }).finished.then(() => undefined, () => undefined);
    }),
  ).then(() => undefined);
}

/** Подсвечивает только что сохранённую бронь. */
export function flash(id: string, date: string) {
  if (!motion()) return;
  for (const e of document.querySelectorAll('#main [data-b="' + CSS.escape(id) + '"]'))
    e.animate([{ boxShadow: '0 0 0 0 rgba(143,107,255,.7)' }, { boxShadow: '0 0 0 10px rgba(143,107,255,0)' }], { duration: 900, easing: 'ease-out', iterations: 2 });
  const n = document.querySelector('#mg [data-d="' + date + '"] .n');
  if (n) n.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.25)' }, { transform: 'scale(1)' }], { duration: 600, easing: EZ });
}

export function shake(el: Element | null) {
  if (!el || !motion()) return;
  el.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-8px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(-5px)' }, { transform: 'translateX(0)' }], { duration: 420, easing: 'ease-out' });
}

/** Общий флаг: идёт горизонтальный свайп карточки (чтобы панель не закрывалась жестом вниз). */
export const gesture = { horizontal: false };
