import { Biome } from '../types';
import { clamp, smoothstep, neighbors8 } from '../grid';
import { hashFloat } from '../rng';
import { rowLat } from './climate';

export const RIVER_THRESHOLD = 12;

/** Whittaker-style classification from temperature, rainfall and elevation. */
export function classifyBiome(t: number, r: number, e: number, isLake: boolean, flow: number, absLat: number, h: number): Biome {
  if (isLake) return Biome.Lake;
  if (e < 0) return e > -0.1 ? Biome.Coast : e > -0.42 ? Biome.Ocean : Biome.DeepOcean;
  if (e > 0.72) return t < 2 ? Biome.SnowPeak : Biome.Mountain;
  if (e > 0.5) return t < -6 ? Biome.SnowPeak : Biome.Mountain;
  if (t < -9) return Biome.Ice;
  if (t < -1) return Biome.Tundra;
  if (flow > RIVER_THRESHOLD * 4 && e < 0.06 && r > 700 && h < 0.35) return Biome.Wetland;
  if (t < 5) return r < 260 ? Biome.ColdDesert : Biome.Taiga;
  if (t < 19) {
    if (r < 240) return t < 12 ? Biome.ColdDesert : Biome.Desert;
    if (r < 480) return Biome.Steppe;
    if (r < 850) return t > 13 && absLat > 0.28 && absLat < 0.5 && h > 0.5 ? Biome.Mediterranean : Biome.Grassland;
    if (r < 1900) return Biome.TemperateForest;
    return Biome.TemperateRainforest;
  }
  if (r < 300) return Biome.Desert;
  if (r < 950) return Biome.Savanna;
  if (r < 1750) return Biome.TropicalForest;
  return Biome.Rainforest;
}

const BIOME_FERT: Record<number, number> = {
  [Biome.Grassland]: 1.0, [Biome.TemperateForest]: 0.85, [Biome.Mediterranean]: 0.85, [Biome.Steppe]: 0.7,
  [Biome.Savanna]: 0.65, [Biome.TropicalForest]: 0.7, [Biome.Rainforest]: 0.5, [Biome.TemperateRainforest]: 0.6,
  [Biome.Wetland]: 0.55, [Biome.Taiga]: 0.3, [Biome.Tundra]: 0.06, [Biome.Desert]: 0.05, [Biome.ColdDesert]: 0.05,
  [Biome.Mountain]: 0.08, [Biome.SnowPeak]: 0, [Biome.Ice]: 0,
};

export function computeBiomesAndFertility(W: number, H: number, seed: number, elevation: Float32Array, temperature: Float32Array,
  rainfall: Float32Array, flow: Float32Array, lake: Uint8Array, fertilityMul: number) {
  const N = W * H;
  const biome = new Uint8Array(N);
  const fertility = new Float32Array(N);
  for (let y = 0; y < H; y++) {
    const absLat = Math.abs(rowLat(y, H));
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      biome[i] = classifyBiome(temperature[i], rainfall[i], elevation[i], lake[i] === 1, flow[i], absLat, hashFloat(seed, i, 7));
    }
  }
  const nb = new Int32Array(8);
  for (let i = 0; i < N; i++) {
    if (elevation[i] < 0 || lake[i]) continue;
    fertility[i] = tileFertility(i, W, H, biome[i], temperature[i], rainfall[i], elevation[i], flow, lake, nb) * fertilityMul;
    fertility[i] = clamp(fertility[i]);
  }
  return { biome, fertility };
}

export function tileFertility(i: number, W: number, H: number, b: number, t: number, r: number, e: number,
  flow: Float32Array, lake: Uint8Array, nb: Int32Array): number {
  const tf = clamp(1 - Math.pow((t - 17) / 15, 2));
  let wf = smoothstep(180, 750, r) * (r > 2300 ? 0.85 : 1);
  let riverAdj = flow[i] > RIVER_THRESHOLD ? 1 : 0;
  const c = neighbors8(i, W, H, nb);
  for (let k = 0; k < c && !riverAdj; k++) if (flow[nb[k]] > RIVER_THRESHOLD * 1.5 || lake[nb[k]]) riverAdj = 0.7;
  if (riverAdj) wf = Math.max(wf, 0.75 + 0.2 * riverAdj); // irrigation potential
  const slope = 1 - smoothstep(0.22, 0.55, e);
  let f = tf * wf * slope * (BIOME_FERT[b] ?? 0.3);
  if (riverAdj && t > 0) f += 0.22 * riverAdj * tf; // floodplain silt
  return f;
}
