import type { Fx } from '../fx';
import type { WorldSettings } from '../types';
import { baseState, type SimState, type Religion } from '../state';
import { Ctx } from '../context';
import { Rng, hash2 } from '../rng';
import { dist2 } from '../grid';
import { newCulture } from '../systems/culture';
import { createCiv } from '../systems/polity';
import { grantEra } from '../systems/technology';
import { farmCapacity, forageCapacity } from '../systems/demography';
import { GOVS, eraTaxFactor } from '../government';
import { KSTAR_EXPORT, BASE_Y, ENERGY_MULT } from '../systems/economy';
import { settleStart, announceStart } from '../scenario';
import { seedNuclearAge } from './nuclear';
import { generateEarthWorld, eraFx } from './world';
import { earthStart, lonLatTile, tileLonLat, type EarthData } from './data';
import { statesFor } from './borders';
import { peopleAt } from './peoples';
import { CITIES, cityNameIn } from './cities';
import { adjectiveFor, co2For, densityFor, eraFor, governmentFor, regionOf, religionAt, rulerFaith, RELIGIONS, WORLD_POPULATION } from './history';
import { countryCulture } from './cultures';
import { POPULATION_2023 } from './population';

/**
 * Create a Real Earth world: the real planet with the states, peoples, faiths, cities and
 * technology of a historical start date. From then on history runs freely.
 */
export function createEarthScenario(settings: WorldSettings, data: EarthData): SimState {
  const start = earthStart(settings.earthYear);
  const year = start.year;
  const specs = statesFor(year, data.countries.names);
  const { world, painted, countryOfTile } = generateEarthWorld({ ...settings, scenario: 'earth', earthYear: year }, data, specs);
  const s = baseState({ ...settings, scenario: 'earth', earthYear: year }, world);
  s.rng = new Rng(hash2(world.seedNum, 0xea27)).getState();
  const ctx = new Ctx(s);
  const rng = ctx.rng;
  s.year = s.startYear = year;
  const { W, H } = world;
  const pr = s.prov, geo = world.provinces, P = geo.length;
  const lonLat = (p: number) => tileLonLat(Math.floor(geo[p].cx), Math.floor(geo[p].cy), W, H);

  // ---- borders: tiles → provinces
  const provState = new Int16Array(P).fill(-1), provColony = new Int16Array(P).fill(-1), provCountry = new Int16Array(P).fill(-1);
  for (let p = 0; p < P; p++) {
    const g = geo[p];
    const i0 = world.provinceTiles[g.tileStart];
    provState[p] = painted.state[i0]; provColony[p] = painted.colony[i0];
    const cvotes = new Map<number, number>();
    for (let t = 0; t < g.tileCount; t++) {
      const i = world.provinceTiles[g.tileStart + t];
      if (countryOfTile[i] >= 0) cvotes.set(countryOfTile[i], (cvotes.get(countryOfTile[i]) ?? 0) + 1);
    }
    let cb = -1, cn = 0;
    for (const [k, n] of cvotes) if (n > cn) { cn = n; cb = k; }
    provCountry[p] = cb;
  }

  // ---- cultures
  const cultureByKey = new Map<string, number>();
  const cultureFor = (key: string, origin: number) => {
    let id = cultureByKey.get(key);
    if (id === undefined) {
      const c = newCulture(ctx, origin, -1);
      c.name = key;
      c.founded = year - 500;
      id = c.id;
      cultureByKey.set(key, id);
    }
    return id;
  };

  // ---- states
  const civOfSpec = new Map<number, number>();
  const provsOf = new Map<number, number[]>();
  for (let p = 0; p < P; p++) if (provState[p] >= 0) { const k = provState[p]; if (!provsOf.has(k)) provsOf.set(k, []); provsOf.get(k)!.push(p); }
  const cityProv = cityProvinces(s, year);
  const capitalAt = new Map<number, [number, number]>();
  for (const [k, provs] of [...provsOf.entries()].sort((a, b) => a[0] - b[0])) {
    const spec = specs[k];
    const home = provs.filter((p) => provColony[p] < 0);
    const pool = home.length ? home : provs;
    // capital: the named capital if it lies inside, else the most important city, else the best land
    let capital = -1;
    const named = spec.capital ? CITIES.find((x) => x.name === spec.capital || cityNameIn(x, year) === spec.capital) : undefined;
    if (named) {
      // the region holding the named capital, or the state's nearest region to it
      const at = provinceAt(s, named.lon, named.lat);
      const t = lonLatTile(named.lon, named.lat, W, H);
      const tx = t % W, ty = (t - tx) / W;
      let bd = Infinity;
      if (at >= 0 && provState[at] === k) capital = at;
      else for (const p of pool) { const d = dist2(geo[p].cx, geo[p].cy, tx, ty, W); if (d < bd) { bd = d; capital = p; } }
      cityProv.set(capital, cityNameIn(named, year) ?? named.name);
      capitalAt.set(k, [named.lon, named.lat]);
    }
    if (capital < 0) for (const [p] of cityProv) if (provState[p] === k && provColony[p] < 0) { capital = p; break; }
    if (capital < 0) capital = pool.reduce((a, b) => (geo[b].arable > geo[a].arable ? b : a), pool[0]);
    const region = regionOf(...lonLat(capital));
    const era = eraFor(region, year, spec.name);
    const gov = spec.gov ?? governmentFor(spec.name, year, era);
    const cultureKey = spec.culture ?? adjectiveFor(spec.name);
    const cul = cultureFor(cultureKey, capital);
    pr.culture[capital] = cul;
    const civ = createCiv(ctx, capital, { government: gov, culture: cul });
    civ.name = spec.name;
    civ.adjective = adjectiveFor(spec.name);
    civ.founded = year - 50;
    grantEra(civ, era, year >= 1900 ? rng.range(0.7, 0.95) : rng.range(0.45, 0.85), rng);
    civ.policy.tax = GOVS[gov].tax * eraTaxFactor(civ.era);
    civ.policy.spend = { ...GOVS[gov].spend };
    civ.education = civ.fx.literacy * (era >= 8 ? 0.6 : 0.4) * (era >= 10 ? 1.5 : 1);
    civ.health = era >= 10 ? 0.5 : era >= 9 ? 0.25 : era >= 8 ? 0.1 : 0.03;
    civOfSpec.set(k, civ.id);
    for (const p of provs) { pr.owner[p] = civ.id; pr.colony[p] = provColony[p] >= 0 && geo[p].continent !== geo[capital].continent ? 1 : 0; }
  }

  // ---- people: cultures, population, faith
  const target = WORLD_POPULATION[year] ?? 7e9;
  const raw = new Float64Array(P);
  for (let p = 0; p < P; p++) {
    const [lon, lat] = lonLat(p);
    const region = regionOf(lon, lat);
    const o = pr.owner[p];
    const civ = o >= 0 ? s.civs[o] : null;
    if (civ) {
      const capCountry = provCountry[civ.capital];
      const sameLand = provCountry[p] === capCountry || countryCulture(provCountry[p] >= 0 ? data.countries.names[provCountry[p]] : '', year) === countryCulture(capCountry >= 0 ? data.countries.names[capCountry] : '', year);
      if (pr.culture[p] < 0) {
        const cc = provCountry[p] >= 0 ? countryCulture(data.countries.names[provCountry[p]], year) : null;
        pr.culture[p] = sameLand && !pr.colony[p] ? civ.culture : cultureFor(cc ?? peopleAt(lon, lat, year).name, p);
      }
      pr.farming[p] = 1;
      raw[p] = farmCapacity(geo[p], regionFx(eraFor(region, year, ''))) * densityFor(region, year);
    } else {
      const area = peopleAt(lon, lat, year);
      if (geo[p].temp < -10 && area.farming === 0 && geo[p].arable < 0.5) continue;
      pr.culture[p] = cultureFor(area.name, p);
      const farm = Math.min(area.farming ?? 0.2, 0.2 + 2 * Math.max(0, geo[p].arable / geo[p].tileCount - 0.1));
      pr.farming[p] = farm;
      raw[p] = forageCapacity(geo[p]) * (1 - farm) + farmCapacity(geo[p], BASE_FX_EARLY) * farm * 0.5;
      raw[p] *= Math.max(0.3, densityFor(region, year));
    }
  }
  if (year >= 2000) {
    // present day: each country's real population, spread over its regions by carrying capacity
    const byCountry = new Map<number, number>();
    for (let p = 0; p < P; p++) if (raw[p] > 0 && provCountry[p] >= 0) byCountry.set(provCountry[p], (byCountry.get(provCountry[p]) ?? 0) + raw[p]);
    for (let p = 0; p < P; p++) {
      const real = provCountry[p] >= 0 ? POPULATION_2023[data.countries.names[provCountry[p]]] : undefined;
      if (raw[p] > 0 && real !== undefined) raw[p] = (real * raw[p]) / byCountry.get(provCountry[p])!;
    }
  }
  const sum = raw.reduce((a, b) => a + b, 0);
  const scale = (target / Math.max(1, sum)) * settings.populationScale;
  for (let p = 0; p < P; p++) {
    if (raw[p] <= 0) continue;
    const o = pr.owner[p];
    const cap = o >= 0 ? farmCapacity(geo[p], s.civs[o].fx) : forageCapacity(geo[p]) + farmCapacity(geo[p], BASE_FX_EARLY) * pr.farming[p];
    pr.pop[p] = Math.max(50, Math.min(raw[p] * scale, cap * 0.85));
  }
  for (let p = 0; p < P; p++) {
    const o = pr.owner[p];
    if (o < 0 || pr.pop[p] <= 0) continue;
    const c = s.civs[o];
    const era = c.era;
    pr.urban[p] = Math.min(c.fx.urbanCap, 0.06 + era * 0.035 + (era >= 9 ? 0.15 : 0));
    pr.infra[p] = Math.min(0.9, 0.12 + era * 0.065);
    pr.settled[p] = year - 300;
    const Y = pr.pop[p] * 0.55 * 0.4 * BASE_Y * c.fx.productivity * ENERGY_MULT[c.fx.energyTier];
    pr.capital[p] = Y * KSTAR_EXPORT;
  }
  for (const [p] of cityProv) if (pr.owner[p] >= 0) pr.urban[p] = Math.min(0.95, pr.urban[p] * 1.6 + 0.05);

  // ---- religions (the majority faith of each region)
  const relId = new Map<string, number>();
  const religionId = (key: string, p: number) => {
    let id = relId.get(key);
    if (id === undefined) {
      const def = RELIGIONS.find((r) => r.key === key)!;
      const o = provinceAt(s, def.origin[0], def.origin[1]);
      const origin = o >= 0 ? o : p;
      const r: Religion = {
        id: s.religions.length, name: def.name, color: def.color, founded: def.founded, origin,
        culture: pr.culture[origin] >= 0 ? pr.culture[origin] : pr.culture[p], proselytism: def.proselytism,
        tolerance: def.tolerance, organisation: def.organisation, deity: def.deity,
      };
      s.religions.push(r);
      id = r.id;
      relId.set(key, id);
    }
    return id;
  };
  for (let p = 0; p < P; p++) {
    if (pr.pop[p] <= 0) continue;
    const key = religionAt(...lonLat(p), year);
    pr.religion[p] = key ? religionId(key, p) : -1;
  }
  specs.forEach((spec, k) => {
    const id = civOfSpec.get(k);
    if (id === undefined) return;
    const c = s.civs[id];
    const rf = rulerFaith(spec.name, year);
    const at = capitalAt.get(k);
    const key = rf ?? (at ? religionAt(at[0], at[1], year) : null);
    c.religion = key ? religionId(key, c.capital) : pr.religion[c.capital];
  });

  // ---- names: real cities first, procedural names for other large settlements
  for (const [p, name] of cityProv) s.cityNames[p] = name;

  // ---- vassals and clients
  const vassals: [number, number][] = [];
  specs.forEach((spec, k) => {
    if (!spec.vassalOf || !civOfSpec.has(k)) return;
    const lord = specs.findIndex((x) => x.name === spec.vassalOf);
    if (lord >= 0 && civOfSpec.has(lord)) vassals.push([civOfSpec.get(k)!, civOfSpec.get(lord)!]);
  });

  // ---- warm up, then restore the historical map exactly
  const saved = { owner: pr.owner.slice(), colony: pr.colony.slice(), culture: pr.culture.slice(), religion: pr.religion.slice(), names: s.cityNames.slice() };
  const nCivs = s.civs.length, nCultures = s.cultures.length, nReligions = s.religions.length;
  const caps = s.civs.map((c) => c.capital);
  const govs = s.civs.map((c) => c.government);
  const rels = s.civs.map((c) => c.religion);
  settleStart(ctx, co2For(year), () => {
    pr.owner.set(saved.owner); pr.colony.set(saved.colony); pr.culture.set(saved.culture); pr.religion.set(saved.religion);
    s.civs.length = nCivs; s.cultures.length = nCultures; s.religions.length = nReligions;
    s.tradeLinks = s.tradeLinks.filter((t) => t.a < nCivs && t.b < nCivs);
    s.cityNames = saved.names.map((n, p) => n || (pr.pop[p] > 20000 && pr.owner[p] >= 0 ? s.cityNames[p] : ''));
    s.civs.forEach((c, i) => {
      c.alive = true; c.died = null; c.capital = caps[i]; c.parent = -1; c.government = govs[i];
      c.religion = rels[i];
      if (c.culture >= nCultures) c.culture = pr.culture[c.capital];
    });
  });
  for (const [v, lord] of vassals) s.civs[v].overlord = lord;
  seedNuclearAge(s, year);
  announceStart(ctx, `Real Earth, ${start.label}`, start.blurb);
  ctx.finish();
  return s;
}

const fxCache = new Map<number, ReturnType<typeof eraFx>>();
function regionFx(era: number) {
  if (!fxCache.has(era)) fxCache.set(era, eraFx(era));
  return fxCache.get(era)!;
}

const BASE_FX_EARLY: Fx = { farmYield: 1, foodPerWorker: 3.6, health: 0.1, sanitation: 0, urbanCap: 0.12, admin: 6, navRange: 2, transport: 1, military: 1, research: 1, fishing: 1, productivity: 1, mining: 1, manufacturing: 1, literacy: 0.5, birthControl: 0, pollution: 0.05, energyTier: 0, reach: 0, interception: 0, geoengineering: 0, foodResilience: 0, deflection: 0 };

/** Province containing a longitude/latitude, or the nearest land province within two tiles. */
function provinceAt(s: SimState, lon: number, lat: number): number {
  const { W, H } = s.world;
  const t = lonLatTile(lon, lat, W, H);
  if (s.world.provinceOf[t] >= 0) return s.world.provinceOf[t];
  const x0 = t % W, y0 = (t - x0) / W;
  for (let r = 1; r <= 2; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    const y = y0 + dy; if (y < 0 || y >= H) continue;
    const p = s.world.provinceOf[y * W + ((x0 + dx + W) % W)];
    if (p >= 0) return p;
  }
  return -1;
}

/** Province → name of the most important real city in it at the start year (in CITIES order). */
function cityProvinces(s: SimState, year: number): Map<number, string> {
  const out = new Map<number, string>();
  for (const c of CITIES) {
    const name = cityNameIn(c, year);
    if (!name) continue;
    const p = provinceAt(s, c.lon, c.lat);
    if (p >= 0 && !out.has(p)) out.set(p, name);
  }
  return out;
}
