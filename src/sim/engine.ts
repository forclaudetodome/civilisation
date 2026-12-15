import { Ctx } from './context';
import type { SimEvent, SimState } from './state';
import { demographySystem } from './systems/demography';
import { migrationSystem } from './systems/migration';
import { societySystem } from './systems/society';
import { expansionSystem, polityMaintenance } from './systems/polity';
import { cultureDivergence, assimilation } from './systems/culture';
import { statsSystem, snapshotOwners } from './systems/stats';
import { crisisSystem, economySystem } from './systems/economy';
import { technologySystem } from './systems/technology';
import { religionSystem } from './systems/religion';
import { politicsSystem } from './systems/politics';
import { diplomacySystem, tradeSystem } from './systems/relations';
import { warDeclarations, warSystem } from './systems/war';
import { colonisationSystem, fragmentationSystem } from './systems/fragmentation';
import { nuclearSystem } from './systems/nuclear';
import { artefactSystem } from './systems/shocks';
import { climateSystem, disasterSystem, environmentSystem, epidemicSystem } from './systems/environment';

export const SNAPSHOT_EVERY = 10;
export const SERIES_EVERY = 5;

/**
 * Advance the world by one year. Systems run in a fixed order and communicate only through
 * the shared state, so a run is a pure function of (initial state, interventions).
 */
export function stepYear(s: SimState): SimEvent[] {
  const ctx = new Ctx(s);
  s.year++;
  climateSystem(ctx);
  disasterSystem(ctx);
  epidemicSystem(ctx);
  demographySystem(ctx);
  migrationSystem(ctx);
  societySystem(ctx);
  expansionSystem(ctx);
  colonisationSystem(ctx);
  statsSystem(ctx, false);
  crisisSystem(ctx);
  economySystem(ctx);
  artefactSystem(ctx);
  technologySystem(ctx);
  tradeSystem(ctx);
  diplomacySystem(ctx);
  religionSystem(ctx);
  politicsSystem(ctx);
  warDeclarations(ctx);
  warSystem(ctx);
  nuclearSystem(ctx);
  fragmentationSystem(ctx);
  environmentSystem(ctx);
  if (s.year % 10 === 0) { cultureDivergence(ctx); assimilation(ctx); }
  statsSystem(ctx, s.year % SERIES_EVERY === 0);
  polityMaintenance(ctx);
  if (s.year % SNAPSHOT_EVERY === 0) snapshotOwners(ctx);
  ctx.finish();
  return ctx.newEvents;
}
