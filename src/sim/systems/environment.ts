import { plural } from '../text';
import type { Ctx } from '../context';
import type { DisasterKind, SimState } from '../state';
import { word } from '../names';

/**
 * CLIMATE, DISASTERS, EPIDEMICS AND THE ENVIRONMENT.
 *
 * Climate. The global temperature anomaly is the sum of
 *   natural variability: 0.35·sin(2πt/1100 + φ₁) + 0.2·sin(2πt/230 + φ₂) + 0.1·sin(2πt/70 + φ₃)  (°C, seeded phases),
 *   volcanic cooling from large eruptions (decays 30% a year),
 *   greenhouse forcing: 3 °C per doubling of CO₂, ΔT_forced → 3·log₂(CO₂/280) with a lag of ~30 years,
 *   and any change made by the overseer.
 * CO₂ rises with fossil energy use: Δppm = 1e-13 · Σ GDP · intensity(energy regime) and relaxes towards 280 ppm
 * by 0.5% of the excess a year. Intensity: coal 0.8, oil/electric 1.0, nuclear/renewables 0.35, fusion 0.05.
 * Regional warming is amplified towards the poles: ΔT_region = ΔT · (0.7 + 1.6·|latitude|).
 * Crops respond through a suitability curve S(T) = clamp(1 − ((T − 17)/24)², 0.08, 1):
 * yield factor = S(T + ΔT_region) / S(T), limited to 0.4–1.5, and more droughts in a warmer world.
 * Sea level rises towards 0.9 m per °C of sustained warming (0.4% of the gap a year) and erodes low coastal land.
 *
 * Disasters. Every region rolls each year against its hazard risks from world generation:
 *   drought 2%·risk (×(1 + 0.3·warming)), flood 1.5%·risk, earthquake 0.4%·risk, eruption 0.02%·risk, storm on warm coasts.
 * Damage scales with population, urbanisation and (inversely) with infrastructure and health.
 *
 * Epidemics start in dense urban regions, spread to neighbours and along trade routes, kill a share of the
 * infected population that falls with medicine and sanitation, and leave immunity that fades over decades.
 *
 * Environment. Farming pressure (people / carrying capacity) degrades soils, most on dry land:
 *   Δdegradation = 0.0004·farming·pressure²·(0.3 + drought risk) − 0.004·degradation, so it settles at a level set by pressure.
 * Industry pollutes in proportion to output per km² and the technology's pollution factor; pollution raises
 * mortality and degrades land. Clean energy technologies reduce it.
 */

const ROT = Math.PI * 2;

export function suitability(t: number): number {
  const x = (t - 17) / 24;
  return Math.max(0.08, Math.min(1, 1 - x * x));
}

const INTENSITY = [0, 0, 0.8, 1.0, 0.35, 0.05];

/** Cooling (°C, ≤ 0) from soot and dust in the stratosphere: ~−1 °C for 5 Tg, ~−6 °C for 50 Tg, ~−9 °C for 150 Tg. */
export const sootCooling = (tg: number) => -9 * (1 - Math.exp(-tg / 45));
/** Share of sunlight still reaching crops under a soot or dust veil. */
export const sootLight = (tg: number) => 1 - 0.7 * (1 - Math.exp(-tg / 40));

/** Crop-yield multiplier of a region under the current climate (temperature, sea level and darkness). */
export function regionClimateYield(s: SimState, p: number): number {
  const c = s.climate, g = s.world.provinces[p];
  const lat = Math.abs(g.cy / s.world.H * 2 - 1);
  const dT = c.anomaly * (0.7 + 1.6 * lat);
  let f = suitability(g.temp + dT) / suitability(g.temp);
  f = Math.max(0.4, Math.min(1.5, f));
  if (g.coastal && g.elev < 0.03 && c.seaLevel > 0.1) f *= 1 - Math.min(0.5, c.seaLevel * 0.25);
  // a sudden cold veil brings summer frosts and darkness: crops fail even where the cooler average would suit them
  if (c.soot > 0.3) f = Math.min(f, 1) * sootLight(c.soot) * (1 - 0.25 * Math.min(1, -c.winter / 6) * (0.4 + lat));
  return f;
}

export function climateSystem(ctx: Ctx) {
  const s = ctx.s, c = s.climate, pr = s.prov, geo = s.world.provinces;
  const t = s.year;
  c.natural = 0.35 * Math.sin(ROT * t / 1100 + c.phases[0]) + 0.2 * Math.sin(ROT * t / 230 + c.phases[1]) + 0.1 * Math.sin(ROT * t / 70 + c.phases[2]);
  c.volcanic *= 0.7;
  let emit = 0, geoEng = 0, worldGdp = 0;
  for (const civ of s.civs) if (civ.alive) worldGdp += civ.gdp;
  for (const civ of s.civs) {
    if (!civ.alive) { civ.emissions = 0; continue; }
    civ.emissions = civ.gdp * INTENSITY[civ.fx.energyTier] * 1e-13;
    emit += civ.emissions;
    // climate engineering needs a large economy behind it
    if (civ.fx.geoengineering > 0 && civ.gdp > 0.05 * worldGdp) geoEng = Math.max(geoEng, civ.fx.geoengineering * Math.min(1, civ.gdp / (0.2 * worldGdp)));
  }
  // carbon capture speeds up the drawdown of CO₂
  c.co2 += emit - (c.co2 - 280) * (0.005 + 0.03 * geoEng);
  const target = 3 * Math.log2(Math.max(1, c.co2) / 280);
  c.forced += (target - c.forced) / 30;
  // soot and dust from burning cities and impacts: settles out with an e-folding time of about five years
  const hadVeil = c.soot > 0;
  c.soot *= 0.8;
  if (c.soot < 0.05) c.soot = 0;
  c.winter = sootCooling(c.soot);
  // solar shading offsets warming above ~0.8 °C (but no one shades a world that is already cold)
  const warmth = c.natural + c.forced + c.overseer - 0.8;
  c.engineered += ((warmth > 0 ? -Math.min(warmth, 1.5) * geoEng : 0) - (c.engineered ?? 0)) * 0.2;
  c.anomaly = c.natural + c.volcanic + c.forced + c.overseer + c.winter + c.engineered;
  c.seaLevel += (Math.max(0, c.forced + c.overseer + c.engineered) * 0.3 * 3 - c.seaLevel) * 0.004;
  // regional crop effects every 5 years, and every year while a soot or dust veil lasts
  if (((t % 5) + 5) % 5 === 0 || hadVeil) {
    for (let p = 0; p < geo.length; p++) pr.climateYield[p] = regionClimateYield(s, p);
  }
}

function disaster(ctx: Ctx, p: number, kind: DisasterKind, deaths: number, title: string, text: string, importance: 1 | 2 | 3 = 1) {
  const s = ctx.s;
  s.disasters.push({ year: s.year, province: p, kind, deaths });
  const o = s.prov.owner[p];
  if (o >= 0) s.civs[o].disasterShock = Math.min(1, s.civs[o].disasterShock + Math.min(0.5, deaths / Math.max(1e4, s.civs[o].pop) * 20 + 0.05));
  if (deaths >= 5000 || importance >= 2) ctx.emit('disaster', deaths > 2e5 ? 3 : importance, title, text, o >= 0 ? [o] : [], p);
}

const placeOf = (s: SimState, p: number) => s.cityNames[p] || (s.prov.owner[p] >= 0 ? `a region of ${s.civs[s.prov.owner[p]].name}` : 'a remote region');

/** Apply one hazard to a region. `mag` 0..1 scales earthquakes; `vei` sets eruption size. */
export function strike(ctx: Ctx, p: number, kind: DisasterKind, opts: { mag?: number; vei?: number; forced?: boolean } = {}) {
  const s = ctx.s, rng = ctx.rng, pr = s.prov, g = s.world.provinces[p];
  const pop = pr.pop[p];
  const own = pr.owner[p];
  const health = own >= 0 ? s.civs[own].fx.health : 0.1;
  const resil = (1 - 0.5 * pr.infra[p]) * (1 - 0.6 * health);
  const imp = opts.forced ? 2 : 1;
  if (kind === 'drought') {
    pr.droughtYears[p] = rng.int(2, 6);
    if ((pop > 2e5 && rng.chance(0.3)) || opts.forced) disaster(ctx, p, 'drought', 0, `Drought around ${placeOf(s, p)}`, `Years of failed rains bring hunger to ${placeOf(s, p)}.`, imp);
    else if (pop > 1e5) s.disasters.push({ year: s.year, province: p, kind: 'drought', deaths: 0 });
  } else if (kind === 'flood') {
    const d = pop * rng.range(0.002, 0.02) * resil;
    pr.pop[p] -= d; pr.devastation[p] = Math.min(1, pr.devastation[p] + 0.15); pr.capital[p] *= 0.93;
    disaster(ctx, p, 'flood', d, `Floods at ${placeOf(s, p)}`, `Rivers burst their banks; about ${Math.round(d).toLocaleString('en-GB')} people die.`, imp);
  } else if (kind === 'earthquake') {
    const mag = opts.mag ?? rng.range(0.2, 1);
    const d = pop * (0.002 + 0.04 * mag * mag) * (0.4 + pr.urban[p] * 1.5) * resil;
    pr.pop[p] -= d; pr.devastation[p] = Math.min(1, pr.devastation[p] + 0.3 * mag); pr.capital[p] *= 1 - 0.2 * mag; pr.infra[p] *= 1 - 0.2 * mag;
    disaster(ctx, p, 'earthquake', d, `Earthquake at ${placeOf(s, p)}`, `A ${mag > 0.7 ? 'great ' : ''}earthquake strikes; about ${Math.round(d).toLocaleString('en-GB')} people die.`, mag > 0.8 ? 2 : imp);
  } else if (kind === 'volcano') {
    let vei = opts.vei;
    if (!vei) { const roll = rng.next(); vei = roll < 0.02 ? 7 : roll < 0.17 ? 6 : 5; }
    const d = pop * (vei === 7 ? 0.3 : vei === 6 ? 0.1 : 0.03) * resil;
    pr.pop[p] -= d; pr.devastation[p] = 1; pr.degradation[p] = Math.min(1, pr.degradation[p] + 0.2);
    for (const n of g.neighbors) { pr.pop[n] -= pr.pop[n] * 0.02 * resil; pr.devastation[n] = Math.min(1, pr.devastation[n] + 0.3); }
    if (vei >= 6) s.climate.volcanic -= vei === 7 ? 0.8 : 0.3;
    disaster(ctx, p, 'volcano', d, `${vei === 7 ? 'Super-eruption' : 'Volcanic eruption'} near ${placeOf(s, p)}`,
      `A volcano erupts${vei >= 6 ? ', throwing ash high into the sky; the world cools for several years' : ''}. About ${Math.round(d).toLocaleString('en-GB')} people die.`, vei === 7 ? 3 : vei === 6 ? 2 : imp);
  } else if (kind === 'storm') {
    const d = pop * rng.range(0.001, 0.01) * resil;
    pr.pop[p] -= d; pr.devastation[p] = Math.min(1, pr.devastation[p] + 0.1); pr.capital[p] *= 0.96;
    disaster(ctx, p, 'storm', d, `Great storm strikes ${placeOf(s, p)}`, `A cyclone batters the region; about ${Math.round(d).toLocaleString('en-GB')} people die.`, imp);
  } else if (kind === 'epidemic') {
    startEpidemic(ctx, p, opts.mag);
  }
  if (pr.pop[p] < 0) pr.pop[p] = 0;
}

export function disasterSystem(ctx: Ctx) {
  const s = ctx.s, rng = ctx.rng, pr = s.prov, geo = s.world.provinces, H = s.world.H;
  const warm = Math.max(0, s.climate.anomaly);
  for (let p = 0; p < geo.length; p++) {
    const g = geo[p];
    if (pr.droughtYears[p] === 0 && rng.chance(0.02 * g.droughtRisk * (1 + 0.3 * warm))) strike(ctx, p, 'drought');
    if (pr.pop[p] <= 0) continue;
    if (g.floodRisk > 0 && rng.chance(0.015 * g.floodRisk * (1 + 0.15 * warm))) strike(ctx, p, 'flood');
    if (g.quakeRisk > 0 && rng.chance(0.004 * g.quakeRisk)) strike(ctx, p, 'earthquake');
    if (g.volcanoRisk > 0 && rng.chance(0.0002 * g.volcanoRisk)) strike(ctx, p, 'volcano');
    const lat = Math.abs(g.cy / H * 2 - 1);
    if (g.coastal && g.temp > 22 && lat > 0.1 && lat < 0.45 && rng.chance(0.006 * (1 + 0.25 * warm))) strike(ctx, p, 'storm');
  }
  for (const c of s.civs) if (c.alive) c.disasterShock *= 0.85;
  if (s.disasters.length && s.disasters[0].year < s.year - 50) s.disasters = s.disasters.filter((d) => d.year >= s.year - 50);
}

const DISEASE = ['Plague', 'Fever', 'Pox', 'Sweating Sickness', 'Flux', 'Influenza', 'Blight'];

/** Start an epidemic in a region. severity 0..1 (random when omitted). */
export function startEpidemic(ctx: Ctx, origin: number, severity?: number) {
  const s = ctx.s, rng = ctx.rng, pr = s.prov;
  const cul = pr.culture[origin];
  const adj = cul >= 0 ? word(s.cultures[cul].language, rng, 2, 3) : 'Great';
  const name = `The ${adj.charAt(0).toUpperCase() + adj.slice(1)} ${rng.pick(DISEASE)}`;
  const sev = severity ?? rng.next();
  const e = { id: s.epidemics.length, name, start: s.year, end: null, origin, mortality: 0.02 + 0.28 * sev * sev * sev, transmissibility: rng.range(0.25, 0.7), deaths: 0, regions: 1 };
  s.epidemics.push(e);
  pr.infected[origin] = e.id;
  pr.immunity[origin] = 0;
  const o = pr.owner[origin];
  ctx.emit('disaster', e.mortality > 0.12 ? 3 : 2, `${name} breaks out`, `A new disease appears in ${placeOf(s, origin)}.`, o >= 0 ? [o] : [], origin);
  return e;
}

export function epidemicSystem(ctx: Ctx) {
  const s = ctx.s, rng = ctx.rng, pr = s.prov, geo = s.world.provinces;
  const P = geo.length;
  // outbreak
  let urbanTot = 0;
  for (let p = 0; p < P; p++) urbanTot += pr.pop[p] * pr.urban[p];
  const active = s.epidemics.filter((e) => e.end === null).length;
  if (urbanTot > 2e5 && active < 2 && rng.chance(0.012 * Math.min(2, Math.sqrt(urbanTot / 1e7)))) {
    // weighted pick by urban population × density
    let r = rng.next() * urbanTot, origin = -1;
    for (let p = 0; p < P && origin < 0; p++) { r -= pr.pop[p] * pr.urban[p]; if (r <= 0) origin = p; }
    if (origin >= 0 && pr.immunity[origin] < 0.5) startEpidemic(ctx, origin);
  }
  // progression
  const newly: [number, number][] = [];
  const civDeaths = new Map<number, number>();
  for (let p = 0; p < P; p++) {
    const id = pr.infected[p];
    if (id < 0) { if (pr.immunity[p] > 0) pr.immunity[p] *= 0.96; continue; }
    const e = s.epidemics[id];
    const own = pr.owner[p];
    const fx = own >= 0 ? s.civs[own].fx : null;
    const med = fx ? Math.min(0.95, fx.health * 0.8 + fx.sanitation * 0.5) : 0;
    const d = pr.pop[p] * e.mortality * (1 - pr.immunity[p]) * (1 - med) * (0.6 + 0.8 * pr.urban[p]);
    pr.pop[p] = Math.max(0, pr.pop[p] - d);
    e.deaths += d;
    if (own >= 0) civDeaths.set(own, (civDeaths.get(own) ?? 0) + d);
    // spread
    const tr = e.transmissibility * (1 - med * 0.7);
    for (const n of geo[p].neighbors) if (pr.infected[n] < 0 && pr.pop[n] > 0 && pr.immunity[n] < 0.6 && rng.chance(tr * (0.3 + pr.urban[n]) * (1 - pr.immunity[n]))) newly.push([n, id]);
    // along trade routes, from capitals
    if (own >= 0 && s.civs[own].capital === p) for (const t of s.tradeLinks) {
      const other = t.a === own ? t.b : t.b === own ? t.a : -1;
      if (other < 0) continue;
      const q = s.civs[other].capital;
      if (pr.infected[q] < 0 && pr.immunity[q] < 0.6 && rng.chance(tr * 0.25)) newly.push([q, id]);
    }
    // recovery
    if (rng.chance(0.45)) { pr.infected[p] = -1; pr.immunity[p] = 1; }
  }
  for (const [p, id] of newly) if (pr.infected[p] < 0) { pr.infected[p] = id; s.epidemics[id].regions++; }
  for (const [c, d] of civDeaths) { const civ = s.civs[c]; civ.disasterShock = Math.min(1, civ.disasterShock + Math.min(0.4, d / Math.max(1, civ.pop) * 10)); }
  for (const e of s.epidemics) {
    if (e.end !== null) continue;
    let any = false;
    for (let p = 0; p < P; p++) if (pr.infected[p] === e.id) { any = true; break; }
    if (!any) {
      e.end = s.year;
      if (e.deaths > 1e4) ctx.emit('disaster', e.deaths > 1e6 ? 3 : 2, `${e.name} subsides`,
        `After ${plural(Math.max(1, s.year - e.start), 'year')} and ${plural(e.regions, 'region')}, about ${Math.round(e.deaths).toLocaleString('en-GB')} people have died.`, [], e.origin);
    }
  }
}

/** Soil degradation and industrial pollution. */
export function environmentSystem(ctx: Ctx) {
  const s = ctx.s, pr = s.prov, geo = s.world.provinces;
  for (let p = 0; p < geo.length; p++) {
    const g = geo[p];
    const pop = pr.pop[p], cap = Math.max(1, pr.capacity[p]);
    const pressure = pop > 0 ? Math.min(1.5, pop / cap) : 0;
    const dry = g.droughtRisk;
    // equilibrium degradation ≈ 0.1·pressure²·(0.3 + dryness): a few % in well-watered land, up to ~20% in overused drylands
    let dg = 0.0004 * pr.farming[p] * pressure * pressure * (0.3 + dry) - 0.004 * pr.degradation[p];
    const own = pr.owner[p];
    if (own >= 0) {
      const fx = s.civs[own].fx;
      const area = g.tileCount * 12000;
      const target = Math.max(0, Math.min(1, fx.pollution * (pr.gdp[p] / area) / 1e6));
      pr.pollution[p] += (target - pr.pollution[p]) * 0.1;
      dg += 0.001 * pr.pollution[p] + 0.004 * pr.fallout[p];
      if (fx.energyTier >= 4) dg -= 0.002 * pr.degradation[p]; // restoration with modern environmental technology
    } else pr.pollution[p] *= 0.9;
    pr.degradation[p] = Math.max(0, Math.min(0.8, pr.degradation[p] + dg));
  }
}
