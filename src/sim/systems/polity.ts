import type { Ctx } from '../context';
import type { Civ, GovType } from '../state';
import { placeName, adjectiveFrom, cityName } from '../names';
import { civColor, makeFlag } from '../identity';
import { fxOf, BASE_FX } from '../fx';
import { TECH_COUNT, TECH_INDEX, TECHS } from '../techs';
import { GOVS, eraTaxFactor } from '../government';
import { computeFx, eraOf, techScoreOf } from './technology';
import { RES_COUNT } from '../types';
import { dist } from '../grid';
import { adminCapacity } from './economy';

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
    series: { year: [], pop: [], territory: [], gdp: [], tech: [], stability: [], military: [], warheads: [] }, events: [],
    govHistory: [{ year: s.year, gov: opts.government ?? 'chiefdom' }],
    techs: new Uint8Array(TECH_COUNT), research: new Float32Array(TECH_COUNT), banned: new Uint8Array(TECH_COUNT),
    era: 0, techScore: 0, researchRate: 0, focus: '',
    religion: s.prov.religion[capital], education: 0.2, health: 0, satisfaction: 0.55, stability: 0.55, legitimacy: 0.5, warExhaustion: 0, diversity: 0,
    gdp: 0, gdpPrev: 0, gdpGrowth: 0, gdpPC: 0, sectors: [0, 0, 0, 0, 0, 0, 0, 0], agShare: 0.9, unemployment: 0.02, revenue: 0, treasury: 0,
    livingStd: 0, expectations: 0, inequality: 0.3, military: 0, milStock: 0,
    policy: { tax: 0.05, spend: { ...GOVS[opts.government ?? 'chiefdom'].spend }, migration: 'normal', trade: 'normal', lockedUntil: -1e9 },
    overlord: -1, tradeVolume: 0, tradeGain: 0, atWar: 0, colonies: 0, disasterShock: 0, crisis: 0, emissions: 0, researchBoost: 1, boostUntil: -1e9,
    warheads: 0, nuclearSince: null, xenoAccess: 0,
    fx: BASE_FX, resources: new Array(RES_COUNT).fill(0),
  };
  const parent = opts.parent !== undefined && opts.parent >= 0 ? s.civs[opts.parent] : null;
  if (parent) {
    civ.techs.set(parent.techs); civ.education = parent.education; civ.health = parent.health;
    civ.policy = { ...parent.policy, spend: { ...parent.policy.spend }, lockedUntil: -1e9 };
  } else {
    civ.techs[TECH_INDEX.agriculture] = 1;
    for (let i = 0; i < TECH_COUNT; i++) if (TECHS[i].era === 1 && rng.chance(0.4) && TECHS[i].req.every((r) => civ.techs[TECH_INDEX[r]])) civ.techs[i] = 1;
    // knowledge picked up from established neighbours before statehood
    for (const n of s.world.provinces[capital].neighbors) {
      const o = s.prov.owner[n];
      if (o < 0) continue;
      const nb = s.civs[o];
      for (let i = 0; i < TECH_COUNT; i++) if (nb.techs[i] && TECHS[i].era <= nb.era - 1 && rng.chance(0.5) && TECHS[i].req.every((r) => civ.techs[TECH_INDEX[r]])) civ.techs[i] = 1;
    }
  }
  civ.era = eraOf(civ); civ.techScore = techScoreOf(civ); civ.fx = computeFx(civ);
  civ.policy.tax = GOVS[civ.government].tax * eraTaxFactor(civ.era);
  s.civs.push(civ);
  s.prov.owner[capital] = civ.id;
  ensureCityName(ctx, capital);
  return civ;
}

/** Number of regions a state can hold before administration breaks down. */
export function adminLimit(_ctx: Ctx, civ: Civ): number { return adminCapacity(civ); }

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
    const load = civ.provinces - 0.7 * civ.colonies;
    if (load >= limit) continue;
    const room = 1 - load / limit;
    if (!ctx.rng.chance(0.04 + 0.1 * room)) continue;
    const fx = fxOf(s, civ.id);
    const cap = geo[civ.capital];
    let best = -1, bestScore = 0, from = -1;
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
        if (score > bestScore) { bestScore = score; best = n; from = p; }
      }
    }
    if (best >= 0) {
      pr.owner[best] = civ.id;
      pr.colony[best] = pr.colony[from];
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
