import { Biome, type World } from '../sim/types';
import { lerpRGB, SCALE_RAIN, SCALE_TEMP, type RGB } from './colors';

/** Per-tile overlay helper: colour every land tile (or all tiles) from a function. */
export function tileOverlay(w: World, fn: (i: number) => RGB | null, alpha: number, includeWater = false): Uint8ClampedArray {
  const N = w.W * w.H;
  const out = new Uint8ClampedArray(N * 4);
  for (let i = 0; i < N; i++) {
    const water = w.elevation[i] < 0 || w.biome[i] === Biome.Lake;
    if (water && !includeWater) continue;
    const c = fn(i);
    if (!c) continue;
    out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = alpha * 255;
  }
  return out;
}

/** Province-valued overlay: one colour per province, alpha per province. */
export function provinceOverlay(w: World, colorOf: (p: number) => RGB | null, alpha: number | ((p: number) => number)): Uint8ClampedArray {
  const N = w.W * w.H;
  const out = new Uint8ClampedArray(N * 4);
  const P = w.provinces.length;
  const cols: (RGB | null)[] = new Array(P);
  const al = new Float32Array(P);
  for (let p = 0; p < P; p++) { cols[p] = colorOf(p); al[p] = typeof alpha === 'number' ? alpha : alpha(p); }
  for (let i = 0; i < N; i++) {
    const p = w.provinceOf[i];
    if (p < 0) continue;
    const c = cols[p];
    if (!c) continue;
    out[i * 4] = c[0]; out[i * 4 + 1] = c[1]; out[i * 4 + 2] = c[2]; out[i * 4 + 3] = al[p] * 255;
  }
  return out;
}

export function climateOverlay(w: World, mode: 'temperature' | 'rainfall', tempAnomaly = 0): Uint8ClampedArray {
  return tileOverlay(w, (i) => mode === 'temperature'
    ? lerpRGB(SCALE_TEMP, (w.temperature[i] + tempAnomaly + 25) / 57)
    : lerpRGB(SCALE_RAIN, Math.sqrt(w.rainfall[i] / 3200)), 0.72, true);
}
