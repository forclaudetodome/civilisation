import type { Ctx } from '../context';
import type { Artefact, Civ, SimState } from '../state';
import { dist } from '../grid';
import { word } from '../names';
import { TECH_INDEX } from '../techs';
import { startEpidemic } from './environment';
import { foundReligion } from './religion';
import { forgetTechs } from './technology';

/**
 * WORLD SHOCKS set off by the overseer: meteorite impacts (which may carry an alien artefact), a global pandemic and a
 * solar superstorm. Like every intervention they only change conditions; what follows is up to the simulation.
 *
 * Impacts. Three sizes: a city-killer (~100 m), a regional catastrophe (~1 km) and a world-ender (~10 km).
 *   Within radius R = 1.5 / 9 / 30 tiles a region loses k·(1 − d/R)^1.5 of its people, k = 0.55 / 0.95 / 1, with
 *   devastation, lost capital and infrastructure; coastal strikes of the larger sizes send tsunamis along coasts up
 *   to 3R away. Dust and soot (0.5 / 25 / 180 Tg) feed the climate system's veil, so a large impact causes an impact
 *   winter that cuts harvests across the world. States with Planetary Defence (or Gravitics) may deflect the rock
 *   (60% for the two smaller sizes, 40% for the largest), or break it up into smaller fragments.
 *
 * Artefacts. A meteorite may carry an alien artefact. While a state holds the region, it can study Xenoarchaeology
 * and the alien technologies built on it (at the cost of its own next era); contacts can learn them more slowly.
 * Pre-scientific peoples may instead found a faith around the fallen star. Holding the artefact makes a state a prize
 * in war (target value ×2).
 */

export type ImpactSize = 1 | 2 | 3;
const RADIUS = [0, 1.5, 9, 30];
const KILL = [0, 0.55, 0.95, 1];
const DUST = [0, 0.5, 25, 180];
export const IMPACT_LABEL = ['', 'city-killer meteorite', 'great meteorite', 'world-ending asteroid'];

/** A meteorite strikes province `p`. Returns a description for the intervention history. */
export function impact(ctx: Ctx, p: number, size: ImpactSize, alien: boolean): string {
  const s = ctx.s, rng = ctx.rng, pr = s.prov, geo = s.world.provinces, W = s.world.W;
  const place = s.cityNames[p] || (pr.owner[p] >= 0 ? `a region of ${s.civs[pr.owner[p]].name}` : 'an empty land');
  // planetary defence
  const defenders = s.civs.filter((c) => c.alive && c.fx.deflection > 0).sort((a, b) => b.gdp - a.gdp);
  if (defenders.length) {
    const d = defenders[0];
    if (rng.chance(size === 3 ? 0.4 : 0.6)) {
      ctx.emit('disaster', 3, `${d.name} deflects an incoming asteroid`, `Telescopes spotted a ${IMPACT_LABEL[size]} heading for ${place}; ${d.adjective} interceptors push it into a harmless orbit.`, [d.id], p);
      return `Sent a ${IMPACT_LABEL[size]} towards ${place}; ${d.name} deflected it`;
    }
    if (size > 1 && rng.chance(0.5)) {
      ctx.emit('disaster', 2, `${d.name} breaks up an incoming asteroid`, `Interceptors shatter the ${IMPACT_LABEL[size]}; smaller fragments still fall near ${place}.`, [d.id], p);
      size = (size - 1) as ImpactSize;
    }
  }
  const g0 = geo[p];
  const R = RADIUS[size];
  let deaths = 0;
  const hit = new Set<number>();
  for (let q = 0; q < geo.length; q++) {
    const g = geo[q];
    const d = q === p ? 0 : dist(g0.cx, g0.cy, g.cx, g.cy, W);
    if (d > R && q !== p) continue;
    const k = KILL[size] * Math.pow(Math.max(0, 1 - d / Math.max(R, 1)), 1.5);
    const dd = pr.pop[q] * k;
    pr.pop[q] -= dd; deaths += dd;
    pr.devastation[q] = Math.min(1, pr.devastation[q] + 0.4 + k);
    pr.capital[q] *= 1 - k; pr.infra[q] *= 1 - 0.8 * k; pr.urban[q] *= 1 - k;
    if (q === p || d < R * 0.3) pr.degradation[q] = Math.min(0.8, pr.degradation[q] + 0.3 * k);
    hit.add(q);
  }
  // tsunamis
  if (size >= 2 && g0.coastal) {
    for (let q = 0; q < geo.length; q++) {
      const g = geo[q];
      if (!g.coastal || hit.has(q)) continue;
      const d = dist(g0.cx, g0.cy, g.cx, g.cy, W);
      if (d > R * 3) continue;
      const k = (size === 3 ? 0.2 : 0.06) * (1 - d / (R * 3)) * (0.5 + 0.5 * (1 - Math.min(1, g.elev * 10)));
      const dd = pr.pop[q] * k;
      pr.pop[q] -= dd; deaths += dd;
      pr.devastation[q] = Math.min(1, pr.devastation[q] + 0.5 * k / 0.2);
      pr.capital[q] *= 1 - k;
      hit.add(q);
    }
  }
  s.climate.soot += DUST[size];
  // shock to the states hit
  const struck = new Map<number, number>();
  for (const q of hit) { const o = pr.owner[q]; if (o >= 0) struck.set(o, (struck.get(o) ?? 0) + 1); }
  for (const [id, n] of struck) {
    const c = s.civs[id];
    c.disasterShock = 1;
    c.stability = Math.max(0, c.stability - Math.min(0.3, 0.05 * n));
    c.crisis = Math.min(0.3, c.crisis + 0.03 * n);
    if (size === 3 && n >= c.provinces * 0.5) {
      const lost = forgetTechs(ctx, c, 6);
      if (lost.length) ctx.emit('tech', 3, `${c.name} loses knowledge`, `With its cities gone, ${c.name} can no longer sustain ${lost.slice(0, 4).join(', ')}.`, [c.id], c.capital);
    }
  }
  s.strikes.push({ year: s.year, province: p, kind: 'impact', by: -1, warheads: 0, deaths, size });
  const civs = [...struck.keys()];
  ctx.emit('disaster', 3, size === 3 ? `An asteroid strikes the world at ${place}` : `A meteorite destroys ${place}`,
    `A ${IMPACT_LABEL[size]} falls from the sky. About ${Math.round(deaths).toLocaleString('en-GB')} people die${size >= 2 && g0.coastal ? ' in the blast, fires and tsunamis' : ''}${size >= 2 ? '; dust darkens the sky and the world cools' : ''}.`, civs.slice(0, 8), p);
  let desc = `Sent a ${IMPACT_LABEL[size]} onto ${place} (about ${fmtDeaths(deaths)} dead)`;
  if (alien) {
    const lang = pr.culture[p] >= 0 ? s.cultures[pr.culture[p]].language : null;
    const nm = lang ? word(lang, rng, 2, 3) : 'Sky';
    const a: Artefact = { id: s.artefacts.length, name: `The ${nm.charAt(0).toUpperCase() + nm.slice(1)} Stone`, province: p, year: s.year, holder: -1, foundBy: -1, foundYear: null };
    s.artefacts.push(a);
    desc += '; it carried an alien artefact';
  }
  return desc;
}
const fmtDeaths = (d: number) => d >= 1e6 ? `${(d / 1e6).toFixed(1)} million` : Math.round(d).toLocaleString('en-GB');

/** Yearly: who holds each artefact, and what they make of it. */
export function artefactSystem(ctx: Ctx) {
  const s = ctx.s, pr = s.prov;
  for (const c of s.civs) c.xenoAccess = 0;
  for (const a of s.artefacts) {
    const holder = pr.controller[a.province] >= 0 ? pr.controller[a.province] : pr.owner[a.province];
    if (holder < 0 || !s.civs[holder].alive) { a.holder = -1; continue; }
    const c = s.civs[holder];
    c.xenoAccess = 1;
    if (a.holder !== holder) {
      const prev = a.holder;
      a.holder = holder;
      if (a.foundBy < 0) { a.foundBy = holder; a.foundYear = s.year; discover(ctx, c, a); }
      else ctx.emit('tech', 3, `${c.name} takes ${a.name}`, `The alien artefact passes from ${prev >= 0 ? s.civs[prev].name : 'abandoned ruins'} to ${c.name}.`, [c.id, ...(prev >= 0 ? [prev] : [])], a.province);
    }
  }
}

function discover(ctx: Ctx, c: Civ, a: Artefact) {
  const rng = ctx.rng;
  const scientific = c.techs[TECH_INDEX.science] === 1;
  if (!scientific && c.techs[TECH_INDEX.writing] && rng.chance(0.6)) {
    const R = foundReligion(ctx, c, a.province);
    ctx.emit('culture', 3, `${a.name} is found`, `The people of ${c.name} find a strange object in the crater and take it for a sign from the heavens; ${R.name} grows around it.`, [c.id], a.province);
  } else {
    ctx.emit('tech', 3, `${a.name} is found`, `${scientific ? 'Scientists' : 'Explorers'} of ${c.name} find an object of unearthly make in the crater. ${scientific ? 'Its study begins at once.' : 'No one yet understands it.'}`, [c.id], a.province);
  }
}

/** A pandemic that breaks out in several of the world's largest cities at once. */
export function globalPandemic(ctx: Ctx, severity: number): string {
  const s = ctx.s, pr = s.prov;
  const order = [...Array(pr.pop.length).keys()].filter((p) => pr.pop[p] > 0).sort((a, b) => pr.pop[b] * pr.urban[b] - pr.pop[a] * pr.urban[a]);
  if (!order.length) return '';
  const e = startEpidemic(ctx, order[0], severity);
  e.transmissibility = Math.max(e.transmissibility, 0.6);
  let n = 1;
  for (const p of order.slice(1, 6)) if (pr.infected[p] < 0) { pr.infected[p] = e.id; pr.immunity[p] = 0; n++; }
  e.regions = n;
  return `Unleashed ${e.name}, a pandemic, in ${n} of the largest cities`;
}

/**
 * A solar superstorm burns out power grids and satellites. Pre-electric societies only see auroras; the more a state
 * depends on electricity and computers, the more output it loses (as an economic crisis) and the more capital is destroyed.
 */
export function solarStorm(ctx: Ctx, severity: number): string {
  const s = ctx.s, pr = s.prov;
  let hit = 0;
  for (const c of s.civs) {
    if (!c.alive || c.fx.energyTier < 3) continue;
    const dep = Math.min(1, 0.6 + 0.1 * (c.fx.energyTier - 3) + (c.techs[TECH_INDEX.computers] ? 0.15 : 0) + (c.techs[TECH_INDEX.internet] ? 0.15 : 0));
    const k = severity * dep;
    c.crisis = Math.min(0.3, c.crisis + 0.3 * k);
    c.disasterShock = Math.min(1, c.disasterShock + 0.5 * k);
    for (let p = 0; p < pr.owner.length; p++) if (pr.owner[p] === c.id) pr.capital[p] *= 1 - 0.12 * k;
    hit++;
  }
  ctx.emit('disaster', 3, 'Solar superstorm', hit
    ? `A storm on the sun sets the sky alight with auroras and burns out power grids and satellites in ${hit} electrified state${hit === 1 ? '' : 's'}.`
    : 'A storm on the sun sets the night sky ablaze with auroras from pole to equator. No one depends on electricity yet, so little harm is done.', [], -1);
  return `Unleashed a solar superstorm (${Math.round(severity * 100)}% strength)`;
}

/** A random region, weighted towards populous, urban ones, so that the overseer's meteorites tend to find cities. */
export function randomTarget(s: SimState, rng: Ctx['rng']): number {
  const pr = s.prov;
  let tot = 0;
  const w = new Float64Array(pr.pop.length);
  for (let p = 0; p < w.length; p++) { w[p] = Math.pow(pr.pop[p], 0.6) * (0.3 + pr.urban[p]) + 0.01; tot += w[p]; }
  let r = rng.next() * tot;
  for (let p = 0; p < w.length; p++) { r -= w[p]; if (r <= 0) return p; }
  return 0;
}
