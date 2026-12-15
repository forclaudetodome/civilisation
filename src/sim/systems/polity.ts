import type { Ctx } from '../context';
import type { Civ, GovType } from '../state';
import { placeName, adjectiveFrom, cityName } from '../names';
import { civColor, makeFlag } from '../identity';
import { fxOf } from '../fx';
import { dist } from '../grid';

const GOV_LABEL: Record<GovType, string> = {
  tribal: 'Tribal confederation', chiefdom: 'Chiefdom', monarchy: 'Monarchy', empire: 'Empire', republic: 'Republic',
  democracy: 'Democracy', oligarchy: 'Oligarchy', theocracy: 'Theocracy', authoritarian: 'Authoritarian state',
  socialist: 'Socialist state', federation: 'Federation',
};
export const govLabel = (g: GovType) => GOV_LABEL[g];

export function ensureCityName(ctx: Ctx, p: number) {
  const s = ctx.s;
  if (s.cityNames[p]) return;
  const c = s.prov.culture[p];
  if (c < 0) return;
  s.cityNames[p] = cityName(s.cultures[c].language, ctx.rng);
}

export function createCiv(ctx: Ctx, capital: number, opts: { government?: GovType; parent?: number; culture?: number } = {}): Civ {
  const s = ctx.s, rng = ctx.rng;
  const culture = opts.culture ?? s.prov.culture[capital];
  const lang = s.cultures[culture].language;
  const pn = placeName(lang, rng);
  let name = pn.name;
  // avoid duplicate names among living civs
  for (let k = 0; k < 5 && s.civs.some((c) => c.alive && c.name === name); k++) name = placeName(lang, rng).name;
  const color = civColor(s.civs.length, rng);
  const civ: Civ = {
    id: s.civs.length, name, adjective: adjectiveFrom(lang, pn.root, rng), color, flag: makeFlag(rng, color),
    culture, founded: s.year, alive: true, died: null, capital, government: opts.government ?? 'chiefdom', govSince: s.year,
    parent: opts.parent ?? -1, pop: 0, provinces: 0, area: 0, urban: 0, peakPop: 0, peakProvinces: 0,
    series: { year: [], pop: [], territory: [] }, events: [],
  };
  s.civs.push(civ);
  s.prov.owner[capital] = civ.id;
  ensureCityName(ctx, capital);
  return civ;
}

/** Number of regions a state can hold before administration breaks down. */
export function adminLimit(ctx: Ctx, civ: Civ): number {
  const fx = fxOf(ctx.s, civ.id);
  return fx.admin * (1 + 0.35 * Math.log10(1 + civ.pop / 50000));
}

/**
 * PEACEFUL EXPANSION. States absorb adjacent unclaimed regions (tribal peoples or empty land)
 * while below their administrative limit. Targets are scored by population, carrying capacity,
 * shared culture and distance from the capital; overseas targets need sufficient navigation.
 */
export function expansionSystem(ctx: Ctx) {
  const s = ctx.s, pr = s.prov, geo = s.world.provinces, W = s.world.W;
  for (const civ of s.civs) {
    if (!civ.alive) continue;
    const limit = adminLimit(ctx, civ);
    if (civ.provinces >= limit) continue;
    const room = 1 - civ.provinces / limit;
    if (!ctx.rng.chance(0.04 + 0.1 * room)) continue;
    const fx = fxOf(s, civ.id);
    const cap = geo[civ.capital];
    let best = -1, bestScore = 0;
    const seen = new Set<number>();
    for (let p = 0; p < pr.owner.length; p++) {
      if (pr.owner[p] !== civ.id) continue;
      const g = geo[p];
      const cands: number[] = [...g.neighbors];
      for (let k = 0; k < g.seaLinks.length; k++) if (g.seaDist[k] <= fx.navRange) cands.push(g.seaLinks[k]);
      for (const n of cands) {
        if (pr.owner[n] >= 0 || seen.has(n)) continue;
        seen.add(n);
        if (pr.capacity[n] < 500 && pr.pop[n] < 100) continue;
        const d = dist(geo[n].cx, geo[n].cy, cap.cx, cap.cy, W) / fx.transport;
        const kin = pr.culture[n] === civ.culture ? 1.6 : pr.culture[n] < 0 ? 1.2 : 1;
        // well-organised farming tribes resist absorption more than foragers
        const resist = 1 + pr.farming[n] * Math.min(3, pr.pop[n] / 20000);
        const score = (pr.capacity[n] * 0.02 + pr.pop[n] + 200) * kin / (resist * (4 + d * d * 0.05));
        if (score > bestScore) { bestScore = score; best = n; }
      }
    }
    if (best >= 0) {
      pr.owner[best] = civ.id;
      if (pr.culture[best] < 0) pr.culture[best] = civ.culture;
      if (pr.pop[best] > 2000) ensureCityName(ctx, best);
    }
  }
}

/** Keep capitals valid, mark dead states, record milestones. */
export function polityMaintenance(ctx: Ctx) {
  const s = ctx.s, pr = s.prov;
  for (const civ of s.civs) {
    if (!civ.alive) continue;
    if (civ.provinces === 0) {
      civ.alive = false; civ.died = s.year;
      ctx.emit('civ', 3, `${civ.name} disappears`, `${civ.name} no longer controls any territory, ${s.year - civ.founded} years after its foundation.`, [civ.id]);
      continue;
    }
    if (pr.owner[civ.capital] !== civ.id) {
      let best = -1, bp = -1;
      for (let p = 0; p < pr.owner.length; p++) if (pr.owner[p] === civ.id && pr.pop[p] > bp) { bp = pr.pop[p]; best = p; }
      if (best >= 0) {
        civ.capital = best; ensureCityName(ctx, best);
        ctx.emit('politics', 1, `New capital for ${civ.name}`, `${civ.name} moves its capital to ${s.cityNames[best] || 'a new seat'}.`, [civ.id], best);
      }
    }
  }
}
