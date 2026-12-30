'use client';
import { type Ref, useState, useSyncExternalStore } from 'react';
import { type Stats, bins, fmt, plural } from '@/lib/engine';

// Colours are written into the marks themselves, not taken from the page's styles,
// so an exported picture looks exactly like the one on screen.
export const INK = '#141414', SOFT = '#5a5a5a', GRID = '#e6e6e6', ORANGE = '#ff6b1a', PALE = '#d4d4d4';
export const CHART_FONT = "'Figtree Variable', Figtree, 'Segoe UI', Helvetica, Arial, sans-serif";

const PHONE = '(max-width: 760px)';
/** On a phone the charts are drawn for a narrow space, so that their words stay readable. */
export const useNarrow = () => useSyncExternalStore(f => { const m = matchMedia(PHONE); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, () => matchMedia(PHONE).matches, () => false);

/** How many students scored in each range, with the normal curve of the same mean and spread over it. */
export function Histogram({ values, max, stats: s, label, svgRef, narrow }: { values: number[]; max: number; stats: Stats; label: string; svgRef?: Ref<SVGSVGElement>; narrow?: boolean }) {
  const [tip, setTip] = useState<number | null>(null), W = narrow ? 350 : 760, H = narrow ? 290 : 330, L = narrow ? 28 : 40, R = narrow ? 6 : 16, T = 34, B = 48;
  const b = bins(values, max, narrow ? 9 : 16, true), end = b.from + b.step * b.counts.length, x = (v: number) => L + (v - b.from) / (end - b.from) * (W - L - R);
  const curve = s.sd > 0 && s.n > 2 ? (v: number) => s.n * b.step / (s.sd * Math.sqrt(2 * Math.PI)) * Math.exp(-((v - s.mean) ** 2) / (2 * s.sd ** 2)) : null;
  const peak = Math.max(...b.counts, curve ? curve(s.mean) : 0), tick = [1, 2, 5, 10, 20, 25, 50, 100, 200].find(t => peak / t <= 5) ?? 500, top = Math.max(tick, Math.ceil(peak / tick) * tick);
  const y = (n: number) => H - B - n / top * (H - B - T), band = (W - L - R) / b.counts.length;
  const range = (i: number) => `${fmt(b.from + i * b.step)} to ${i === b.counts.length - 1 ? fmt(Math.max(max, end)) : `under ${fmt(b.from + (i + 1) * b.step)}`}`;
  const bar = (i: number, n: number) => { const x0 = L + i * band + (narrow ? 1.5 : 3), w = band - (narrow ? 3 : 6), y0 = y(n), r = Math.min(11, w / 2, H - B - y0); return `M${x0} ${H - B}V${y0 + r}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}V${H - B}Z`; };
  const flip = x(s.mean) > W - 130;
  return <div className="plot" onMouseLeave={() => setTip(null)}>
    <svg ref={svgRef} className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}. ${plural(s.n, 'student')}, mean ${fmt(s.mean)}, median ${fmt(s.median)}, standard deviation ${fmt(s.sd)}.`} fontFamily={CHART_FONT} fontSize="13">
      {Array.from({ length: Math.round(top / tick) + 1 }, (_, i) => i * tick).map(t => <g key={t}><line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke={t ? GRID : SOFT} /><text x={L - 10} y={y(t) + 4.5} textAnchor="end" fill={SOFT}>{t}</text></g>)}
      {b.counts.map((n, i) => <g key={i} className="b" tabIndex={0} aria-label={`${range(i)} marks: ${plural(n, 'student')}`} onMouseEnter={() => setTip(i)} onFocus={() => setTip(i)} onBlur={() => setTip(null)}>
        <rect className="hit" x={L + i * band} y={T} width={band} height={H - B - T} fill="transparent" />{n > 0 && <path className="bar grow" style={{ '--i': i } as React.CSSProperties} d={bar(i, n)} fill={INK} />}</g>)}
      {[...b.counts, 0].map((_, i) => (b.counts.length > 14 && i % 2 ? null : <text key={i} x={L + i * band} y={H - B + 19} textAnchor={i === b.counts.length ? 'end' : i ? 'middle' : 'start'} fill={SOFT}>{fmt(b.from + i * b.step)}</text>))}
      <text x={(L + W - R) / 2} y={H - 8} textAnchor="middle" fill={SOFT}>Marks</text>
      <line x1={x(s.mean)} x2={x(s.mean)} y1={T - 8} y2={H - B} stroke={SOFT} strokeWidth="1.5" strokeDasharray="6 4" className="late" />
      <text className="late" x={x(s.mean) + (flip ? -8 : 8)} y={T - 12} textAnchor={flip ? 'end' : 'start'} fill={INK} fontWeight="600">Mean {fmt(s.mean)}</text>
      {curve && ['#fff', ORANGE].map((c, k) => <path key={c} className="draw" pathLength={1} d={Array.from({ length: 121 }, (_, i) => b.from + i / 120 * (end - b.from)).map((v, i) => `${i ? 'L' : 'M'}${x(v).toFixed(1)} ${y(curve(v)).toFixed(1)}`).join('')} fill="none" stroke={c} strokeWidth={k ? 2.8 : 5.8} strokeLinejoin="round" pointerEvents="none" />)}
    </svg>
    {tip != null && <div className="tip" style={{ left: `${(L + (tip + .5) * band) / W * 100}%`, top: `${y(b.counts[tip]) / H * 100}%` }}><b>{plural(b.counts[tip], 'student')}</b> scored {range(tip)}</div>}
  </div>;
}

export interface Group { name: string; stats: Stats; q1: number; q3: number }

/** One line per section on the same scale: lowest to highest, the middle half, and the mean. */
export function Compare({ groups, max, svgRef, narrow }: { groups: Group[]; max: number; svgRef?: Ref<SVGSVGElement>; narrow?: boolean }) {
  const W = narrow ? 350 : 760, L = narrow ? 30 : 100, R = narrow ? 14 : 96, row = narrow ? 50 : 58, T = 10, H = T + groups.length * row + 44, x = (v: number) => L + v / max * (W - L - R);
  const step = [1, 2, 2.5, 5, 10, 20, 25].find(s => max / s <= (narrow ? 5 : 8)) ?? 50, ticks = Array.from({ length: Math.floor(max / step + 1e-9) + 1 }, (_, i) => i * step);
  return <svg ref={svgRef} className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={groups.map(g => `Section ${g.name}: mean ${fmt(g.stats.mean)}, from ${fmt(g.stats.min)} to ${fmt(g.stats.max)}`).join('. ')} fontFamily={CHART_FONT} fontSize="13">
    {ticks.map(t => <g key={t}><line x1={x(t)} x2={x(t)} y1={T} y2={H - 40} stroke={GRID} /><text x={x(t)} y={H - 22} textAnchor="middle" fill={SOFT}>{fmt(t)}</text></g>)}
    <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle" fill={SOFT}>Marks</text>
    {groups.map((g, i) => { const y = T + i * row + row / 2, wide = Math.max(8, x(g.q3) - x(g.q1)); return <g key={g.name}><title>{`Section ${g.name}: lowest ${fmt(g.stats.min)}, middle half ${fmt(g.q1)} to ${fmt(g.q3)}, mean ${fmt(g.stats.mean)}, highest ${fmt(g.stats.max)}`}</title>
      <text x={0} y={y + 5} fill={INK} fontWeight="600" fontSize="15">{narrow ? '' : 'Section '}{g.name}</text>
      <rect x={x(g.stats.min) - 3} y={y - 3} width={x(g.stats.max) - x(g.stats.min) + 6} height={6} rx={3} fill={PALE} /><rect x={x(g.q1)} y={y - 11} width={wide} height={22} rx={Math.min(11, wide / 2)} fill={INK} />
      <circle cx={x(g.stats.mean)} cy={y} r={8} fill={ORANGE} stroke="#fff" strokeWidth={2.5} />{!narrow && <text x={W} y={y + 5} textAnchor="end" fill={INK} fontWeight="600">Mean {fmt(g.stats.mean)}</text>}</g>; })}
  </svg>;
}
