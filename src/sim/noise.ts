import { Rng } from './rng';

/** Seeded 3D simplex noise (after Stefan Gustavson's public-domain reference). */
const G3 = 1 / 6;
const GRAD3 = new Float32Array([1,1,0,-1,1,0,1,-1,0,-1,-1,0,1,0,1,-1,0,1,1,0,-1,-1,0,-1,0,1,1,0,-1,1,0,1,-1,0,-1,-1]);

export class Simplex3 {
  private perm = new Uint8Array(512);
  private permMod12 = new Uint8Array(512);
  constructor(seed: number) {
    const rng = new Rng(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) { const j = rng.int(0, i + 1); const t = p[i]; p[i] = p[j]; p[j] = t; }
    for (let i = 0; i < 512; i++) { this.perm[i] = p[i & 255]; this.permMod12[i] = this.perm[i] % 12; }
  }
  noise(xin: number, yin: number, zin: number): number {
    const perm = this.perm, pm = this.permMod12;
    const s = (xin + yin + zin) / 3;
    const i = Math.floor(xin + s), j = Math.floor(yin + s), k = Math.floor(zin + s);
    const t = (i + j + k) * G3;
    const x0 = xin - (i - t), y0 = yin - (j - t), z0 = zin - (k - t);
    let i1, j1, k1, i2, j2, k2;
    if (x0 >= y0) {
      if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
      else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
      else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
    } else {
      if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
      else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
      else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
    }
    const x1 = x0 - i1 + G3, y1 = y0 - j1 + G3, z1 = z0 - k1 + G3;
    const x2 = x0 - i2 + 2 * G3, y2 = y0 - j2 + 2 * G3, z2 = z0 - k2 + 2 * G3;
    const x3 = x0 - 1 + 3 * G3, y3 = y0 - 1 + 3 * G3, z3 = z0 - 1 + 3 * G3;
    const ii = i & 255, jj = j & 255, kk = k & 255;
    let n = 0;
    let t0 = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
    if (t0 > 0) { const g = pm[ii + perm[jj + perm[kk]]] * 3; t0 *= t0; n += t0 * t0 * (GRAD3[g] * x0 + GRAD3[g + 1] * y0 + GRAD3[g + 2] * z0); }
    let t1 = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
    if (t1 > 0) { const g = pm[ii + i1 + perm[jj + j1 + perm[kk + k1]]] * 3; t1 *= t1; n += t1 * t1 * (GRAD3[g] * x1 + GRAD3[g + 1] * y1 + GRAD3[g + 2] * z1); }
    let t2 = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
    if (t2 > 0) { const g = pm[ii + i2 + perm[jj + j2 + perm[kk + k2]]] * 3; t2 *= t2; n += t2 * t2 * (GRAD3[g] * x2 + GRAD3[g + 1] * y2 + GRAD3[g + 2] * z2); }
    let t3 = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
    if (t3 > 0) { const g = pm[ii + 1 + perm[jj + 1 + perm[kk + 1]]] * 3; t3 *= t3; n += t3 * t3 * (GRAD3[g] * x3 + GRAD3[g + 1] * y3 + GRAD3[g + 2] * z3); }
    return 32 * n; // roughly [-1,1]
  }
}

/**
 * Noise sampled on a cylinder so the map wraps seamlessly east-west.
 * u in [0,1) around the cylinder, v in [0,1] top to bottom.
 */
export class CylinderNoise {
  private s: Simplex3;
  constructor(seed: number, private aspect = 2) { this.s = new Simplex3(seed); }
  /** Fractal Brownian motion. `freq` = features per map height. */
  fbm(u: number, v: number, freq: number, octaves = 5, gain = 0.5, lac = 2.0): number {
    const ang = u * Math.PI * 2;
    const r = (this.aspect / (Math.PI * 2));
    let x = Math.cos(ang) * r, y = Math.sin(ang) * r, z = v;
    let amp = 1, sum = 0, norm = 0, f = freq;
    for (let o = 0; o < octaves; o++) {
      sum += amp * this.s.noise(x * f + o * 17.1, y * f - o * 9.3, z * f + o * 3.7);
      norm += amp; amp *= gain; f *= lac;
    }
    return sum / norm;
  }
  /** Ridged multifractal noise in [0,1], good for mountain chains. */
  ridged(u: number, v: number, freq: number, octaves = 4): number {
    const ang = u * Math.PI * 2;
    const r = (this.aspect / (Math.PI * 2));
    let x = Math.cos(ang) * r, y = Math.sin(ang) * r, z = v;
    let amp = 1, sum = 0, norm = 0, f = freq;
    for (let o = 0; o < octaves; o++) {
      const n = 1 - Math.abs(this.s.noise(x * f + o * 5.3, y * f + o * 1.9, z * f - o * 7.7));
      sum += amp * n * n; norm += amp; amp *= 0.5; f *= 2.0;
    }
    return sum / norm;
  }
}
