import { Biome, type World } from '../sim/types';
import { BIOME_COLORS } from './palette';
import { hash2 } from '../sim/rng';

/** Pick a texture scale that keeps the base image around 2–3k pixels wide. */
export function terrainScale(W: number): number { return Math.max(4, Math.min(14, Math.round(3600 / W))); }

/** Tileable 256×256 value-noise tables; sampling a table is far cheaper than hashing per pixel. */
const tableCache = new Map<string, Float32Array>();
function noiseTable(period: number, seed: number): Float32Array {
  const L = Math.max(1, Math.round(256 / period));
  const key = L + ':' + seed;
  let t = tableCache.get(key);
  if (t) return t;
  t = new Float32Array(65536);
  const per = 256 / L;
  const h = (a: number, b: number) => (hash2(seed, ((a + L) % L) * 73856093 ^ ((b + L) % L) * 19349663) & 0xffff) / 65535;
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
    const fx = x / per, fy = y / per;
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = h(x0, y0), b = h(x0 + 1, y0), c = h(x0, y0 + 1), d = h(x0 + 1, y0 + 1);
    t[y * 256 + x] = a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  }
  tableCache.set(key, t);
  return t;
}

/**
 * Render the physical terrain to an RGBA buffer: bilinear biome colour blending, smooth coastlines
 * from an interpolated land/water field, hillshading from interpolated elevation and fine
 * sub-tile detail noise. Pure function (no DOM) so it runs in workers and tests.
 */
export function renderTerrain(w: World, S = terrainScale(w.W)): { data: Uint8ClampedArray; width: number; height: number } {
  const { W, H } = w;
  const N = W * H;
  const water = new Float32Array(N), cr = new Float32Array(N), cg = new Float32Array(N), cb = new Float32Array(N), hh = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const b = w.biome[i];
    const isW = w.elevation[i] < 0 || b === Biome.Lake;
    water[i] = isW ? 1 : 0;
    let col = BIOME_COLORS[b];
    if (isW && b !== Biome.Lake) {
      const d = -w.elevation[i];
      const sh = BIOME_COLORS[Biome.Coast], dp = BIOME_COLORS[Biome.DeepOcean];
      const t = Math.min(1, d * 1.3);
      col = [sh[0] + (dp[0] - sh[0]) * t, sh[1] + (dp[1] - sh[1]) * t, sh[2] + (dp[2] - sh[2]) * t];
      if (w.temperature[i] < -9) { const k = Math.min(1, (-9 - w.temperature[i]) / 8) * 0.8; col = [col[0] + (225 - col[0]) * k, col[1] + (233 - col[1]) * k, col[2] + (240 - col[2]) * k]; }
    }
    cr[i] = col[0]; cg[i] = col[1]; cb[i] = col[2];
    hh[i] = isW ? -0.01 : w.elevation[i];
  }
  // soften tile edges: blur colour & water fields (separable 1-2-1 kernel, twice)
  const blur = (a: Float32Array, passes = 2) => {
    const t = new Float32Array(N);
    for (let pass = 0; pass < passes; pass++) {
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        t[i] = (a[y * W + (x + W - 1) % W] + 2 * a[i] + a[y * W + (x + 1) % W]) / 4;
      }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const u = y > 0 ? t[i - W] : t[i], d = y < H - 1 ? t[i + W] : t[i];
        a[i] = (u + 2 * t[i] + d) / 4;
      }
    }
  };
  const waterRaw = water.slice();
  blur(water);
  // land colours blurred only among land tiles (weighted), water colours among water tiles
  const blurMasked = (c: Float32Array) => {
    const lw = new Float32Array(N), lc = new Float32Array(N), ww = new Float32Array(N), wc = new Float32Array(N);
    for (let i = 0; i < N; i++) { lw[i] = 1 - waterRaw[i]; lc[i] = c[i] * lw[i]; ww[i] = waterRaw[i]; wc[i] = c[i] * ww[i]; }
    blur(lw, 1); blur(lc, 1); blur(ww, 2); blur(wc, 2);
    for (let i = 0; i < N; i++) c[i] = waterRaw[i] ? (ww[i] > 1e-4 ? wc[i] / ww[i] : c[i]) : (lw[i] > 1e-4 ? lc[i] / lw[i] : c[i]);
  };
  blurMasked(cr); blurMasked(cg); blurMasked(cb);
  const hraw = hh.slice(); blur(hh);
  for (let i = 0; i < N; i++) hh[i] = hh[i] * 0.5 + hraw[i] * 0.5;
  const width = W * S, height = H * S;
  const data = new Uint8ClampedArray(width * height * 4);
  const seed = w.seedNum;
  const cr4 = (p0: number, p1: number, p2: number, p3: number, t: number) =>
    p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)));
  const rowv = new Float32Array(4);
  const cubic = (fx: number, fy: number, arr: Float32Array) => {
    const x0 = Math.floor(fx), y0 = Math.floor(fy);
    const tx = fx - x0, ty = fy - y0;
    for (let k = -1; k <= 2; k++) {
      const yy = Math.min(H - 1, Math.max(0, y0 + k)) * W;
      rowv[k + 1] = cr4(arr[yy + (x0 - 1 + W) % W], arr[yy + (x0 + W) % W], arr[yy + (x0 + 1) % W], arr[yy + (x0 + 2) % W], tx);
    }
    return cr4(rowv[0], rowv[1], rowv[2], rowv[3], ty);
  };
  // tile-level gradient fields for hillshading (sampled bilinearly per pixel)
  const gxf = new Float32Array(N), gyf = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    gxf[i] = (hh[y * W + (x + 1) % W] - hh[y * W + (x + W - 1) % W]) / 2;
    gyf[i] = ((y < H - 1 ? hh[i + W] : hh[i]) - (y > 0 ? hh[i - W] : hh[i])) / 2;
  }
  const tJit = noiseTable(S * 1.7, seed), tJit2 = noiseTable(S * 4, seed + 1), tSea = noiseTable(S * 3, seed + 9);
  const tDet = noiseTable(S * 0.7, seed + 3), tDet2 = noiseTable(S * 2.1, seed + 4);
  const tVeg = noiseTable(S * 0.45, seed + 21), tVeg2 = noiseTable(S * 1.3, seed + 22);
  const tR1 = noiseTable(S * 0.9, seed + 11), tR2 = noiseTable(S * 0.4, seed + 12), tGr = noiseTable(2.2, seed + 7);
  for (let py = 0; py < height; py++) {
    const fy = (py + 0.5) / S - 0.5;
    let y0 = Math.floor(fy);
    const ty = fy - y0;
    let y1 = y0 + 1; if (y0 < 0) y0 = 0; if (y1 > H - 1) y1 = H - 1; if (y0 > H - 1) y0 = H - 1;
    const r0 = y0 * W, r1 = y1 * W;
    const prow = (py & 255) * 256;
    for (let px = 0; px < width; px++) {
      const fx = (px + 0.5) / S - 0.5;
      const nIdx = prow + (px & 255);
      const jit = (tJit[nIdx] - 0.5) * 0.18 + (tJit2[nIdx] - 0.5) * 0.25;
      const wv = cubic(fx, fy, water) + jit;
      let x0 = Math.floor(fx);
      const tx = fx - x0;
      let x1 = x0 + 1; x0 = (x0 + W) % W; x1 = (x1 + W) % W;
      const i00 = r0 + x0, i01 = r0 + x1, i10 = r1 + x0, i11 = r1 + x1;
      const w00 = (1 - tx) * (1 - ty), w01 = tx * (1 - ty), w10 = (1 - tx) * ty, w11 = tx * ty;
      let r = cr[i00] * w00 + cr[i01] * w01 + cr[i10] * w10 + cr[i11] * w11;
      let g = cg[i00] * w00 + cg[i01] * w01 + cg[i10] * w10 + cg[i11] * w11;
      let b = cb[i00] * w00 + cb[i01] * w01 + cb[i10] * w10 + cb[i11] * w11;
      const o = (py * width + px) * 4;
      if (wv > 0.5) {
        const coast = Math.max(0, 1 - (wv - 0.5) * 3.2);
        const n = (tSea[nIdx] - 0.5) * 6;
        data[o] = r + coast * 22 + n; data[o + 1] = g + coast * 26 + n; data[o + 2] = b + coast * 20 + n; data[o + 3] = 255;
        continue;
      }
      const hb = hh[i00] * w00 + hh[i01] * w01 + hh[i10] * w10 + hh[i11] * w11;
      const det = (tDet[nIdx] - 0.5) * 0.05 + (tDet2[nIdx] - 0.5) * 0.06;
      const rn = tR1[nIdx], rn2 = tR2[nIdx];
      const ridge = (1 - Math.abs(rn * 2 - 1)) * 0.7 + (1 - Math.abs(rn2 * 2 - 1)) * 0.3;
      const mtn = Math.min(1, Math.max(0, (hb - 0.28) / 0.35));
      const h0 = hb + ridge * 0.06 * mtn;
      const rx = (tR1[prow + ((px + 2) & 255)] - rn) * mtn * 0.5;
      const ry = (tR1[(((py + 2) & 255) * 256) + (px & 255)] - rn) * mtn * 0.5;
      const gxx = gxf[i00] * w00 + gxf[i01] * w01 + gxf[i10] * w10 + gxf[i11] * w11;
      const gyy = gyf[i00] * w00 + gyf[i01] * w01 + gyf[i10] * w10 + gyf[i11] * w11;
      const hx = gxx + det * h0 * 2 + rx;
      const hy = gyy + det * h0 * 1.4 + ry;
      const shade = Math.max(-0.6, Math.min(0.6, (-hx - hy) * 3.2));
      let k = 1 + shade * (0.25 + h0 * 1.1);
      if (h0 > 0.6) {
        const sn = Math.min(1, (h0 - 0.6) * 4) * 0.7;
        r += (240 - r) * sn; g += (240 - g) * sn; b += (244 - b) * sn;
      }
      const gr = (tGr[nIdx] - 0.5) * 8;
      const veg = 1 + (tVeg[nIdx] - 0.5) * 0.16 + (tVeg2[nIdx] - 0.5) * 0.12;
      k *= veg;
      if (k < 0.55) k = 0.55;
      data[o] = r * k + gr; data[o + 1] = g * k + gr; data[o + 2] = b * k + gr; data[o + 3] = 255;
    }
  }
  return { data, width, height };
}
