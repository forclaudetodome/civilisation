import { GW, GH, cellsOfTile, tileLonLat, type EarthData } from './data';
import type { Part, StateSpec } from './borders';

/** Ray-casting point-in-polygon on a flat [lon, lat, ...] ring. */
function inPoly(lon: number, lat: number, poly: number[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const xi = poly[i], yi = poly[i + 1], xj = poly[j], yj = poly[j + 1];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export interface Painted { state: Int16Array; colony: Int16Array }

/** Paint the states of a start date onto the tile grid (later states override earlier ones). */
export function paintStates(states: StateSpec[], countryOfTile: Int16Array, countryNames: string[], W: number, H: number): Painted {
  const N = W * H;
  const state = new Int16Array(N).fill(-1), colony = new Int16Array(N).fill(-1);
  const byCountry = new Map<number, number[]>();
  for (let i = 0; i < N; i++) { const c = countryOfTile[i]; if (c >= 0) { if (!byCountry.has(c)) byCountry.set(c, []); byCountry.get(c)!.push(i); } }
  const idx = new Map(countryNames.map((n, i) => [n, i]));
  const lon = new Float32Array(N), lat = new Float32Array(N);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const [a, b] = tileLonLat(x, y, W, H); lon[y * W + x] = a; lat[y * W + x] = b; }
  let colonyId = 0;
  const paint = (part: Part, s: number, col: number) => {
    const p = typeof part === 'string' ? { c: part } : part;
    let tiles: number[];
    if (p.c !== undefined) {
      tiles = [];
      for (const n of [p.c].flat()) {
        const k = idx.get(n);
        if (k === undefined) throw new Error(`Unknown country in borders: ${n}`);
        const t = byCountry.get(k);
        if (t) tiles = tiles.concat(t);
      }
    } else {
      tiles = [];
      for (let i = 0; i < N; i++) if (countryOfTile[i] >= 0) tiles.push(i);
    }
    for (const i of tiles) {
      if (p.in && !inPoly(lon[i], lat[i], p.in)) continue;
      if (p.out && inPoly(lon[i], lat[i], p.out)) continue;
      state[i] = s; colony[i] = col;
    }
  };
  states.forEach((st, k) => {
    for (const part of st.parts) paint(part, k, -1);
    for (const c of st.colonies ?? []) { const id = colonyId++; for (const part of c.parts) paint(part, k, id); }
  });
  return { state, colony };
}

/** Country under each tile: the most common country among the tile's land cells. */
export function countriesOfTiles(data: EarthData, W: number, H: number, elevation: Float32Array): Int16Array {
  const out = new Int16Array(W * H).fill(-1);
  const cells: number[] = [];
  const count = new Map<number, number>();
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (elevation[i] < 0) continue;
    cellsOfTile(x, y, W, H, cells);
    count.clear();
    for (const c of cells) { const k = data.countries.cell[c]; if (k >= 0) count.set(k, (count.get(k) ?? 0) + 1); }
    let best = -1, bn = 0;
    for (const [k, n] of count) if (n > bn) { bn = n; best = k; }
    if (best < 0) {
      // coast tiles whose cells are all sea in the country map: look one cell further out
      const cy = Math.floor(((y + 0.5) * GH) / H), cx = Math.floor(((x + 0.5) * GW) / W);
      for (let r = 1; r <= 2 && best < 0; r++) for (let dy = -r; dy <= r && best < 0; dy++) for (let dx = -r; dx <= r; dx++) {
        const yy = cy + dy; if (yy < 0 || yy >= GH) continue;
        const k = data.countries.cell[yy * GW + ((cx + dx + GW) % GW)];
        if (k >= 0) { best = k; break; }
      }
    }
    out[i] = best;
  }
  return out;
}

/** Zone id per tile for the province generator: one zone per state (and per colony of a state). */
export function zonesOf(p: Painted): Int32Array {
  const z = new Int32Array(p.state.length);
  for (let i = 0; i < z.length; i++) z[i] = p.state[i] < 0 ? -1 : p.state[i] * 4096 + p.colony[i] + 1;
  return z;
}
