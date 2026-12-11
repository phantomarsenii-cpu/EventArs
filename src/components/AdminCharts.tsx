import { useEffect, useRef, useState } from 'react';

/*
 * Графики админки: один ряд на график (столбцы или линия), одним цветом; подсказка при наведении/касании.
 * Подписи — цветом текста, не цветом данных. Сетка — тонкая, приглушённая.
 */
export interface Pt { label: string; v: number }
const C = '#8F6BFF'; // цвет данных (проверен на фоне карточки #171D36)

/** Красивый «круглый» верх оси: 1, 2, 5 × 10^n. Для счётчиков (int) — чтобы и середина была целой. */
function niceMax(m: number, int = false) {
  if (int) { if (m <= 2) return 2; if (m <= 4) return 4; if (m <= 10) return 10; }
  if (m <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(m));
  for (const k of int ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10]) if (k * p >= m) return k * p;
  return 10 * p;
}
const compact = (n: number) => (Math.abs(n) >= 10000 ? Math.round(n / 1000) + 'K' : String(Math.round(n * 100) / 100));

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(320);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export function Chart({ id, kind, pts, fmt = String, h = 170, int = false }: { id?: string; kind: 'bars' | 'line'; pts: Pt[]; fmt?: (n: number) => string; h?: number; int?: boolean }) {
  const [ref, w] = useWidth();
  const [hi, setHi] = useState<number | null>(null);
  const L = 34, R = 10, T = 12, B = 24; // поля под подписи осей
  const pw = Math.max(10, w - L - R), ph = h - T - B;
  const n = pts.length || 1;
  const max = niceMax(Math.max(0, ...pts.map((p) => p.v)), int);
  const min = Math.min(0, ...pts.map((p) => p.v));
  const span = max - min || 1;
  const y = (v: number) => T + ph - ((v - min) / span) * ph;
  const band = pw / n;
  const cx = (i: number) => L + band * i + band / 2;
  const bw = Math.max(2, Math.min(24, band - 2)); // не толще 24px, 2px зазор между соседними
  const ticks = [0, max / 2, max];
  const xl = n <= 1 ? [0] : [0, Math.floor((n - 1) / 2), n - 1];
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${cx(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  const area = pts.length ? `${line}L${cx(n - 1).toFixed(1)},${y(0)}L${cx(0).toFixed(1)},${y(0)}Z` : '';
  // столбец: скругление 4px только сверху (у оси — прямой край)
  const bar = (i: number, v: number) => {
    const x = cx(i) - bw / 2, top = y(Math.max(v, 0)), bot = y(Math.min(v, 0)), hh = bot - top;
    if (hh <= 0) return '';
    const r = Math.min(4, bw / 2, hh);
    return v >= 0
      ? `M${x},${bot}V${top + r}Q${x},${top} ${x + r},${top}H${x + bw - r}Q${x + bw},${top} ${x + bw},${top + r}V${bot}Z`
      : `M${x},${top}V${bot - r}Q${x},${bot} ${x + r},${bot}H${x + bw - r}Q${x + bw},${bot} ${x + bw},${bot - r}V${top}Z`;
  };
  const last = pts.length - 1;
  const tipX = hi == null ? 0 : Math.min(Math.max(cx(hi), 70), w - 70);
  return (
    <div className="chart" ref={ref} id={id} onPointerLeave={() => setHi(null)}>
      <svg width={w} height={h} role="img" aria-label={pts.map((p) => `${p.label}: ${fmt(p.v)}`).join('; ')}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={L} x2={L + pw} y1={y(t)} y2={y(t)} stroke="#2A3262" strokeWidth="1" />
            <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#A5ADD6">{compact(t)}</text>
          </g>
        ))}
        {xl.map((i) => pts[i] && <text key={i} x={cx(i)} y={h - 6} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} fontSize="11" fill="#A5ADD6" dx={i === 0 ? -band / 2 + 2 : i === n - 1 ? band / 2 - 2 : 0}>{pts[i].label}</text>)}
        {kind === 'bars' && pts.map((p, i) => <path key={i} d={bar(i, p.v)} fill={C} opacity={hi == null || hi === i ? 1 : 0.45} />)}
        {kind === 'line' && pts.length > 0 && <>
          <path d={area} fill={C} opacity=".1" />
          <path d={line} fill="none" stroke={C} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          <circle cx={cx(last)} cy={y(pts[last].v)} r="4.5" fill={C} stroke="#171D36" strokeWidth="2" />
          {hi != null && <>
            <line x1={cx(hi)} x2={cx(hi)} y1={T} y2={T + ph} stroke="#A5ADD6" strokeWidth="1" opacity=".5" />
            <circle cx={cx(hi)} cy={y(pts[hi].v)} r="4.5" fill={C} stroke="#171D36" strokeWidth="2" />
          </>}
        </>}
        {/* зоны наведения — на всю высоту и ширину полосы (больше самих столбцов) */}
        {pts.map((_, i) => <rect key={'h' + i} x={L + band * i} y={T} width={band} height={ph} fill="transparent" onPointerEnter={() => setHi(i)} onPointerDown={() => setHi(i)} />)}
      </svg>
      {hi != null && pts[hi] && (
        <div className="chart-tip" style={{ left: tipX }}>
          <b>{fmt(pts[hi].v)}</b><small>{pts[hi].label}</small>
        </div>
      )}
    </div>
  );
}
