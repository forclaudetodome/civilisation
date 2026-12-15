import { CylinderNoise } from '../noise';
import { Rng, hash2 } from '../rng';
import { neighbors4, dist2, clamp, smoothstep } from '../grid';
import type { WorldSettings } from '../types';

export interface HeightResult {
  elevation: Float32Array;  // <0 ocean, 0..1 land
  tectonic: Float32Array;   // 0..1 boundary stress magnitude
  volcanic: Uint8Array;
  plate: Int16Array;
}

interface Plate { x: number; y: number; vx: number; vy: number; continental: boolean; weight: number; }

/**
 * Tectonic-plate inspired heightmap:
 *  1. Scatter plates (some continental, most oceanic) using best-candidate sampling.
 *  2. Assign tiles to plates with a domain-warped, weighted Voronoi so boundaries are irregular.
 *  3. Compute convergence at plate boundaries and propagate it inland: collisions raise
 *     mountain ranges, ocean-continent subduction builds coastal ranges and volcanic arcs,
 *     divergence opens rifts and mid-ocean ridges.
 *  4. Add multi-octave noise for coastline detail and pick sea level from the requested ocean coverage.
 */
export function generateHeightmap(W: number, H: number, seed: number, s: WorldSettings): HeightResult {
  const rng = new Rng(hash2(seed, 101));
  const nBase = new CylinderNoise(hash2(seed, 1));
  const nWarp = new CylinderNoise(hash2(seed, 2));
  const nWarp2 = new CylinderNoise(hash2(seed, 3));
  const nDetail = new CylinderNoise(hash2(seed, 4));
  const nRidge = new CylinderNoise(hash2(seed, 5));
  const N = W * H;

  // 1. plates
  const nCont = Math.max(1, Math.min(8, Math.round(s.continents)));
  const nOcean = Math.round(nCont * 1.6) + 5 + rng.int(0, 4);
  const plates: Plate[] = [];
  const total = nCont + nOcean;
  for (let p = 0; p < total; p++) {
    let best: { x: number; y: number } | null = null; let bestD = -1;
    for (let k = 0; k < 24; k++) {
      // keep continents away from the poles
      const isCont = p < nCont;
      const x = rng.range(0, W);
      const y = isCont ? rng.range(H * 0.2, H * 0.8) : rng.range(0, H);
      let md = Infinity;
      for (const q of plates) md = Math.min(md, dist2(x, y, q.x, q.y, W));
      if (plates.length === 0) md = 1;
      if (md > bestD) { bestD = md; best = { x, y }; }
    }
    const ang = rng.range(0, Math.PI * 2);
    const sp = rng.range(0.3, 1);
    plates.push({ x: best!.x, y: best!.y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, continental: p < nCont,
      weight: p < nCont ? rng.range(0.85, 1.1) : rng.range(0.95, 1.25) });
  }

  // 2. assign tiles to plates (warped weighted voronoi)
  const plate = new Int16Array(N);
  const warpAmp = W * 0.07;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H;
      const wx = x + warpAmp * nWarp.fbm(u, v, 2.2, 4) + warpAmp * 0.35 * nWarp2.fbm(u, v, 6, 3);
      const wy = y + warpAmp * nWarp2.fbm(u + 0.37, v, 2.2, 4) * 0.7;
      let best = 0, bd = Infinity;
      for (let p = 0; p < total; p++) {
        const d = Math.sqrt(dist2(wx, wy, plates[p].x, plates[p].y, W)) / plates[p].weight;
        if (d < bd) { bd = d; best = p; }
      }
      plate[y * W + x] = best;
    }
  }

  // 3. boundary stress, propagated with a BFS
  const stress = new Float32Array(N);    // signed convergence at the nearest boundary
  const bType = new Uint8Array(N);       // 0 none, 1 cont-cont, 2 cont side of cont-ocean, 3 ocean side, 4 ocean-ocean
  const dist = new Float32Array(N).fill(1e9);
  const queue = new Int32Array(N);
  let qh = 0, qt = 0;
  const nb = new Int32Array(8);
  for (let i = 0; i < N; i++) {
    const pa = plates[plate[i]];
    const c = neighbors4(i, W, H, nb);
    for (let k = 0; k < c; k++) {
      const j = nb[k];
      if (plate[j] === plate[i]) continue;
      const pb = plates[plate[j]];
      let nx = pb.x - pa.x; if (nx > W / 2) nx -= W; else if (nx < -W / 2) nx += W;
      const ny = pb.y - pa.y; const nl = Math.hypot(nx, ny) || 1;
      const conv = ((pa.vx - pb.vx) * nx + (pa.vy - pb.vy) * ny) / nl;
      if (dist[i] > 0) {
        dist[i] = 0; stress[i] = conv;
        bType[i] = pa.continental && pb.continental ? 1 : pa.continental ? 2 : pb.continental ? 3 : 4;
        queue[qt++] = i;
      }
      break;
    }
  }
  while (qh < qt) {
    const i = queue[qh++];
    if (dist[i] > 24) continue;
    const c = neighbors4(i, W, H, nb);
    for (let k = 0; k < c; k++) {
      const j = nb[k];
      if (dist[j] <= dist[i] + 1 || plate[j] !== plate[i]) continue;
      dist[j] = dist[i] + 1; stress[j] = stress[i]; bType[j] = bType[i];
      queue[qt++] = j;
    }
  }

  // 4. raw elevation
  const raw = new Float32Array(N);
  const tectonic = new Float32Array(N);
  const scale = W / 256;
  for (let y = 0; y < H; y++) {
    const v = y / H;
    for (let x = 0; x < W; x++) {
      const i = y * W + x, u = x / W;
      const p = plates[plate[i]];
      let e = p.continental ? 0.4 : -0.4;
      e += 0.34 * nBase.fbm(u, v, 1.8, 5);
      e += 0.10 * nDetail.fbm(u, v, 9, 4);
      const d = dist[i] / scale, c = stress[i];
      const ridge = 0.55 + 0.45 * nRidge.ridged(u, v, 6, 4);
      let t = 0;
      if (c > 0) {
        switch (bType[i]) {
          case 1: t = c * Math.exp(-d / 5) * 0.75; e += t * ridge; break;
          case 2: t = c * Math.exp(-d / 3.5) * 0.6; e += t * ridge; break;
          case 3: t = c * Math.exp(-d / 2.2) * 0.4; e -= t * 0.6; break;
          case 4: t = c * Math.exp(-d / 2) * 0.45; e += t * ridge * 1.1; break;
        }
      } else if (c < 0) {
        const a = -c;
        if (bType[i] === 1 || bType[i] === 2) { t = a * Math.exp(-d / 3) * 0.3; e -= t * 0.6; }
        else { t = a * Math.exp(-d / 2.5) * 0.18; e += t * 0.5 * ridge; }
      }
      tectonic[i] = clamp(Math.abs(t) * 1.6);
      // polar flattening keeps the extreme rows from becoming solid land walls
      const polar = smoothstep(0.88, 1.0, Math.abs(v * 2 - 1));
      e -= polar * 0.35;
      raw[i] = e;
    }
  }

  // sea level from ocean coverage
  const sorted = Float32Array.from(raw).sort();
  const oc = clamp(s.oceanCoverage, 0.25, 0.9);
  const sea = sorted[Math.floor(oc * (N - 1))];
  const maxE = sorted[N - 1], minE = sorted[0];
  const elevation = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const e = raw[i];
    if (e >= sea) {
      const t = (e - sea) / (maxE - sea);
      elevation[i] = Math.pow(t, 1.35) * 1.05; // flatter lowlands, sharper peaks
      if (elevation[i] > 1) elevation[i] = 1;
    } else {
      elevation[i] = -Math.pow((sea - e) / (sea - minE), 0.7);
    }
  }

  // volcanic tiles: subduction arcs & ocean-ocean convergence plus a few hotspots
  const volcanic = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if ((bType[i] === 2 || bType[i] === 4) && stress[i] > 0.35 && dist[i] < 4 * scale) {
      if ((hash2(seed ^ 0x55, i) & 1023) < 40) volcanic[i] = 1;
    }
  }
  const hotspots = 2 + rng.int(0, 4);
  for (let h = 0; h < hotspots; h++) {
    const i = rng.int(0, N);
    volcanic[i] = 1;
    if (elevation[i] < 0.05) elevation[i] = 0.18 + rng.range(0, 0.2); // volcanic island
  }
  return { elevation, tectonic, volcanic, plate };
}
