import { CylinderNoise } from '../noise';
import { hash2 } from '../rng';
import { clamp } from '../grid';
import type { WorldSettings } from '../types';

/** Latitude in [-1,1] for row y. */
export const rowLat = (y: number, H: number) => ((y + 0.5) / H) * 2 - 1;

/** Baseline annual temperature (°C) by latitude & elevation (lapse rate ~6.5°C/km, 1.0 elevation ≈ 6 km). */
export function baseTemperature(absLat: number, landElev: number, offset: number): number {
  return 28 - 52 * Math.pow(absLat, 1.7) - 34 * Math.max(0, landElev) + offset;
}

/** Large-scale circulation cells: wet tropics, dry subtropics, wet mid-latitudes, dry poles. */
export function circulationWetness(absLat: number): number {
  const b = 0.5 + 0.5 * Math.cos(absLat * Math.PI * 3.33);
  return (0.3 + 0.7 * b) * (1 - 0.4 * absLat);
}

/**
 * Temperature and rainfall. Moisture is advected along the prevailing winds of each latitude band
 * (trade winds east→west, westerlies west→east, polar easterlies). Oceans recharge moisture
 * (faster when warm), land drains it, and rising terrain wrings it out, producing rain shadows
 * and dry continental interiors.
 */
export function generateClimate(W: number, H: number, seed: number, elevation: Float32Array, s: WorldSettings) {
  const N = W * H;
  const temperature = new Float32Array(N);
  const rainfall = new Float32Array(N);
  const nT = new CylinderNoise(hash2(seed, 21));
  const nR = new CylinderNoise(hash2(seed, 22));
  const tOff = s.temperature * 6;

  for (let y = 0; y < H; y++) {
    const lat = Math.abs(rowLat(y, H));
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const e = elevation[i];
      // oceans are moderated towards ~ 4..26°C
      let t = baseTemperature(lat, e, tOff) + 2.5 * nT.fbm(x / W, y / H, 4, 3);
      if (e < 0) t = t * 0.85 + 2;
      temperature[i] = t;
    }
  }

  const adv = new Float32Array(N);
  for (let y = 0; y < H; y++) {
    const lat = Math.abs(rowLat(y, H));
    const dir = lat < 0.33 ? -1 : lat < 0.66 ? 1 : -1;
    let m = 0.5;
    let prevE = 0;
    for (let step = 0; step < W * 2; step++) {
      const x = dir > 0 ? step % W : (W - 1 - (step % W));
      const i = y * W + x;
      const e = elevation[i];
      let rain = 0;
      if (e < 0) {
        const evap = clamp((temperature[i] + 4) / 32, 0.05, 1);
        m += (1 - m) * 0.09 * evap;
        rain = m * 0.04;
        prevE = 0;
      } else {
        const up = Math.max(0, e - prevE);
        const oro = m * Math.min(0.8, up * 4);
        rain = m * 0.02 + oro;
        m -= rain;
        // recycling via evapotranspiration keeps interiors from going totally dry
        m += 0.011 * clamp((temperature[i] + 5) / 30, 0, 1);
        m = clamp(m, 0, 1);
        prevE = e;
      }
      if (step >= W) adv[i] = rain;
    }
  }
  // smooth advected rainfall with a little meridional mixing
  const sm = new Float32Array(N);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let sum = 0, w = 0;
      for (let dy = -2; dy <= 2; dy++) {
        const yy = y + dy; if (yy < 0 || yy >= H) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const xx = (x + dx + W) % W;
          const ww = 1 / (1 + dx * dx + dy * dy);
          sum += adv[yy * W + xx] * ww; w += ww;
        }
      }
      sm[y * W + x] = sum / w;
    }
  }
  const moist = 1 + 0.45 * s.moisture;
  for (let y = 0; y < H; y++) {
    const lat = Math.abs(rowLat(y, H));
    const band = circulationWetness(lat);
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const n = 1 + 0.25 * nR.fbm(x / W, y / H, 5, 3);
      const a = Math.min(1.6, sm[i] / 0.03);
      let r = band * (320 + 2800 * a) * n * moist;
      // cold air holds little moisture
      r *= clamp((temperature[i] + 25) / 35, 0.15, 1);
      rainfall[i] = Math.max(20, r);
    }
  }
  return { temperature, rainfall };
}
