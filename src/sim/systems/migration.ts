import type { Ctx } from '../context';
import { fxOf, FORAGER_FX } from '../fx';

/**
 * MIGRATION. People move from less to more attractive neighbouring regions:
 *   A = ln(max(0.2, food per capita)) + 0.35·ln((capacity + 1)/(pop + 1)), clipped to [−2, 2.5]
 * Flow i→j = 1% · pop_i · min(1, A_j − A_i) · (border share), capped by j's spare capacity.
 * Short sea crossings are possible within the navigation range of the source society
 * (≈2 tiles for rafts), with lower intensity. Migrants carry their culture and farming
 * practices (demic diffusion); a region whose newcomers outnumber residents adopts their culture.
 */
export function migrationSystem(ctx: Ctx) {
  const s = ctx.s, pr = s.prov, geo = s.world.provinces;
  const P = geo.length;
  const attr = new Float32Array(P);
  for (let p = 0; p < P; p++) {
    const fpc = pr.foodPC[p];
    const a = Math.log(Math.max(0.2, pr.pop[p] > 0 ? fpc : 1.2)) + 0.35 * Math.log((pr.capacity[p] + 1) / (pr.pop[p] + 1)) - pr.devastation[p] * 1.5 - pr.fallout[p] * 3;
    attr[p] = Math.max(-2, Math.min(2.5, a));
  }
  const delta = new Float64Array(P);
  const farmIn = new Float64Array(P);
  const bestCult = new Int16Array(P).fill(-1);
  const bestFlow = new Float64Array(P);
  const rng = ctx.rng;
  const consider = (i: number, j: number, share: number) => {
    const d = attr[j] - attr[i];
    if (d <= 0.05) return;
    const spare = pr.capacity[j] - pr.pop[j] - delta[j];
    if (spare <= 0) return;
    const oi = pr.owner[i], oj = pr.owner[j];
    if (oj >= 0 && oi !== oj) {
      const pol = s.civs[oj].policy.migration;
      share *= pol === 'open' ? 1 : pol === 'normal' ? 0.5 : 0.12;
    }
    let m = 0.01 * pr.pop[i] * Math.min(1, d) * share;
    m = Math.min(m, spare * 0.25, pr.pop[i] * 0.05);
    if (pr.pop[j] + delta[j] < 1) {
      // pioneer bands: an empty region is settled by a band of ~25–80 people at a time
      if (pr.pop[i] < 300 || !rng.chance(0.06 * Math.min(1, share * 4))) return;
      m = Math.min(pr.pop[i] * 0.08, 25 + rng.next() * 55);
    }
    if (m < 1) return;
    delta[i] -= m; delta[j] += m;
    farmIn[j] += m * pr.farming[i];
    if (m > bestFlow[j]) { bestFlow[j] = m; bestCult[j] = pr.culture[i]; }
  };
  for (let i = 0; i < P; i++) {
    if (pr.pop[i] < 200) continue;
    const g = geo[i];
    let tot = 0;
    for (const b of g.borderLen) tot += b;
    for (let k = 0; k < g.neighbors.length; k++) consider(i, g.neighbors[k], g.borderLen[k] / Math.max(1, tot));
    if (g.seaLinks.length) {
      const nav = pr.owner[i] >= 0 ? fxOf(s, pr.owner[i]).navRange : FORAGER_FX.navRange * (pr.farming[i] > 0.5 ? 1.5 : 1);
      for (let k = 0; k < g.seaLinks.length; k++) {
        const dist = g.seaDist[k];
        if (dist <= nav) consider(i, g.seaLinks[k], 0.15 / dist);
      }
    }
  }
  for (let p = 0; p < P; p++) {
    if (delta[p] === 0) { pr.migration[p] = 0; continue; }
    const before = pr.pop[p];
    if (delta[p] > 0) {
      pr.farming[p] = Math.min(1, (pr.farming[p] * before + farmIn[p]) / (before + delta[p]));
      if (bestCult[p] >= 0 && (pr.culture[p] < 0 || bestFlow[p] > before * 0.5)) pr.culture[p] = bestCult[p];
    }
    pr.pop[p] = Math.max(0, before + delta[p]);
    pr.migration[p] = delta[p];
  }
}
