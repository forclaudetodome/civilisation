import type { Ctx } from '../context';
import { fxOf, FORAGER_FX, type Fx } from '../fx';
import type { SimState } from '../state';
import type { ProvinceGeo } from '../types';

/**
 * FOOD & DEMOGRAPHY (per region, yearly)
 *
 * Carrying capacity blends a foraging capacity and a farming capacity by the region's
 * agricultural adoption f:  K = (1−f)·K_forage + f·K_farm, scaled by climate, drought,
 * degradation and war damage.
 *
 * Food output has diminishing returns to labour: F = K·(1 − e^(−x)),  x = L_ag·φ / K,
 * where φ is food produced per agricultural worker (technology). Societies allocate just
 * enough workers to meet demand (pop × 1.0); near capacity this requires almost everyone,
 * far below capacity very few, so the agricultural labour share falls as productivity rises.
 *
 * Births fall with hunger; deaths rise sharply with famine, urban crowding (without sanitation)
 * and devastation. Life expectancy comes from a health index; the crude death rate scales
 * with the birth rate as a proxy for age structure.
 */
export const FORAGE_PER_UNIT = 900;
export const FARM_PER_UNIT = 30000;
export const FISH_PER_UNIT = 3500;
export const BASE_BIRTH = 0.045;

export function forageCapacity(g: ProvinceGeo, fx: Fx = FORAGER_FX): number {
  return (g.capMul ?? 1) * FORAGE_PER_UNIT * (g.arable * 0.55 + g.forest * g.tileCount * 0.2 + g.livestock * 0.25 + g.fish * 0.35 * fx.fishing + g.tileCount * 0.04);
}
export function farmCapacity(g: ProvinceGeo, fx: Fx): number {
  return (g.capMul ?? 1) * (FARM_PER_UNIT * fx.farmYield * (g.arable * (0.7 + 0.3 * g.freshWater) + g.livestock * 0.12) + FISH_PER_UNIT * g.fish * fx.fishing);
}

/** Environmental multiplier on capacity (hook for climate/disasters). */
export function envFactor(s: SimState, p: number): number {
  const pr = s.prov;
  let m = 1;
  if (pr.droughtYears[p] > 0) m *= 0.6;
  m *= 1 - pr.degradation[p] * 0.6;
  m *= 1 - pr.devastation[p] * 0.5;
  // food systems that do not depend on the weather (synthetic food, orbital farms) soften climate shocks
  const y = pr.climateYield[p], own = pr.owner[p];
  const res = own >= 0 ? s.civs[own].fx.foodResilience : 0;
  m *= y < 1 ? y + (1 - y) * res : y;
  m *= 1 - 0.8 * pr.fallout[p];
  return Math.max(0.05, m);
}

export function lifeExpectancy(health: number): number { return 20 + 65 * Math.max(0, Math.min(1, health)); }

export function demographySystem(ctx: Ctx) {
  const s = ctx.s, pr = s.prov, geo = s.world.provinces;
  const P = geo.length;
  // pass 1: capacity & food per capita
  const civFood = new Map<number, { food: number; pop: number }>();
  for (let p = 0; p < P; p++) {
    const g = geo[p];
    const own = pr.owner[p];
    const fx = fxOf(s, own);
    const f = pr.farming[p];
    const cap = ((1 - f) * forageCapacity(g, fx) + f * farmCapacity(g, fx)) * envFactor(s, p);
    pr.capacity[p] = cap;
    const pop = pr.pop[p];
    if (pop <= 0) { pr.foodPC[p] = 1; pr.agShare[p] = 0; continue; }
    const workers = pop * 0.55;
    const phi = FORAGER_FX.foodPerWorker * (1 - f) + fx.foodPerWorker * f;
    // states withdraw part of the workforce from farming (rulers, soldiers, priests, artisans, townspeople)
    const maxAg = own >= 0 ? 1 - Math.min(0.4, 0.04 + s.civs[own].policy.tax * 0.6 + fx.urbanCap * 0.5) : 0.97;
    const demand = pop;
    let lag: number, food: number;
    if (demand < cap * 0.98) {
      const x = -Math.log(1 - demand / cap);
      lag = (x * cap) / phi;
      if (lag <= workers * maxAg) food = demand;
      else { lag = workers * maxAg; food = cap * (1 - Math.exp(-lag * phi / cap)); }
    } else {
      lag = workers * maxAg;
      food = cap * (1 - Math.exp(-lag * phi / cap));
    }
    pr.agShare[p] = Math.min(1, lag / workers);
    pr.foodPC[p] = food / pop;
    if (own >= 0) {
      let c = civFood.get(own);
      if (!c) civFood.set(own, (c = { food: 0, pop: 0 }));
      c.food += food; c.pop += pop;
    }
  }
  // pass 2: redistribution inside states, then vital rates
  for (let p = 0; p < P; p++) {
    const pop = pr.pop[p];
    if (pop <= 0) { pr.births[p] = 0; pr.deaths[p] = 0; continue; }
    const own = pr.owner[p];
    const fx = fxOf(s, own);
    let fpc = pr.foodPC[p];
    if (own >= 0) {
      const c = civFood.get(own)!;
      const avg = c.food / c.pop;
      fpc += (avg - fpc) * Math.min(0.6, 0.2 + pr.infra[p] * 0.5);
      pr.foodPC[p] = fpc;
    }
    const b = BASE_BIRTH * birthTransition(s, p) * Math.min(1.05, Math.max(0.4, 0.55 + 0.45 * fpc)) * crowding(s, p);
    const le = lifeExpectancy(fx.health);
    const base = (1 / le) * (0.55 + 0.45 * Math.min(1, b / BASE_BIRTH));
    const famine = 0.25 * Math.pow(Math.max(0, 1 - fpc), 1.5);
    const urbanDisease = 0.012 * pr.urban[p] * (1 - fx.sanitation) * (1 - 0.7 * Math.min(1, Math.max(0, fx.health - 0.3) / 0.5));
    const d = base + famine + urbanDisease + pr.devastation[p] * 0.02 + pr.pollution[p] * 0.0015 + pr.fallout[p] * 0.03;
    pr.births[p] = b; pr.deaths[p] = d;
    let np = pop * (1 + b - d);
    if (np < 10) np = 0;
    pr.pop[p] = np;
    if (np === 0) { pr.culture[p] = pr.owner[p] >= 0 ? pr.culture[p] : -1; pr.urban[p] = 0; }
    // urbanisation follows the non-agricultural labour share, limited by technology
    const nonAg = 1 - pr.agShare[p];
    const target = Math.min(fx.urbanCap, nonAg * 0.85) * pr.farming[p];
    pr.urban[p] += (target - pr.urban[p]) * 0.03;
    // devastation heals slowly
    if (pr.devastation[p] > 0) pr.devastation[p] = Math.max(0, pr.devastation[p] - 0.04);
    if (pr.droughtYears[p] > 0) pr.droughtYears[p]--;
  }
}

/**
 * Crowding: in societies that have been through the demographic transition, fertility falls further as a
 * region fills up (housing, cost of raising children), from 70% of carrying capacity down to a quarter of
 * the transitioned rate at capacity. Pre-transition societies are limited by food alone.
 */
function crowding(s: SimState, p: number) {
  const o = s.prov.owner[p];
  if (o < 0) return 1;
  const cap = s.prov.capacity[p];
  if (cap <= 0) return 1;
  const t = transitionLevel(s, p);
  const fill = Math.max(0, Math.min(1, (s.prov.pop[p] / cap - 0.7) / 0.3));
  return 1 - 0.75 * t * fill;
}

/**
 * Demographic transition: fertility falls as schooling, urbanisation, wealth and contraception spread
 * (down to ~28% of the traditional level, i.e. ≈1.3% crude birth rate).
 */
function birthTransition(s: SimState, p: number) {
  return 1 - 0.7 * transitionLevel(s, p);
}
function transitionLevel(s: SimState, p: number) {
  const o = s.prov.owner[p];
  if (o < 0) return 0;
  const c = s.civs[o];
  const wealth = Math.max(0, Math.min(1, Math.log10(Math.max(1, c.gdpPC) / 600) / 1.8));
  return Math.min(1, 0.35 * Math.min(1, c.education / 8) + 0.3 * Math.min(1, s.prov.urban[p] / 0.6) + 0.35 * wealth + 0.6 * c.fx.birthControl);
}
