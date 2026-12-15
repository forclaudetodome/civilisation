import { Biome, type World } from '../sim/types';
import { RIVER_THRESHOLD } from '../sim/worldgen/biomes';
import { hashFloat } from '../sim/rng';

/** Smoothed polylines in tile coordinates (x may exceed W for wrap continuity). */
export type Polyline = Float32Array; // x0,y0,x1,y1,...

function chaikin(pts: number[], iters: number, closed = false): number[] {
  let p = pts;
  for (let it = 0; it < iters; it++) {
    const n = p.length / 2;
    if (n < 3) return p;
    const out: number[] = closed ? [] : [p[0], p[1]];
    const last = closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const j = (i + 1) % n;
      const x0 = p[i * 2], y0 = p[i * 2 + 1], x1 = p[j * 2], y1 = p[j * 2 + 1];
      out.push(0.75 * x0 + 0.25 * x1, 0.75 * y0 + 0.25 * y1, 0.25 * x0 + 0.75 * x1, 0.25 * y0 + 0.75 * y1);
    }
    if (!closed) out.push(p[(n - 1) * 2], p[(n - 1) * 2 + 1]);
    p = out;
  }
  return p;
}

/** River chains with per-chain discharge used for stroke width. */
export interface RiverLine { pts: Polyline; flow: number; }

export function buildRivers(w: World): RiverLine[] {
  const { W, H } = w;
  const N = W * H;
  const isRiver = (i: number) => w.flow[i] > RIVER_THRESHOLD && w.elevation[i] >= 0 && w.biome[i] !== Biome.Lake;
  const upstreamCount = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (isRiver(i)) { const d = w.flowDir[i]; if (d >= 0) upstreamCount[d]++; }
  const visited = new Uint8Array(N);
  const lines: RiverLine[] = [];
  for (let s = 0; s < N; s++) {
    if (!isRiver(s) || upstreamCount[s] > 0) continue;
    // walk downstream from a source; break the chain into segments when the flow class changes markedly
    let i = s;
    let pts: number[] = [];
    let startFlow = w.flow[i];
    let head = true;
    let px = i % W;
    const push = (t: number) => {
      let x = t % W + 0.5 + (hashFloat(t, 5) - 0.5) * 0.55; const y = Math.floor(t / W) + 0.5 + (hashFloat(t, 6) - 0.5) * 0.55;
      // keep continuity across the wrap seam
      while (x - px > W / 2) x -= W; while (px - x > W / 2) x += W;
      px = x; pts.push(x, y);
    };
    push(i);
    while (true) {
      const d = w.flowDir[i];
      if (d < 0) break;
      push(d);
      if (!isRiver(d) || visited[d]) break;
      visited[d] = 1;
      if (w.flow[d] > startFlow * 2.2 && pts.length >= 6) {
        lines.push({ pts: Float32Array.from(chaikin(pts, 3)), flow: (startFlow + w.flow[i]) / 2 });
        pts = []; px = d % W; push(d); startFlow = w.flow[d]; head = false;
      }
      i = d;
    }
    if (pts.length >= 4 && (!head || pts.length >= 8 || w.flow[i] > RIVER_THRESHOLD * 3)) lines.push({ pts: Float32Array.from(chaikin(pts, 3)), flow: (startFlow + w.flow[i]) / 2 });
  }
  return lines;
}

/**
 * Province border edges as smoothed polylines keyed by province pair. Country borders are
 * the subset of pairs whose owners differ; drawing reuses these precomputed curves.
 */
export interface BorderEdge { a: number; b: number; pts: Polyline; }

export function buildBorders(w: World): BorderEdge[] {
  const { W, H } = w;
  // collect unit edges on the lattice (vertex id = y*(W+1)+x)
  const byPair = new Map<number, number[]>();
  const P = w.provinces.length + 1;
  const add = (a: number, b: number, x0: number, y0: number, x1: number, y1: number) => {
    const lo = Math.min(a, b), hi = Math.max(a, b);
    // water side encoded as province P-1
    const key = lo * P + hi;
    let arr = byPair.get(key);
    if (!arr) byPair.set(key, (arr = []));
    arr.push(x0, y0, x1, y1);
  };
  const W1 = P - 1;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const p = w.provinceOf[i];
      const r = w.provinceOf[y * W + ((x + 1) % W)];
      if (p !== r && (p >= 0 || r >= 0)) add(p < 0 ? W1 : p, r < 0 ? W1 : r, x + 1, y, x + 1, y + 1);
      if (y < H - 1) {
        const d = w.provinceOf[i + W];
        if (p !== d && (p >= 0 || d >= 0)) add(p < 0 ? W1 : p, d < 0 ? W1 : d, x, y + 1, x + 1, y + 1);
      }
    }
  }
  const edges: BorderEdge[] = [];
  for (const [key, segs] of byPair) {
    const a = Math.floor(key / P), b = key % P;
    if (b === W1 || a === W1) continue; // coastlines come from the terrain image
    // chain segments into polylines
    const adj = new Map<number, number[]>();
    const vid = (x: number, y: number) => y * (W + 2) + x;
    for (let k = 0; k < segs.length; k += 4) {
      const v0 = vid(segs[k], segs[k + 1]), v1 = vid(segs[k + 2], segs[k + 3]);
      (adj.get(v0) ?? adj.set(v0, []).get(v0)!).push(v1);
      (adj.get(v1) ?? adj.set(v1, []).get(v1)!).push(v0);
    }
    const used = new Set<string>();
    const ekey = (u: number, v: number) => (u < v ? u + ':' + v : v + ':' + u);
    const starts = [...adj.keys()].sort((u, v) => (adj.get(u)!.length === 1 ? -1 : 0) - (adj.get(v)!.length === 1 ? -1 : 0));
    for (const s of starts) {
      for (const first of adj.get(s)!) {
        if (used.has(ekey(s, first))) continue;
        const pts: number[] = [];
        let prev = s, cur = first;
        used.add(ekey(s, first));
        let px = s % (W + 2);
        const push = (v: number) => {
          let x = v % (W + 2); const y = Math.floor(v / (W + 2));
          while (x - px > W / 2) x -= W; while (px - x > W / 2) x += W;
          px = x; pts.push(x, y);
        };
        push(s); push(cur);
        while (true) {
          const nx = adj.get(cur)!.find((v) => v !== prev && !used.has(ekey(cur, v)));
          if (nx === undefined) break;
          used.add(ekey(cur, nx));
          push(nx); prev = cur; cur = nx;
        }
        edges.push({ a, b, pts: Float32Array.from(chaikin(pts, 2)) });
      }
    }
  }
  return edges;
}
