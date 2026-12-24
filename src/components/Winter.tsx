import { useEffect, useRef, useState } from 'react';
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
 * Снег на фоне: холст под содержимым приложения (карточки его закрывают, снег виден между ними).
 * Лёгкий: до 110 снежинок, кадры только пока вкладка видна; при «уменьшить движение» снежинки стоят.
 */
export function Snow() {
  const on = useWinter();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!on || !c) return;
    const g = c.getContext('2d');
    if (!g) return;
    const live = motion();
    let w = 0, h = 0, raf = 0, last = 0;
    type F = { x: number; y: number; r: number; v: number; s: number; p: number; a: number };
    let fl: F[] = [];
    const make = (top: boolean): F => {
      const r = 1 + Math.random() * Math.random() * 3.4;
      return { x: Math.random() * w, y: top ? -8 : Math.random() * h, r, v: 14 + r * 14, s: 6 + Math.random() * 14, p: Math.random() * 6.3, a: 0.5 + Math.random() * 0.45 };
    };
    const size = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = innerWidth; h = innerHeight;
      c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(Math.min(110, Math.max(45, (w * h) / 8000)));
      fl = Array.from({ length: n }, () => make(false));
    };
    const draw = () => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = '#fff';
      for (const f of fl) { g.globalAlpha = f.a; g.beginPath(); g.arc(f.x + Math.sin(f.p) * f.s, f.y, f.r, 0, 6.2832); g.fill(); }
      g.globalAlpha = 1;
    };
    const tick = (t: number) => {
      const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016); last = t;
      for (let i = 0; i < fl.length; i++) {
        const f = fl[i];
        f.y += f.v * dt; f.p += dt * (0.6 + f.r * 0.15);
        if (f.y > h + 8) fl[i] = make(true);
      }
      draw();
      raf = requestAnimationFrame(tick);
    };
    const vis = () => { cancelAnimationFrame(raf); last = 0; if (!document.hidden && live) raf = requestAnimationFrame(tick); };
    size(); draw(); vis();
    addEventListener('resize', size);
    document.addEventListener('visibilitychange', vis);
    return () => { cancelAnimationFrame(raf); removeEventListener('resize', size); document.removeEventListener('visibilitychange', vis); };
  }, [on]);
  return on ? <canvas ref={ref} className="snow" aria-hidden="true" /> : null;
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
