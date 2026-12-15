import { Biome, RES_COUNT, type ProvinceGeo, type World } from '../types';
import { MinHeap, neighbors4, neighbors8, clamp, wrapDx } from '../grid';
import { Rng, hash2 } from '../rng';
import { rowLat } from './climate';
import { RIVER_THRESHOLD } from './biomes';

const isLand = (w: { elevation: Float32Array; biome: Uint8Array }, i: number) => w.elevation[i] >= 0 && w.biome[i] !== Biome.Lake;

/**
 * Partition land into provinces (regional population groups). Seeds are jittered on a grid,
 * then grown with a terrain-weighted Dijkstra so mountains and major rivers tend to form borders.
 */
export function generateProvinces(w: Omit<World, 'provinces' | 'provinceOf' | 'provinceTiles' | 'continents'>,
  opts: { zone?: Int32Array; cell?: number } = {}):
  { provinceOf: Int32Array; provinceTiles: Int32Array; provinces: ProvinceGeo[]; continents: number } {
  const { W, H } = w;
  const N = W * H;
  const rng = new Rng(hash2(w.seedNum, 77));
  const provinceOf = new Int32Array(N).fill(-1);
  const cost = new Float32Array(N).fill(Infinity);
  const heap = new MinHeap(N);
  const nb = new Int32Array(8);
  const cell = opts.cell ?? 4.4 * (W / 256 > 1.2 ? 1.1 : 1);
  // optional zones (e.g. the states of a historical start date): a province never crosses a zone border
  const zone = opts.zone;
  const sameZone = (a: number, b: number) => !zone || zone[a] === zone[b];
  const seeds: number[] = [];
  const speed: number[] = [];

  const stepCost = (from: number, to: number) => {
    const e = w.elevation[to];
    let c = 1 + Math.max(0, e - 0.35) * 6 + Math.abs(e - w.elevation[from]) * 8;
    if (w.flow[to] > RIVER_THRESHOLD * 6 && w.flow[from] <= RIVER_THRESHOLD * 6) c += 2.5;
    if (w.biome[to] === Biome.Desert || w.biome[to] === Biome.Ice) c += 0.6;
    return c;
  };
  const grow = (startIdx: number) => {
    for (let s = startIdx; s < seeds.length; s++) { cost[seeds[s]] = 0; provinceOf[seeds[s]] = s; heap.push(seeds[s], 0); }
    while (heap.size > 0) {
      const k = heap.peekKey();
      const i = heap.pop();
      if (k > cost[i]) continue;
      const p = provinceOf[i];
      const c = neighbors4(i, W, H, nb);
      for (let q = 0; q < c; q++) {
        const j = nb[q];
        if (!isLand(w, j) || !sameZone(i, j)) continue;
        const nc = cost[i] + stepCost(i, j) * speed[p];
        if (nc < cost[j]) { cost[j] = nc; provinceOf[j] = p; heap.push(j, nc); }
      }
    }
  };

  for (let gy = 0; gy < H; gy += cell) {
    for (let gx = 0; gx < W; gx += cell) {
      for (let attempt = 0; attempt < 6; attempt++) {
        const x = Math.floor(gx + rng.range(0, cell)) % W;
        const y = Math.min(H - 1, Math.floor(gy + rng.range(0, cell)));
        const i = y * W + x;
        if (isLand(w, i) && provinceOf[i] < 0) { seeds.push(i); speed.push(rng.range(0.75, 1.3)); provinceOf[i] = seeds.length - 1; break; }
      }
    }
  }
  grow(0);
  // islands missed by the grid
  for (let pass = 0; pass < 4; pass++) {
    const start = seeds.length;
    for (let i = 0; i < N; i++) {
      if (isLand(w, i) && provinceOf[i] < 0) {
        seeds.push(i); speed.push(1); provinceOf[i] = seeds.length - 1;
        // claim a small radius so we don't seed every tile of an island
        const c = neighbors8(i, W, H, nb);
        for (let q = 0; q < c; q++) if (isLand(w, nb[q]) && provinceOf[nb[q]] < 0 && sameZone(i, nb[q])) { provinceOf[nb[q]] = seeds.length - 1; cost[nb[q]] = 1; }
      }
    }
    if (seeds.length === start) break;
    grow(start);
  }

  // gather tiles, merge tiny provinces into their largest neighbour
  let count = seeds.length;
  const sizes = new Int32Array(count);
  for (let i = 0; i < N; i++) if (provinceOf[i] >= 0) sizes[provinceOf[i]]++;
  for (let iter = 0; iter < 2; iter++) {
    const contact = new Map<number, Map<number, number>>();
    for (let i = 0; i < N; i++) {
      const p = provinceOf[i]; if (p < 0 || sizes[p] >= 6) continue;
      const c = neighbors4(i, W, H, nb);
      for (let q = 0; q < c; q++) {
        const o = provinceOf[nb[q]]; if (o < 0 || o === p || !sameZone(i, nb[q])) continue;
        let m = contact.get(p); if (!m) contact.set(p, (m = new Map()));
        m.set(o, (m.get(o) ?? 0) + 1);
      }
    }
    const remap = new Int32Array(count).map((_, k) => k);
    for (const [p, m] of contact) {
      let best = -1, bs = -1;
      for (const [o, n] of m) if (n > bs && remap[o] === o) { bs = n; best = o; }
      if (best >= 0) { remap[p] = best; sizes[best] += sizes[p]; sizes[p] = 0; }
    }
    for (let i = 0; i < N; i++) if (provinceOf[i] >= 0) provinceOf[i] = remap[provinceOf[i]];
  }
  // compact ids
  const newId = new Int32Array(count).fill(-1);
  let nid = 0;
  const seen = new Uint8Array(count);
  for (let i = 0; i < N; i++) { const p = provinceOf[i]; if (p >= 0 && !seen[p]) { seen[p] = 1; } }
  for (let p = 0; p < count; p++) if (seen[p]) newId[p] = nid++;
  for (let i = 0; i < N; i++) if (provinceOf[i] >= 0) provinceOf[i] = newId[provinceOf[i]];
  count = nid;

  // continents (connected land components)
  const comp = new Int32Array(N).fill(-1);
  let nComp = 0;
  const stack: number[] = [];
  const compSize: number[] = [];
  for (let i = 0; i < N; i++) {
    if (!isLand(w, i) || comp[i] >= 0) continue;
    comp[i] = nComp; stack.push(i); let sz = 0;
    while (stack.length) {
      const c = stack.pop()!; sz++;
      const n = neighbors4(c, W, H, nb);
      for (let q = 0; q < n; q++) { const j = nb[q]; if (isLand(w, j) && comp[j] < 0) { comp[j] = nComp; stack.push(j); } }
    }
    compSize.push(sz); nComp++;
  }

  // tile lists
  const counts = new Int32Array(count);
  for (let i = 0; i < N; i++) if (provinceOf[i] >= 0) counts[provinceOf[i]]++;
  const starts = new Int32Array(count);
  for (let p = 1; p < count; p++) starts[p] = starts[p - 1] + counts[p - 1];
  const fillPos = starts.slice();
  let totalLand = 0;
  for (let p = 0; p < count; p++) totalLand += counts[p];
  const provinceTiles = new Int32Array(totalLand);
  for (let i = 0; i < N; i++) { const p = provinceOf[i]; if (p >= 0) provinceTiles[fillPos[p]++] = i; }

  const provinces: ProvinceGeo[] = [];
  for (let p = 0; p < count; p++) {
    provinces.push({
      id: p, tileStart: starts[p], tileCount: counts[p], cx: 0, cy: 0, cityTile: provinceTiles[starts[p]],
      neighbors: [], borderLen: [], seaLinks: [], seaDist: [], coastal: false, continent: comp[provinceTiles[starts[p]]],
      lat: 0, arable: 0, freshWater: 0, riverFlow: 0, temp: 0, rain: 0, elev: 0, rough: 0, forest: 0, desert: 0,
      timber: 0, livestock: 0, fish: 0, deposits: new Array(RES_COUNT).fill(0), quakeRisk: 0, volcanoRisk: 0, floodRisk: 0, droughtRisk: 0,
    });
  }
  const world = { ...w, provinceOf, provinceTiles, provinces, continents: compSize.filter((s) => s > totalLand * 0.02).length } as World;
  for (const p of provinces) computeProvinceGeo(world, p);
  computeAdjacency(world);
  return { provinceOf, provinceTiles, provinces, continents: world.continents };
}

/** Aggregate tile properties into province statistics. Re-run when terrain is altered. */
export function computeProvinceGeo(w: World, p: ProvinceGeo) {
  const { W, H } = w;
  const nb = new Int32Array(8);
  let sx = 0, sy = 0;
  const ax = w.provinceTiles[p.tileStart] % W;
  let arable = 0, fresh = 0, rflow = 0, temp = 0, rain = 0, elev = 0, rough = 0, forest = 0, desert = 0;
  let timber = 0, livestock = 0, fish = 0, quake = 0, volc = 0;
  const dep = new Array(RES_COUNT).fill(0);
  let coastal = false;
  let bestScore = -Infinity, bestTile = w.provinceTiles[p.tileStart];
  const fishSeen = new Set<number>();
  for (let k = 0; k < p.tileCount; k++) {
    const i = w.provinceTiles[p.tileStart + k];
    const x = i % W, y = (i - x) / W;
    sx += ax + wrapDx(ax, x, W); sy += y;
    const b = w.biome[i];
    arable += w.fertility[i];
    temp += w.temperature[i]; rain += w.rainfall[i]; elev += w.elevation[i];
    if (w.elevation[i] > 0.3) rough++;
    if (b === Biome.TemperateForest || b === Biome.Taiga || b === Biome.TropicalForest || b === Biome.Rainforest || b === Biome.TemperateRainforest) { forest++; timber += b === Biome.Taiga ? 0.7 : 1; }
    if (b === Biome.Desert || b === Biome.ColdDesert || b === Biome.Ice) desert++;
    if (b === Biome.Grassland || b === Biome.Steppe || b === Biome.Savanna || b === Biome.Mediterranean) livestock += 1;
    else if (b === Biome.Tundra) livestock += 0.3;
    else if (w.elevation[i] > 0.3 && w.elevation[i] < 0.55) livestock += 0.5;
    if (w.flow[i] > rflow) rflow = w.flow[i];
    quake += w.tectonic[i];
    if (w.volcanic[i]) volc++;
    if (w.resource[i]) dep[w.resource[i]] += w.resourceAmt[i];
    let water = 0, river = w.flow[i] > RIVER_THRESHOLD ? 1 : 0;
    const c = neighbors8(i, W, H, nb);
    for (let q = 0; q < c; q++) {
      const j = nb[q];
      if (w.elevation[j] < 0 || w.biome[j] === Biome.Lake) {
        water = 1;
        if (w.biome[j] !== Biome.Lake) coastal = true;
        if (!fishSeen.has(j)) {
          fishSeen.add(j);
          const t = w.temperature[j];
          fish += (w.biome[j] === Biome.Coast ? 1 : w.biome[j] === Biome.Lake ? 0.8 : 0.4) * (t < 14 ? 1.3 : 1);
        }
      }
    }
    if (river || water) fresh = Math.max(fresh, w.biome[i] === Biome.Lake || river ? 1 : 0.4);
    const score = w.fertility[i] * 2 + river * 1.2 + water * 0.7 - Math.max(0, w.elevation[i] - 0.3) * 3 + (k === 0 ? 0 : 0);
    if (score > bestScore) { bestScore = score; bestTile = i; }
  }
  const n = p.tileCount;
  p.cx = (((sx / n) % W) + W) % W; p.cy = sy / n;
  p.cityTile = bestTile;
  p.lat = rowLat(p.cy, H);
  p.arable = arable; p.freshWater = fresh; p.riverFlow = rflow;
  p.temp = temp / n; p.rain = rain / n; p.elev = elev / n; p.rough = rough / n;
  p.forest = forest / n; p.desert = desert / n;
  p.timber = timber; p.livestock = livestock; p.fish = fish;
  p.deposits = dep; p.coastal = coastal;
  p.quakeRisk = clamp(quake / n * 2.5);
  p.volcanoRisk = clamp(volc / n * 6);
  p.floodRisk = clamp(Math.log10(1 + rflow / RIVER_THRESHOLD) / 2) * (1 - clamp(p.elev / 0.4));
  p.droughtRisk = clamp((900 - p.rain) / 800) * 0.8 + 0.1;
}

function computeAdjacency(w: World) {
  const { W, H } = w;
  const nb = new Int32Array(8);
  const adj = w.provinces.map(() => new Map<number, number>());
  for (let i = 0; i < W * H; i++) {
    const p = w.provinceOf[i]; if (p < 0) continue;
    const c = neighbors4(i, W, H, nb);
    for (let q = 0; q < c; q++) {
      const o = w.provinceOf[nb[q]];
      if (o >= 0 && o !== p) adj[p].set(o, (adj[p].get(o) ?? 0) + 1);
    }
  }
  w.provinces.forEach((p, k) => { p.neighbors = [...adj[k].keys()]; p.borderLen = [...adj[k].values()]; });

  // short sea crossings: BFS over water from each coastal province, max 7 tiles
  const MAXD = 7;
  const dist = new Int16Array(W * H).fill(-1);
  const touched: number[] = [];
  for (const p of w.provinces) {
    if (!p.coastal) continue;
    const q: number[] = [];
    for (let k = 0; k < p.tileCount; k++) {
      const i = w.provinceTiles[p.tileStart + k];
      const c = neighbors4(i, W, H, nb);
      for (let z = 0; z < c; z++) {
        const j = nb[z];
        if (w.elevation[j] < 0 && w.biome[j] !== Biome.Lake && dist[j] < 0) { dist[j] = 1; q.push(j); touched.push(j); }
      }
    }
    const found = new Map<number, number>();
    for (let h = 0; h < q.length; h++) {
      const i = q[h]; const d = dist[i];
      const c = neighbors4(i, W, H, nb);
      for (let z = 0; z < c; z++) {
        const j = nb[z];
        const o = w.provinceOf[j];
        if (o >= 0) { if (o !== p.id && !adj[p.id].has(o) && (!found.has(o) || found.get(o)! > d)) found.set(o, d); continue; }
        if (w.biome[j] === Biome.Lake) continue;
        if (dist[j] < 0 && d < MAXD) { dist[j] = d + 1; q.push(j); touched.push(j); }
      }
    }
    for (const t of touched) dist[t] = -1;
    touched.length = 0;
    p.seaLinks = [...found.keys()]; p.seaDist = [...found.values()];
  }
}
