import type { WorldSettings, ScenarioId } from './types';
import { ERAS } from './types';
import { baseState, type SimState } from './state';
import { Ctx } from './context';
import { forageCapacity } from './systems/demography';
import { newCulture } from './systems/culture';
import { farmingSuitability } from './systems/society';
import { dist2 } from './grid';
import { statsSystem, snapshotOwners } from './systems/stats';
import { Rng, hash2 } from './rng';
import { createCiv } from './systems/polity';
import { grantEra } from './systems/technology';
import { stepYear } from './engine';
import { farmCapacity } from './systems/demography';
import { GOVS, eraTaxFactor } from './government';
import { emptyWorldSeries, emptyNuclear, type GovType, type Religion } from './state';
import { placeName, word } from './names';
import { civColor } from './identity';
import { KSTAR_EXPORT, BASE_Y, ENERGY_MULT } from './systems/economy';

export interface ScenarioInfo { id: ScenarioId; name: string; blurb: string; startYear: number; available: boolean; }
export const SCENARIOS: ScenarioInfo[] = [
  { id: 'untouched', name: 'Untouched world', blurb: 'A handful of forager bands on an empty planet. Agriculture, settlement and states must all emerge.', startYear: -12000, available: true },
  { id: 'dawn', name: 'Dawn of civilisation', blurb: 'Foragers across the habitable world, with farming already taking hold in a few fertile cores.', startYear: -5000, available: true },
  { id: 'ancient', name: 'Established ancient world', blurb: 'Bronze and Iron Age states with early governments, writing and trade, surrounded by tribal lands.', startYear: -1500, available: true },
  { id: 'medieval', name: 'Medieval world', blurb: 'Kingdoms, empires, faiths and merchant republics cover the most fertile lands.', startYear: 900, available: true },
  { id: 'industrial', name: 'Industrial world', blurb: 'Nations cover the land; some have industrialised, others are still agrarian.', startYear: 1820, available: true },
  { id: 'modern', name: 'Modern world', blurb: 'Industrialised states, mass politics and complex rivalries.', startYear: 1960, available: true },
  { id: 'custom', name: 'Custom', blurb: 'Choose the starting era and the number of civilisations yourself.', startYear: 0, available: true },
  // Real Earth is offered separately in the new-world dialog (see earth/scenario.ts)
  { id: 'earth', name: 'Real Earth', blurb: 'The real planet, with the states, peoples and faiths of a chosen moment in history.', startYear: 2025, available: false },
];

/** Start year for each era (used by the custom scenario). */
export const ERA_START_YEAR = [-12000, -6000, -3000, -1200, -500, 700, 1400, 1600, 1820, 1910, 1970, 2060];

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
  } else if (settings.scenario !== 'dawn') {
    const era = settings.scenario === 'ancient' ? 3 : settings.scenario === 'medieval' ? 5 : settings.scenario === 'industrial' ? 8 : settings.scenario === 'modern' ? 9 : Math.max(1, Math.min(11, settings.startEra));
    if (settings.scenario === 'custom') s.year = s.startYear = ERA_START_YEAR[era];
    populateForagers(ctx, settings, habitable);
    seedCivilisations(ctx, settings, era);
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
  settleStart(ctx, settings.scenario === 'modern' ? 317 : settings.scenario === 'industrial' ? 284 : 0);
  announceStart(ctx, info.name, info.blurb);
  ctx.finish();
  return s;
}

/**
 * Let economies, populations and institutions settle for 25 years before the first visible year,
 * then clear the record of that warm-up. `co2Start` is the atmospheric CO2 at the start date
 * (from fossil fuels burnt before the record begins), or 0 to keep the pre-industrial level.
 * `beforeReset` runs after the warm-up and before the record is cleared.
 */
export function settleStart(ctx: Ctx, co2Start: number, beforeReset?: () => void) {
  const s = ctx.s;
  if (!s.civs.length) return;
  ctx.finish();
  const y0 = s.year;
  for (let k = 0; k < 25; k++) stepYear(s);
  s.year = y0;
  beforeReset?.();
  s.events = []; s.nextEventId = 1;
  for (const c of s.civs) { c.events = []; c.series = { year: [], pop: [], territory: [], gdp: [], tech: [], stability: [], military: [], warheads: [] }; c.founded = Math.min(c.founded, y0); c.govHistory = [{ year: y0, gov: c.government }]; c.govSince = y0 - 30; }
  s.series = emptyWorldSeries();
  s.disasters = []; s.epidemics = []; s.prov.infected.fill(-1); s.interventions = [];
  s.ownerSnapshots = [];
  s.treaties = []; s.strikes = []; s.nuclear = emptyNuclear(); s.prov.fallout.fill(0); s.climate.soot = 0; s.climate.winter = 0;
  for (const c of s.civs) if (c.nuclearSince !== null) c.nuclearSince = y0;
  // wars, alliances and battles of the warm-up are not part of the record
  s.wars = []; s.battles = []; s.relations = {}; s.prov.controller.fill(-1);
  for (const c of s.civs) { c.atWar = 0; c.warExhaustion = 0; c.overlord = -1; c.crisis = 0; }
  if (co2Start && s.climate.co2 < co2Start) { s.climate.co2 = co2Start; s.climate.forced = 0.6 * 3 * Math.log2(co2Start / 280); }
  ctx.rng = new Rng(s.rng);
}

/** Record the opening events: the start itself and every state that exists at the start. */
export function announceStart(ctx: Ctx, name: string, blurb: string) {
  const s = ctx.s;
  statsSystem(ctx, true);
  snapshotOwners(ctx);
  ctx.emit('civ', 2, 'The simulation begins', `${name}: ${blurb}`);
  for (const c of s.civs) if (c.alive) {
    const cap = s.cityNames[c.capital];
    ctx.emit('civ', 1, `${c.name} at the start of the record`, `${c.name} is a ${GOVS[c.government].label.toLowerCase()} of ${Math.round(c.pop).toLocaleString('en-GB')} people${cap ? ` ruled from ${cap}` : ''}, in the ${ERAS[c.era]}.`, [c.id], c.capital);
  }
}

function populateForagers(ctx: Ctx, settings: WorldSettings, habitable: (p: number) => boolean) {
  const s = ctx.s, pr = s.prov, geo = s.world.provinces;
  const nCult = Math.max(8, Math.round(geo.length / 40));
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
    const suit = farmingSuitability(s, p);
    if (suit > 0.2) { pr.farming[p] = 0.6; pr.pop[p] = farmCapacity(geo[p], { ...BASE_FX_LOCAL }) * 0.3 * settings.populationScale; }
  }
}
const BASE_FX_LOCAL = { farmYield: 1, foodPerWorker: 3.6, health: 0.1, sanitation: 0, urbanCap: 0.12, admin: 6, navRange: 2, transport: 1, military: 1, research: 1, fishing: 1, productivity: 1, mining: 1, manufacturing: 1, literacy: 0.5, birthControl: 0, pollution: 0.05, energyTier: 0, reach: 0, interception: 0, geoengineering: 0, foodResilience: 0, deflection: 0 };

const ERA_GOVS: Record<number, GovType[]> = {
  1: ['tribal', 'chiefdom'], 2: ['chiefdom', 'monarchy', 'theocracy'], 3: ['monarchy', 'monarchy', 'chiefdom', 'theocracy', 'republic'],
  4: ['monarchy', 'empire', 'republic', 'oligarchy', 'theocracy'], 5: ['monarchy', 'monarchy', 'empire', 'theocracy', 'oligarchy', 'republic'],
  6: ['monarchy', 'empire', 'republic', 'oligarchy', 'theocracy'], 7: ['monarchy', 'empire', 'republic', 'oligarchy'],
  8: ['monarchy', 'empire', 'republic', 'democracy', 'authoritarian', 'oligarchy'], 9: ['democracy', 'authoritarian', 'socialist', 'republic', 'federation', 'monarchy'],
  10: ['democracy', 'democracy', 'authoritarian', 'socialist', 'federation', 'republic'], 11: ['democracy', 'federation', 'authoritarian', 'socialist'],
};

/**
 * Scenario seeding for established worlds: place capitals on fertile, well-spread land; grow
 * territories outward in round-robin (so neighbours meet at natural frontiers); give each state
 * technology around the scenario era (some lag an era behind), a fitting government, mature
 * populations, capital stock, schooling and, from the Iron Age on, several organised religions.
 */
function seedCivilisations(ctx: Ctx, settings: WorldSettings, era: number) {
  const s = ctx.s, pr = s.prov, geo = s.world.provinces, rng = ctx.rng;
  const n = Math.max(2, settings.startingCivs);
  const caps = spreadPick(s, rng, n, (p) => (pr.pop[p] > 0 && geo[p].temp > 2 ? farmingSuitability(s, p) + 0.1 : 0));
  const civs = caps.map((p) => {
    const gov = rng.pick(ERA_GOVS[era] ?? ['monarchy']);
    const c = createCiv(ctx, p, { government: gov });
    const civEra = Math.max(1, era - (rng.chance(0.3) ? 1 : 0));
    grantEra(c, civEra, rng.range(0.3, 0.85), rng);
    c.policy.tax = GOVS[gov].tax * eraTaxFactor(c.era);
    c.policy.spend = { ...GOVS[gov].spend };
    c.education = c.fx.literacy * (era >= 8 ? 0.6 : 0.4);
    c.health = era >= 8 ? 0.1 : 0.03;
    return c;
  });
  // territorial growth
  const cover = era >= 8 ? 1 : era >= 5 ? 0.75 : 0.45;
  const habitable = geo.filter((g) => pr.pop[g.id] > 0).length;
  const target = Math.max(4, Math.round((habitable * cover) / n));
  const frontier = civs.map((c) => [c.capital]);
  let grown = true;
  while (grown) {
    grown = false;
    for (let k = 0; k < civs.length; k++) {
      const c = civs[k];
      let size = 0; for (let p = 0; p < pr.owner.length; p++) if (pr.owner[p] === c.id) size++;
      const limit = target * (0.6 + (hash2(c.id, 9) % 100) / 100);
      if (size >= limit) continue;
      const f = frontier[k];
      for (let tries = 0; tries < f.length; tries++) {
        const from = f[rng.int(0, f.length)];
        const opts = [...geo[from].neighbors];
        if (era >= 6) geo[from].seaLinks.forEach((q, i) => { if (geo[from].seaDist[i] <= 4) opts.push(q); });
        const free = opts.filter((q) => pr.owner[q] < 0 && pr.pop[q] > 0);
        if (!free.length) continue;
        const q = free[rng.int(0, free.length)];
        pr.owner[q] = c.id; f.push(q); grown = true;
        break;
      }
    }
  }
  // mature populations & economies
  for (let p = 0; p < geo.length; p++) {
    const o = pr.owner[p];
    if (o < 0) continue;
    const c = s.civs[o];
    pr.farming[p] = 1;
    pr.culture[p] = rng.chance(0.85) ? c.culture : pr.culture[p];
    pr.pop[p] = farmCapacity(geo[p], c.fx) * 0.7 * settings.populationScale;
    pr.urban[p] = Math.min(c.fx.urbanCap, 0.1 + era * 0.04);
    pr.infra[p] = Math.min(0.8, 0.15 + era * 0.06);
    pr.settled[p] = s.year - 200;
    const Y = pr.pop[p] * 0.55 * 0.4 * BASE_Y * c.fx.productivity * ENERGY_MULT[c.fx.energyTier];
    pr.capital[p] = Y * KSTAR_EXPORT;
    if (pr.pop[p] > 3000) ensureName(ctx, p);
  }
  for (const c of civs) c.culture = pr.culture[c.capital];
  // organised religions
  if (era >= 3) {
    const k = Math.min(civs.length, Math.max(3, Math.round(n * (era >= 5 ? 0.5 : 0.35))));
    const homes = rng.shuffle(civs.slice());
    for (let i = 0; i < k; i++) {
      const home = homes[i];
      const lang = s.cultures[home.culture].language;
      const X = placeName(lang, rng).root;
      const r: Religion = {
        id: s.religions.length, name: rng.pick(['{X}ism', 'The Way of {X}', 'Faith of {X}', 'Church of {X}', 'The {X} Path']).replace('{X}', X.charAt(0).toUpperCase() + X.slice(1)),
        color: civColor(s.religions.length * 5 + 2, rng), founded: s.year - rng.int(100, 1200), origin: home.capital, culture: home.culture,
        proselytism: rng.range(0.3, 1), tolerance: rng.range(0, 1), organisation: rng.range(0.4, 1), deity: word(lang, rng, 2, 3),
      };
      s.religions.push(r);
      // spread to the nearest states
      const near = civs.slice().sort((a, b) => dist2(geo[a.capital].cx, geo[a.capital].cy, geo[home.capital].cx, geo[home.capital].cy, s.world.W)
        - dist2(geo[b.capital].cx, geo[b.capital].cy, geo[home.capital].cx, geo[home.capital].cy, s.world.W)).slice(0, Math.max(1, Math.round(n / k)));
      home.religion = r.id;
      for (const c of near) if (c.religion < 0 || rng.chance(0.3)) c.religion = r.id;
    }
    for (let p = 0; p < geo.length; p++) { const o = pr.owner[p]; if (o >= 0 && rng.chance(0.9)) pr.religion[p] = s.civs[o].religion; }
  }
}
function ensureName(ctx: Ctx, p: number) {
  const s = ctx.s;
  if (!s.cityNames[p] && s.prov.culture[p] >= 0) s.cityNames[p] = cityNameOf(s.cultures[s.prov.culture[p]].language, ctx.rng);
}
import { cityName as cityNameOf } from './names';
