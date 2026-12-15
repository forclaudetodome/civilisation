import type { Ctx } from '../context';
import { farmCapacity, forageCapacity } from './demography';
import { BASE_FX } from '../fx';
import { createCiv, ensureCityName } from './polity';
import type { SimState } from '../state';

/** How well a region suits early agriculture (0..1): fertile land, domesticable range, workable climate. */
export function farmingSuitability(s: SimState, p: number): number {
  const g = s.world.provinces[p];
  const ratio = farmCapacity(g, BASE_FX) / Math.max(1, forageCapacity(g));
  const fert = Math.min(1, g.arable / g.tileCount * 2.2);
  const climate = g.temp < 2 ? 0 : g.temp < 8 ? (g.temp - 2) / 6 : 1;
  return Math.max(0, Math.min(1, fert * climate * Math.min(1, Math.log(Math.max(1, ratio)) / 3.5)));
}

/**
 * AGRICULTURE & SETTLEMENT.
 * - Invention: foraging regions near their carrying capacity, with fertile land and a workable
 *   climate, may independently domesticate crops (hazard ≈ 8e-6·suit²·pressure per year), so
 *   agriculture appears at different times in several places.
 * - Diffusion: adoption grows logistically and spreads to neighbours in proportion to their
 *   adoption and the receiving region's suitability (plus demic diffusion via migration).
 * - Settlement: farming regions above ~3,000 people found permanent named settlements.
 * - Emergence: densely settled farming regions outside any state may consolidate into a
 *   chiefdom, which becomes a civilisation that claims kindred neighbouring regions.
 */
export function societySystem(ctx: Ctx) {
  const s = ctx.s, pr = s.prov, geo = s.world.provinces;
  const P = geo.length;
  const next = pr.farming.slice();
  for (let p = 0; p < P; p++) {
    if (pr.pop[p] <= 0) continue;
    const f = pr.farming[p];
    const suit = farmingSuitability(s, p);
    if (f < 0.01) {
      if (suit <= 0.05) continue;
      const pressure = Math.min(1.2, pr.pop[p] / Math.max(1, forageCapacity(geo[p])));
      const hazard = 8e-6 * suit * suit * pressure * Math.min(1, pr.pop[p] / 1500);
      if (ctx.rng.chance(hazard)) {
        next[p] = 0.05;
        const first = !s.events.some((e) => e.title.startsWith('Agriculture'));
        const cul = pr.culture[p] >= 0 ? s.cultures[pr.culture[p]].name : 'local';
        ctx.emit('tech', first ? 3 : 2, first ? 'Agriculture is invented' : 'Agriculture arises independently',
          `${cul} foragers begin cultivating crops and herding animals. Farming can support far denser populations than foraging.`, [], p);
      }
      continue;
    }
    // logistic local adoption + diffusion to neighbours
    let df = 0.012 * f * (1 - f) * (0.3 + suit);
    const g = geo[p];
    let tot = 0;
    for (const b of g.borderLen) tot += b;
    for (let k = 0; k < g.neighbors.length; k++) {
      const n = g.neighbors[k];
      if (pr.pop[n] <= 0) continue;
      const sn = farmingSuitability(s, n);
      const add = 0.0012 * f * (g.borderLen[k] / tot) * sn * (1 - pr.farming[n]);
      next[n] = Math.min(1, next[n] + add);
    }
    if (suit < 0.05) df = -0.002 * f; // agriculture recedes where it can't work
    next[p] = Math.max(0, Math.min(1, next[p] + df));
  }
  pr.farming.set(next);

  for (let p = 0; p < P; p++) {
    const pop = pr.pop[p];
    if (pop <= 0) continue;
    // permanent settlements
    if (pr.settled[p] === -2147483648 && pr.farming[p] > 0.5 && pop > 3000) {
      pr.settled[p] = s.year;
      ensureCityName(ctx, p);
    }
    // settled improvement (fields, paths, irrigation) accumulates slowly
    pr.infra[p] = Math.min(1, pr.infra[p] + 0.0006 * pr.farming[p] * Math.min(1, pop / 20000) - 0.0003 * pr.infra[p]);
    // state formation
    if (pr.owner[p] >= 0 || pr.farming[p] < 0.6 || pop < 15000 || pr.culture[p] < 0) continue;
    if (!ctx.rng.chance(0.004 * Math.sqrt(pop / 15000))) continue;
    const civ = createCiv(ctx, p, { government: pop > 60000 ? 'chiefdom' : 'tribal' });
    let claimed = 1;
    const want = 1 + ctx.rng.int(0, 4);
    for (const n of geo[p].neighbors) {
      if (claimed > want) break;
      if (pr.owner[n] < 0 && pr.culture[n] === pr.culture[p] && pr.farming[n] > 0.3 && pr.pop[n] > 2000) { pr.owner[n] = civ.id; claimed++; }
    }
    const cul = s.cultures[civ.culture];
    ctx.emit('civ', 3, `${civ.name} emerges`,
      `The ${cul.name} farmers around ${s.cityNames[p]} unite under a ${civ.government === 'tribal' ? 'tribal council' : 'paramount chief'}, founding ${civ.name}.`, [civ.id], p);
  }
}
