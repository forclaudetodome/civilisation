import type React from 'react';
import type { FlagSpec } from '../sim/identity';

/** Renders a procedural flag as SVG (3:2). */
export function Flag({ flag, size = 36, className = '' }: { flag: FlagSpec; size?: number; className?: string }) {
  const w = 30, h = 20;
  const [a, b, c] = flag.colors;
  let field: React.ReactElement[] = [];
  switch (flag.layout) {
    case 'hbands': {
      const n = flag.bands;
      field = Array.from({ length: n }, (_, i) => <rect key={i} x={0} y={(h / n) * i} width={w} height={h / n + 0.1} fill={flag.colors[i % 3]} />);
      break;
    }
    case 'vbands': {
      const n = flag.bands;
      field = Array.from({ length: n }, (_, i) => <rect key={i} x={(w / n) * i} y={0} width={w / n + 0.1} height={h} fill={flag.colors[i % 3]} />);
      break;
    }
    case 'cross':
      field = [<rect key="f" width={w} height={h} fill={a} />, <rect key="v" x={9} width={4} height={h} fill={b} />, <rect key="h" y={8} width={w} height={4} fill={b} />];
      break;
    case 'saltire':
      field = [<rect key="f" width={w} height={h} fill={a} />, <path key="s" d={`M0 0L${w} ${h}M${w} 0L0 ${h}`} stroke={b} strokeWidth={3.5} />];
      break;
    case 'canton':
      field = [<rect key="f" width={w} height={h} fill={a} />, <rect key="b" y={h / 2} width={w} height={h / 2} fill={b} />, <rect key="c" width={13} height={11} fill={c} />];
      break;
    case 'diagonal':
      field = [<rect key="f" width={w} height={h} fill={a} />, <path key="d" d={`M0 ${h}L${w} 0L${w} ${h}Z`} fill={b} />];
      break;
    case 'border':
      field = [<rect key="f" width={w} height={h} fill={b} />, <rect key="i" x={3} y={3} width={w - 6} height={h - 6} fill={a} />];
      break;
    case 'triangle':
      field = [<rect key="t" width={w} height={h / 2} fill={a} />, <rect key="b" y={h / 2} width={w} height={h / 2} fill={b} />, <path key="tr" d={`M0 0L13 ${h / 2}L0 ${h}Z`} fill={c} />];
      break;
    case 'quarters':
      field = [<rect key="a" width={w / 2} height={h / 2} fill={a} />, <rect key="b" x={w / 2} width={w / 2} height={h / 2} fill={b} />,
        <rect key="c" y={h / 2} width={w / 2} height={h / 2} fill={b} />, <rect key="d" x={w / 2} y={h / 2} width={w / 2} height={h / 2} fill={a} />];
      break;
    default:
      field = [<rect key="f" width={w} height={h} fill={a} />];
  }
  const ex = flag.layout === 'canton' ? 6.5 : flag.layout === 'triangle' ? 4.5 : w / 2, ey = flag.layout === 'canton' ? 5.5 : h / 2;
  const ec = flag.emblemColor;
  let emblem: React.ReactElement | null = null;
  const star = (cx: number, cy: number, r: number) => {
    const pts = Array.from({ length: 10 }, (_, i) => { const ang = -Math.PI / 2 + (i * Math.PI) / 5; const rr = i % 2 ? r * 0.45 : r; return `${cx + Math.cos(ang) * rr},${cy + Math.sin(ang) * rr}`; });
    return <polygon points={pts.join(' ')} fill={ec} />;
  };
  switch (flag.emblem) {
    case 'star': emblem = star(ex, ey, 4); break;
    case 'stars': emblem = <g>{star(ex - 4, ey, 2.2)}{star(ex, ey - 2, 2.2)}{star(ex + 4, ey, 2.2)}</g>; break;
    case 'circle': emblem = <circle cx={ex} cy={ey} r={3.6} fill={ec} />; break;
    case 'sun': emblem = <g><circle cx={ex} cy={ey} r={2.6} fill={ec} />{Array.from({ length: 8 }, (_, i) => { const t = (i * Math.PI) / 4; return <line key={i} x1={ex + Math.cos(t) * 3.4} y1={ey + Math.sin(t) * 3.4} x2={ex + Math.cos(t) * 5} y2={ey + Math.sin(t) * 5} stroke={ec} strokeWidth={0.9} />; })}</g>; break;
    case 'moon': emblem = <path d={`M${ex + 1.5} ${ey - 4}a4 4 0 1 0 0 8a3.2 3.2 0 1 1 0-8z`} fill={ec} />; break;
    case 'diamond': emblem = <path d={`M${ex} ${ey - 4.5}L${ex + 3.5} ${ey}L${ex} ${ey + 4.5}L${ex - 3.5} ${ey}Z`} fill={ec} />; break;
    case 'tower': emblem = <path d={`M${ex - 3} ${ey + 4}V${ey - 2}h1v-1.5h1v1.5h2v-1.5h1v1.5h1v-1.5h1V${ey + 4}Z`} fill={ec} />; break;
    case 'tree': emblem = <g fill={ec}><path d={`M${ex} ${ey - 4.5}L${ex + 3.8} ${ey + 2}H${ex - 3.8}Z`} /><rect x={ex - 0.7} y={ey + 2} width={1.4} height={2.5} /></g>; break;
    case 'eye': emblem = <g><ellipse cx={ex} cy={ey} rx={4.5} ry={2.6} fill={ec} /><circle cx={ex} cy={ey} r={1.3} fill={a === ec ? b : a} /></g>; break;
    case 'wheel': emblem = <g stroke={ec} strokeWidth={0.9} fill="none"><circle cx={ex} cy={ey} r={3.6} />{[0, 1, 2, 3].map((i) => { const t = (i * Math.PI) / 4; return <line key={i} x1={ex - Math.cos(t) * 3.6} y1={ey - Math.sin(t) * 3.6} x2={ex + Math.cos(t) * 3.6} y2={ey + Math.sin(t) * 3.6} />; })}</g>; break;
  }
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width={size} height={(size * 2) / 3} className={`rounded-[2px] shadow-[0_0_0_1px_rgba(0,0,0,0.35)] shrink-0 ${className}`}>
      {field}{emblem}
    </svg>
  );
}
