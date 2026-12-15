import { Biome, type World } from '../sim/types';
import { lerpRGB, SCALE_ANOM, SCALE_RAIN, SCALE_TEMP, type RGB } from './colors';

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

/** Regional warming for a global anomaly: amplified towards the poles (as in the simulation). */
export const regionalWarming = (anomaly: number, y: number, H: number) => anomaly * (0.7 + 1.6 * Math.abs(y / H * 2 - 1));

export function climateOverlay(w: World, mode: 'temperature' | 'rainfall' | 'warming', tempAnomaly = 0): Uint8ClampedArray {
  return tileOverlay(w, (i) => {
    const y = Math.floor(i / w.W);
    if (mode === 'temperature') return lerpRGB(SCALE_TEMP, (w.temperature[i] + regionalWarming(tempAnomaly, y, w.H) + 25) / 57);
    if (mode === 'warming') return lerpRGB(SCALE_ANOM, 0.5 + regionalWarming(tempAnomaly, y, w.H) / 8);
    return lerpRGB(SCALE_RAIN, Math.sqrt(w.rainfall[i] / 3200));
  }, 0.72, true);
}
