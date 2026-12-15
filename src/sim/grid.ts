/** Grid helpers for an east-west wrapping rectangular tile map. */

export function wrapX(x: number, W: number): number { return ((x % W) + W) % W; }

/** 4-neighbours (N, E, S, W). Returns count written into `out`. */
export function neighbors4(i: number, W: number, H: number, out: Int32Array): number {
  const x = i % W, y = (i - x) / W;
  let n = 0;
  if (y > 0) out[n++] = i - W;
  out[n++] = y * W + (x + 1 === W ? 0 : x + 1);
  if (y < H - 1) out[n++] = i + W;
  out[n++] = y * W + (x === 0 ? W - 1 : x - 1);
  return n;
}

/** 8-neighbours. */
export function neighbors8(i: number, W: number, H: number, out: Int32Array): number {
  const x = i % W, y = (i - x) / W;
  const xl = x === 0 ? W - 1 : x - 1, xr = x + 1 === W ? 0 : x + 1;
  let n = 0;
  if (y > 0) { const r = (y - 1) * W; out[n++] = r + xl; out[n++] = r + x; out[n++] = r + xr; }
  const r0 = y * W; out[n++] = r0 + xl; out[n++] = r0 + xr;
  if (y < H - 1) { const r = (y + 1) * W; out[n++] = r + xl; out[n++] = r + x; out[n++] = r + xr; }
  return n;
}

/** Wrap-aware squared distance between tile coords. */
export function dist2(x1: number, y1: number, x2: number, y2: number, W: number): number {
  let dx = Math.abs(x1 - x2);
  if (dx > W / 2) dx = W - dx;
  const dy = y1 - y2;
  return dx * dx + dy * dy;
}
export function dist(x1: number, y1: number, x2: number, y2: number, W: number): number {
  return Math.sqrt(dist2(x1, y1, x2, y2, W));
}
/** Signed shortest dx from a to b on a wrapping axis. */
export function wrapDx(a: number, b: number, W: number): number {
  let dx = b - a;
  if (dx > W / 2) dx -= W; else if (dx < -W / 2) dx += W;
  return dx;
}

/** Minimal binary min-heap keyed by float priority, storing int payloads. */
export class MinHeap {
  private keys: Float64Array; private vals: Int32Array; size = 0;
  constructor(cap = 1024) { this.keys = new Float64Array(cap); this.vals = new Int32Array(cap); }
  push(v: number, k: number) {
    if (this.size === this.keys.length) {
      const nk = new Float64Array(this.size * 2); nk.set(this.keys); this.keys = nk;
      const nv = new Int32Array(this.size * 2); nv.set(this.vals); this.vals = nv;
    }
    let i = this.size++;
    const keys = this.keys, vals = this.vals;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= k) break;
      keys[i] = keys[p]; vals[i] = vals[p]; i = p;
    }
    keys[i] = k; vals[i] = v;
  }
  peekKey(): number { return this.keys[0]; }
  pop(): number {
    const keys = this.keys, vals = this.vals;
    const top = vals[0];
    const n = --this.size;
    if (n > 0) {
      const k = keys[n], v = vals[n];
      let i = 0;
      while (true) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && keys[c + 1] < keys[c]) c++;
        if (keys[c] >= k) break;
        keys[i] = keys[c]; vals[i] = vals[c]; i = c;
      }
      keys[i] = k; vals[i] = v;
    }
    return top;
  }
}

export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
