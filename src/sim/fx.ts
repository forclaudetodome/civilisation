import type { SimState } from './state';

/**
 * Aggregated effects of a society's technology & institutions, consumed by every system.
 * Phase 2 uses the baseline; the technology system (Phase 3) derives these from known techs.
 */
export interface Fx {
  farmYield: number;     // multiplier on agricultural carrying capacity
  foodPerWorker: number; // people fed per agricultural worker
  health: number;        // 0..1 health index contribution (medicine, sanitation)
  sanitation: number;    // 0..1 reduces urban disease
  urbanCap: number;      // max sustainable urban share
  admin: number;         // administrative reach (regions governable)
  navRange: number;      // max sea crossing in tiles
  transport: number;     // reduces distance costs (≥1)
  military: number;      // quality multiplier
  research: number;      // research multiplier
  fishing: number;       // fisheries multiplier
  productivity: number;  // labour productivity multiplier outside agriculture
  mining: number;
  manufacturing: number;
  literacy: number;      // ceiling on mean years of schooling
  birthControl: number;  // 0..1
  pollution: number;     // environmental impact per unit output
  energyTier: number;    // 0 muscle, 1 water/wind, 2 coal, 3 oil/electric, 4 nuclear/renewable, 5 fusion
  reach: number;         // weapons delivery: 0 none, 1 bombers (regional), 2 missiles (global)
  interception: number;  // 0..0.85 share of incoming warheads destroyed
  geoengineering: number;// 0..1 ability to draw down CO₂ and offset warming
  foodResilience: number;// 0..0.8 share of food independent of sunlight and weather
  deflection: number;    // 1 = can deflect asteroids and comets
}

export const BASE_FX: Fx = {
  farmYield: 1, foodPerWorker: 3.6, health: 0.1, sanitation: 0, urbanCap: 0.12, admin: 6, navRange: 2,
  transport: 1, military: 1, research: 1, fishing: 1, productivity: 1, mining: 1, manufacturing: 1, literacy: 0.5,
  birthControl: 0, pollution: 0.05, energyTier: 0, reach: 0, interception: 0, geoengineering: 0, foodResilience: 0, deflection: 0,
};
export const FORAGER_FX: Fx = { ...BASE_FX, foodPerWorker: 3.3, urbanCap: 0.0, admin: 1 };

/** Overridable hook so later systems can supply per-civ effects without circular imports. */
export function fxOf(s: SimState, civ: number): Fx { return civ < 0 ? BASE_FX : s.civs[civ].fx; }
