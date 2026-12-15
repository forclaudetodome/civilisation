import type { WorldSettings, ScenarioId } from './types';
import { baseState, type SimState } from './state';
import { Ctx } from './context';
import { forageCapacity } from './systems/demography';
import { newCulture } from './systems/culture';
import { farmingSuitability } from './systems/society';
import { dist2 } from './grid';
import { statsSystem, snapshotOwners } from './systems/stats';
import { Rng, hash2 } from './rng';

export interface ScenarioInfo { id: ScenarioId; name: string; blurb: string; startYear: number; available: boolean; }
export const SCENARIOS: ScenarioInfo[] = [
  { id: 'untouched', name: 'Untouched world', blurb: 'A handful of forager bands on an empty planet. Agriculture, settlement and states must all emerge.', startYear: -12000, available: true },
  { id: 'dawn', name: 'Dawn of civilisation', blurb: 'Foragers across the habitable world, with farming already taking hold in a few fertile cores.', startYear: -5000, available: true },
];

/** Pick k well-separated provinces by best-candidate sampling, weighted by a score. */
function spreadPick(s: SimState, rng: Rng, k: number, score: (p: number) => number): number[] {
  const geo = s.world.provinces, W = s.world.W;
  const cands = geo.map((g) => g.id).filter((p) => score(p) > 0);
  const out: number[] = [];
  for (let i = 0; i < k && cands.length; i++) {
    let best = -1, bs = -1;
    for (let t = 0; t < 40; t++) {
      const p = cands[rng.int(0, cands.length)];
      let md = 1e9;
      for (const q of out) md = Math.min(md, dist2(geo[p].cx, geo[p].cy, geo[q].cx, geo[q].cy, W));
      const sc = (out.length ? Math.sqrt(md) : 1) * (0.5 + score(p));
      if (sc > bs) { bs = sc; best = p; }
    }
    if (best >= 0 && !out.includes(best)) out.push(best);
  }
  return out;
}

export function createScenario(settings: WorldSettings): SimState {
  const s = baseState(settings);
  s.rng = new Rng(hash2(s.world.seedNum, 0xc1f)).getState();
  const ctx = new Ctx(s);
  const info = SCENARIOS.find((x) => x.id === settings.scenario) ?? SCENARIOS[0];
  s.year = s.startYear = info.startYear;
  const pr = s.prov, geo = s.world.provinces;
  const habitable = (p: number) => geo[p].temp > -8 && forageCapacity(geo[p]) > 1500;

  if (settings.scenario === 'untouched') {
    const origins = spreadPick(s, ctx.rng, Math.max(1, settings.initialPopulations), (p) => (habitable(p) ? geo[p].arable / geo[p].tileCount + 0.2 : 0));
    for (const p of origins) {
      const c = newCulture(ctx, p, -1);
      pr.pop[p] = forageCapacity(geo[p]) * 0.6 * settings.populationScale;
      pr.culture[p] = c.id;
    }
  } else {
    // Dawn: foragers everywhere habitable, cultures in broad regional clusters, farming cores
    const nCult = Math.max(6, Math.round(geo.length / 45));
    const centres = spreadPick(s, ctx.rng, nCult, (p) => (habitable(p) ? 1 : 0));
    const cultOf = centres.map((p) => newCulture(ctx, p, -1).id);
    for (let p = 0; p < geo.length; p++) {
      if (!habitable(p)) continue;
      let best = 0, bd = Infinity;
      centres.forEach((c, i) => {
        const d = dist2(geo[p].cx, geo[p].cy, geo[c].cx, geo[c].cy, s.world.W) * (geo[p].continent === geo[c].continent ? 1 : 4);
        if (d < bd) { bd = d; best = i; }
      });
      pr.culture[p] = cultOf[best];
      pr.pop[p] = forageCapacity(geo[p]) * 0.75 * settings.populationScale;
    }
    const cores = spreadPick(s, ctx.rng, Math.max(1, settings.initialPopulations), (p) => {
      const suit = farmingSuitability(s, p);
      return suit > 0.35 && geo[p].freshWater >= 1 ? suit : 0;
    });
    for (const p of cores) {
      pr.farming[p] = 0.75;
      pr.pop[p] *= 6 * settings.populationScale;
      for (const n of geo[p].neighbors) if (pr.pop[n] > 0) { pr.farming[n] = Math.max(pr.farming[n], 0.3); pr.pop[n] *= 2; }
    }
    ctx.emit('tech', 2, 'Farming communities', `Agriculture is practised in ${cores.length} fertile cores around the world.`, []);
  }
  statsSystem(ctx, true);
  snapshotOwners(ctx);
  ctx.emit('civ', 2, 'The simulation begins', `${info.name}: ${info.blurb}`);
  ctx.finish();
  return s;
}
