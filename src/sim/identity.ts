import { Rng } from './rng';

/** Procedural flag description, rendered as SVG by the UI. */
export interface FlagSpec {
  layout: 'hbands' | 'vbands' | 'cross' | 'saltire' | 'canton' | 'diagonal' | 'border' | 'plain' | 'triangle' | 'quarters';
  colors: string[];     // 2–3 field colours
  emblem: 'none' | 'star' | 'circle' | 'sun' | 'moon' | 'diamond' | 'tower' | 'tree' | 'eye' | 'stars' | 'wheel';
  emblemColor: string;
  bands: number;
}

const FLAG_COLORS = ['#b22234', '#1f4e9c', '#f2f2ee', '#1d6b3a', '#f3c623', '#111418', '#d65a1f', '#6a2c8a', '#0f8a8a', '#7a1e1e', '#2a8fd4', '#c9a227', '#4b6f2b'];

export function makeFlag(rng: Rng, mainColor: string): FlagSpec {
  const layouts: FlagSpec['layout'][] = ['hbands', 'vbands', 'cross', 'saltire', 'canton', 'diagonal', 'border', 'plain', 'triangle', 'quarters'];
  const colors: string[] = [mainColor];
  while (colors.length < 3) { const c = rng.pick(FLAG_COLORS); if (!colors.includes(c)) colors.push(c); }
  rng.shuffle(colors);
  const emblems: FlagSpec['emblem'][] = ['none', 'none', 'star', 'circle', 'sun', 'moon', 'diamond', 'tower', 'tree', 'eye', 'stars', 'wheel'];
  const contrast = colors.includes('#f2f2ee') ? rng.pick(['#f3c623', '#111418', '#b22234']) : rng.pick(['#f2f2ee', '#f3c623']);
  return { layout: rng.pick(layouts), colors, emblem: rng.pick(emblems), emblemColor: contrast, bands: rng.int(2, 4) };
}

/** Distinct, map-friendly colours: spread hues using the golden angle with varied lightness. */
export function civColor(index: number, rng: Rng): string {
  const h = (index * 137.508 + rng.range(-12, 12)) % 360;
  const s = rng.range(34, 56);
  const l = rng.range(46, 62);
  return hslToHex(h, s, l);
}
export function hslToHex(h: number, s: number, l: number): string {
  s /= 100; l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to = (x: number) => Math.round(x * 255).toString(16).padStart(2, '0');
  return `#${to(f(0))}${to(f(8))}${to(f(4))}`;
}
