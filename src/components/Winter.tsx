import { useEffect, useState } from 'react';
import { winterOn } from '../lib/winter';
import { motion } from '../lib/motion';

/** Включено ли зимнее оформление (обновляется, когда его переключают в Настройках). */
export function useWinter() {
  const [on, setOn] = useState(winterOn);
  useEffect(() => {
    const f = () => setOn(winterOn());
    window.addEventListener('eventars-winter', f);
    return () => window.removeEventListener('eventars-winter', f);
  }, []);
  return on;
}

/**
 * Снег: снежинки — элементы с CSS-анимацией transform (падение) и вложенной (покачивание). Такие анимации
 * считает видеочип, поэтому снег идёт плавно, даже когда приложение занято (открывается окно, листается календарь).
 * Слой поверх страницы, под окнами и затемнением; нажатия проходят насквозь. При «уменьшить движение» снежинки стоят.
 */
type Flake = { x: number; size: number; fall: number; delay: number; sway: number; swayT: number; swayD: number; a: number; blur: boolean };
function makeFlakes(n: number): Flake[] {
  return Array.from({ length: n }, () => {
    const depth = Math.random(); // 0 — далеко (мелкая, медленная, бледная), 1 — близко
    const size = 2.5 + depth * depth * 6.5;
    return {
      x: Math.random() * 100, size, fall: 16 - depth * 8 + Math.random() * 3, delay: -Math.random() * 20,
      sway: 8 + depth * 22, swayT: 3 + Math.random() * 3, swayD: -Math.random() * 6, a: 0.35 + depth * 0.5, blur: depth > 0.85,
    };
  });
}

/**
 * Android: пока страница листается, снег затихает и гирлянда замирает, потом плавно возвращаются. Длинный снимок
 * экрана (Samsung) сам листает страницу и склеивает кадры по совпадающим местам — падающий снег срывал склейку.
 * Прокрутка от нажатия (выбор дня, переход в раздел) не считается: снег из-за неё не мигает.
 */
const CALM = 2500, TAP = 900;
function useCalmOnScroll(on: boolean) {
  useEffect(() => {
    const c = document.documentElement.classList;
    if (!on || !c.contains('pg')) return;
    let tm = 0, tap = -TAP;
    const later = () => { clearTimeout(tm); if (document.hasFocus()) tm = window.setTimeout(() => c.remove('calm'), CALM); };
    const click = () => { tap = performance.now(); };
    const scroll = () => {
      if (!c.contains('calm') && performance.now() - tap < TAP) return;
      c.add('calm');
      later();
    };
    // поверх приложения открылась системная панель (в том числе панель снимка экрана) — снег тоже ждёт
    const blur = () => { clearTimeout(tm); c.add('calm'); };
    addEventListener('click', click, true);
    addEventListener('scroll', scroll, { passive: true });
    addEventListener('blur', blur);
    addEventListener('focus', later);
    return () => { clearTimeout(tm); c.remove('calm'); removeEventListener('click', click, true); removeEventListener('scroll', scroll); removeEventListener('blur', blur); removeEventListener('focus', later); };
  }, [on]);
}

export function Snow() {
  const on = useWinter();
  const [flakes] = useState(() => makeFlakes(typeof innerWidth === 'number' && innerWidth >= 900 ? 70 : 45));
  useCalmOnScroll(on);
  if (!on) return null;
  return (
    <div className={'snow' + (motion() ? '' : ' still')} aria-hidden="true">
      {flakes.map((f, i) => (
        <i key={i} style={{ left: f.x + '%', animationDuration: f.fall + 's', animationDelay: f.delay + 's' }}>
          <b style={{
            width: f.size, height: f.size, opacity: f.a, '--sw': f.sway + 'px', animationDuration: f.swayT + 's',
            animationDelay: f.swayD + 's', filter: f.blur ? 'blur(1px)' : undefined,
          } as React.CSSProperties} />
        </i>
      ))}
    </div>
  );
}

const BULBS = ['#FF4D6D', '#FFD23F', '#3DDC97', '#4DA3FF', '#C77DFF'];

/** Гирлянда: провод провисает дугами, лампочки по очереди мерцают. Только украшение — нажатия проходят насквозь. */
export function Garland() {
  const on = useWinter();
  if (!on) return null;
  const n = 14, step = 1000 / n;
  const wire = Array.from({ length: n }, (_, i) => `Q${i * step + step / 2} 22 ${(i + 1) * step} 4`).join(' ');
  return (
    <div className="garland" aria-hidden="true">
      <svg viewBox="0 0 1000 40" preserveAspectRatio="none"><path d={'M0 4 ' + wire} /></svg>
      {Array.from({ length: n }, (_, i) => (
        <i key={i} style={{ left: ((i + 0.5) / n) * 100 + '%', '--b': BULBS[i % BULBS.length], animationDelay: (i % 3) * 0.6 + 's' } as React.CSSProperties} />
      ))}
    </div>
  );
}

/** Логотип EventArs; зимой на нём лежит снег. */
export function LogoImg({ size }: { size?: number }) {
  return <span className="lgw"><img src="logo.png" alt="" width={size} height={size} style={size ? { borderRadius: 12 } : undefined} /><i className="cap" aria-hidden="true" /></span>;
}
