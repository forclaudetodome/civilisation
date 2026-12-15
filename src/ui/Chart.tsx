import { useEffect, useMemo, useRef, useState } from 'react';
import { fmtYear } from './components';

/** Validated categorical palette (fixed order, never cycled): light / dark. */
export const SERIES_LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
export const SERIES_DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];
export const seriesColor = (i: number) => (document.documentElement.classList.contains('dark') ? SERIES_DARK : SERIES_LIGHT)[i % 8];

export interface Series { name: string; x: number[]; y: number[]; color?: string; }

/**
 * Minimal SVG line chart: one y-axis, recessive grid, 2px lines, crosshair + tooltip on hover,
 * direct end labels when there are few series.
 */
export function LineChart({ series, height = 140, width = 300, format = (v) => String(Math.round(v)), yMin, logScale = false, endLabels = true, responsive = false }: {
  series: Series[]; height?: number; width?: number; responsive?: boolean; format?: (v: number) => string; yMin?: number; logScale?: boolean; endLabels?: boolean;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [hx, setHx] = useState<number | null>(null);
  // responsive charts use their real pixel width, so text stays at its intended size
  const [cw, setCw] = useState(width);
  useEffect(() => {
    if (!responsive || !box.current) return;
    const el = box.current;
    const ro = new ResizeObserver(() => setCw(Math.max(200, el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [responsive]);
  const W = responsive ? cw : width, H = height, padL = 40, padR = endLabels && series.length > 1 && series.length <= 4 ? 64 : 10, padT = 8, padB = 18;
  const dims = useMemo(() => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const s of series) for (let i = 0; i < s.x.length; i++) {
      x0 = Math.min(x0, s.x[i]); x1 = Math.max(x1, s.x[i]);
      const v = logScale ? Math.log10(Math.max(1, s.y[i])) : s.y[i];
      y0 = Math.min(y0, v); y1 = Math.max(y1, v);
    }
    if (yMin !== undefined && !logScale) y0 = Math.min(y0, yMin);
    if (!isFinite(x0)) return null;
    if (y1 === y0) y1 = y0 + 1;
    if (x1 === x0) x1 = x0 + 1;
    return { x0, x1, y0, y1 };
  }, [series, yMin, logScale]);
  if (!dims) return <div ref={box} className="text-ink-3 text-[12px] py-4 text-center">Not enough history yet.</div>;
  const sx = (x: number) => padL + ((x - dims.x0) / (dims.x1 - dims.x0)) * (W - padL - padR);
  const tv = (v: number) => (logScale ? Math.log10(Math.max(1, v)) : v);
  const sy = (v: number) => padT + (1 - (tv(v) - dims.y0) / (dims.y1 - dims.y0)) * (H - padT - padB);
  const ticks = [0, 0.5, 1].map((t) => dims.y0 + t * (dims.y1 - dims.y0));
  const onMove = (e: React.MouseEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * W;
    setHx(dims.x0 + Math.max(0, Math.min(1, (x - padL) / (W - padL - padR))) * (dims.x1 - dims.x0));
  };
  const nearest = (s: Series, x: number) => {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < s.x.length; i++) { const d = Math.abs(s.x[i] - x); if (d < bd) { bd = d; bi = i; } }
    return bi;
  };
  const colorOf = (s: Series, i: number) => s.color ?? seriesColor(i);
  return (
    <div ref={box} className="relative">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="w-full" onMouseMove={onMove} onMouseLeave={() => setHx(null)}>
        {ticks.map((t, i) => (
          <g key={i}>
            <line x1={padL} x2={W - padR} y1={sy(logScale ? 10 ** t : t)} y2={sy(logScale ? 10 ** t : t)} stroke="var(--c-line)" />
            <text x={padL - 4} y={sy(logScale ? 10 ** t : t) + 3} textAnchor="end" fontSize={9} fill="var(--c-ink-3)">{format(logScale ? 10 ** t : t)}</text>
          </g>
        ))}
        <text x={padL} y={H - 4} fontSize={9} fill="var(--c-ink-3)">{fmtYear(dims.x0)}</text>
        <text x={W - padR} y={H - 4} fontSize={9} textAnchor="end" fill="var(--c-ink-3)">{fmtYear(dims.x1)}</text>
        {series.map((s, si) => (
          <polyline key={si} fill="none" stroke={colorOf(s, si)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round"
            points={s.x.map((x, i) => `${sx(x).toFixed(1)},${sy(s.y[i]).toFixed(1)}`).join(' ')} />
        ))}
        {endLabels && series.length > 1 && series.length <= 4 && series.map((s, si) => s.x.length > 0 && (
          <text key={'l' + si} x={sx(s.x[s.x.length - 1]) + 4} y={sy(s.y[s.y.length - 1]) + 3} fontSize={9} fill="var(--c-ink-2)">{s.name.slice(0, 11)}</text>
        ))}
        {hx !== null && (
          <g>
            <line x1={sx(hx)} x2={sx(hx)} y1={padT} y2={H - padB} stroke="var(--c-ink-3)" strokeDasharray="2 2" />
            {series.map((s, si) => { const i = nearest(s, hx); return s.x.length ? <circle key={si} cx={sx(s.x[i])} cy={sy(s.y[i])} r={3} fill={colorOf(s, si)} stroke="var(--c-panel-2)" strokeWidth={2} /> : null; })}
          </g>
        )}
      </svg>
      {hx !== null && (
        <div className="absolute top-0 pointer-events-none panel rounded px-2 py-1 text-[11px] shadow" style={{ left: `${Math.min(70, (sx(hx) / W) * 100)}%` }}>
          <div className="text-ink-3 tnum">{fmtYear(series[0]?.x[nearest(series[0], hx)] ?? hx)}</div>
          {series.map((s, si) => { const i = nearest(s, hx); return s.x.length ? (
            <div key={si} className="flex items-center gap-1.5 tnum"><span className="w-2 h-2 rounded-full" style={{ background: colorOf(s, si) }} />{series.length > 1 && <span className="text-ink-2">{s.name}</span>}<span className="font-medium">{format(s.y[i])}</span></div>
          ) : null; })}
        </div>
      )}
    </div>
  );
}
