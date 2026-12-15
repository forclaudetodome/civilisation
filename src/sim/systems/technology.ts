import type { Ctx } from '../context';
import type { Civ, SimState } from '../state';
import { BASE_FX, type Fx } from '../fx';
import { TECHS, TECH_COUNT, TECH_REQ_IDX, ERA_TECH_COUNT, techCost, eraCost, TECH_INDEX, IS_ALIEN, type Tech } from '../techs';
import { ERAS, Res } from '../types';
import { GOVS } from '../government';

/** Derive a civilisation's effect multipliers from its known technologies and its spending. */
export function computeFx(civ: Civ): Fx {
  const fx: Fx = { ...BASE_FX };
  for (let i = 0; i < TECH_COUNT; i++) {
    if (!civ.techs[i]) continue;
    const e = TECHS[i].fx;
    if (e.farmYield) fx.farmYield *= e.farmYield;
    if (e.foodPerWorker) fx.foodPerWorker *= e.foodPerWorker;
    if (e.productivity) fx.productivity *= e.productivity;
    if (e.mining) fx.mining *= e.mining;
    if (e.manufacturing) fx.manufacturing *= e.manufacturing;
    if (e.research) fx.research *= e.research;
    if (e.transport) fx.transport *= e.transport;
    if (e.military) fx.military *= e.military;
    if (e.fishing) fx.fishing *= e.fishing;
    if (e.health) fx.health += e.health;
    if (e.sanitation) fx.sanitation += e.sanitation;
    if (e.urbanCap) fx.urbanCap += e.urbanCap;
    if (e.admin) fx.admin += e.admin;
    if (e.literacy) fx.literacy += e.literacy;
    if (e.birthControl) fx.birthControl += e.birthControl;
    if (e.pollution) fx.pollution += e.pollution;
    if (e.navRange) fx.navRange = Math.max(fx.navRange, e.navRange);
    if (e.energyTier) fx.energyTier = Math.max(fx.energyTier, e.energyTier);
    if (e.reach) fx.reach = Math.max(fx.reach, e.reach);
    if (e.interception) fx.interception += e.interception;
    if (e.geoengineering) fx.geoengineering += e.geoengineering;
    if (e.foodResilience) fx.foodResilience += e.foodResilience;
    if (e.deflection) fx.deflection = Math.max(fx.deflection, e.deflection);
  }
  fx.interception = Math.min(0.85, fx.interception);
  fx.geoengineering = Math.min(1, fx.geoengineering);
  fx.foodResilience = Math.min(0.8, fx.foodResilience);
  // public health spending and wealth extend life expectancy beyond what technology alone allows
  fx.health = Math.min(0.97, fx.health + civ.health);
  fx.sanitation = Math.min(0.95, fx.sanitation);
  fx.urbanCap = Math.min(0.92, fx.urbanCap);
  fx.pollution = Math.max(0.01, fx.pollution);
  return fx;
}

export function hasTech(civ: Civ, id: string) { return civ.techs[TECH_INDEX[id]] === 1; }

export function eraOf(civ: Civ): number {
  let era = 0;
  for (let e = 1; e < ERAS.length; e++) {
    let k = 0;
    for (let i = 0; i < TECH_COUNT; i++) if (TECHS[i].era === e && civ.techs[i] && !IS_ALIEN[i]) k++;
    if (k / ERA_TECH_COUNT[e] >= 0.4) era = e; else break;
  }
  return era;
}
export function techScoreOf(civ: Civ): number {
  let s = 0;
  for (let i = 0; i < TECH_COUNT; i++) if (civ.techs[i]) s += TECHS[i].era;
  return s;
}

const XENO_ROOT = TECH_INDEX.xenostudy;
/** Whether a technology can be researched now. The root of alien technology needs an artefact (or, through contacts, someone who knows it). */
export function canResearch(civ: Civ, i: number, viaContact = false): boolean {
  if (civ.techs[i] || civ.banned[i]) return false;
  if (i === XENO_ROOT && !civ.xenoAccess && !viaContact) return false;
  for (const r of TECH_REQ_IDX[i]) if (!civ.techs[r]) return false;
  return true;
}

function resourceOk(civ: Civ, t: Tech): boolean {
  if (!t.res) return true;
  return t.res.every((r) => (civ.resources[r] ?? 0) > 0);
}

/** Grant a technology (discovery, diffusion, conquest or intervention). */
export function grantTech(ctx: Ctx, civ: Civ, i: number, how: 'discovered' | 'adopted' | 'granted' | 'seized') {
  if (civ.techs[i]) return;
  civ.techs[i] = 1;
  civ.research[i] = 0;
  const t = TECHS[i];
  const s = ctx.s;
  const firstEver = !s.civs.some((c) => c !== civ && c.techs[i]);
  const prevEra = civ.era;
  civ.era = eraOf(civ);
  civ.techScore = techScoreOf(civ);
  civ.fx = computeFx(civ);
  if (how === 'discovered' || how === 'granted') {
    const imp = firstEver && t.era >= 2 ? 3 : t.era >= 6 ? 2 : 1;
    ctx.emit('tech', how === 'granted' ? 2 : (imp as 1 | 2 | 3),
      firstEver ? `${t.name} invented in ${civ.name}` : `${civ.name} develops ${t.name}`,
      `${t.desc}${firstEver ? ' This is a world first.' : ''}${how === 'granted' ? ' (Introduced by the overseer.)' : ''}`, [civ.id], civ.capital);
  }
  if (civ.era > prevEra && civ.era >= 2) {
    const eraFirst = !s.civs.some((c) => c !== civ && c.alive && c.era >= civ.era);
    ctx.emit('tech', eraFirst && civ.era >= 3 ? 3 : 2, `${civ.name} enters the ${ERAS[civ.era]}`,
      eraFirst ? `${civ.name} is the first civilisation to reach the ${ERAS[civ.era]}.` : `${civ.name} has adopted most ${ERAS[civ.era]} technologies.`, [civ.id], civ.capital);
    if (ERAS[civ.era] === 'Industrial') ctx.emit('economy', 3, `${civ.name} industrialises`, `Steam power and factories begin transforming ${civ.name}'s economy.`, [civ.id], civ.capital);
  }
}

/**
 * RESEARCH. Research capacity grows with population (sub-linearly), the share of people freed from
 * farming, education, cities, stability and institutions:
 *   RP = 0.4·(pop/10k)^0.55 · (0.3 + 0.9·nonAg) · (0.4 + edu/6) · (0.6 + 0.6·stability) · fx.research · (1 + 2·tech sector share)
 *        · √max(1, GDP per person / $1,000)
 * Points are spread over the three most favoured available technologies. Preferences follow
 * circumstances (coastal → navigation, at war → military, hungry → agriculture, resources → industry),
 * and technologies already known by contacts are favoured and cheaper (diffusion). Weights are scaled
 * by (reference cost / cost)^0.7 so that civilisations pursue ideas within reach rather than stalling.
 * Missing resources make a technology four times as costly. Discovery happens when progress ≥ cost.
 */
export function technologySystem(ctx: Ctx) {
  const s = ctx.s;
  for (const civ of s.civs) {
    if (!civ.alive) continue;
    const nonAg = 1 - civ.agShare;
    const techShare = civ.gdp > 0 ? civ.sectors[7] / civ.gdp : 0;
    const rp = 0.4 * Math.pow(civ.pop / 1e4, 0.55) * (0.3 + 0.9 * nonAg) * (0.4 + civ.education / 6) * (0.6 + 0.6 * civ.stability)
      * civ.fx.research * (1 + 2 * techShare)
      // rich societies fund universities, laboratories and R&D far beyond what population alone suggests
      * Math.sqrt(Math.max(1, civ.gdpPC / 1000));
    const boosted = s.year < civ.boostUntil ? rp * civ.researchBoost : rp;
    civ.researchRate = boosted;
    const contacts = contactsOf(s, civ);
    const cands: { i: number; w: number; cost: number }[] = [];
    for (let i = 0; i < TECH_COUNT; i++) {
      if (!canResearch(civ, i)) continue;
      const t = TECHS[i];
      let known = 0;
      for (const c of contacts) if (s.civs[c.id].techs[i]) known += c.w;
      known = Math.min(1, known);
      let cost = (t.alien ? alienCost(civ) : techCost(t)) * (1 - 0.6 * known) * (resourceOk(civ, t) ? 1 : 4);
      // Era gap: things far ahead of the civ's era are much harder (alien knowledge is studied at the civilisation's own level)
      if (t.era > civ.era + 1 && !t.alien) cost *= Math.pow(3, t.era - civ.era - 1);
      let w = 1 + known * 2 + preference(s, civ, t);
      if (w <= 0) continue;
      if (!resourceOk(civ, t)) w *= 0.3;
      // researchers favour what is within reach: far more expensive ideas are pursued less
      w *= Math.min(1.5, Math.pow(eraCost(civ.era + 1) / cost, 0.7));
      cands.push({ i, w, cost });
    }
    if (!cands.length) continue;
    cands.sort((a, b) => b.w - a.w);
    const top = cands.slice(0, 3);
    const tw = top.reduce((a, c) => a + c.w, 0);
    civ.focus = TECHS[top[0].i].name;
    for (const c of top) {
      civ.research[c.i] += boosted * (c.w / tw);
      if (civ.research[c.i] >= c.cost) {
        const known = contacts.some((k) => s.civs[k.id].techs[c.i]);
        grantTech(ctx, civ, c.i, known ? 'adopted' : 'discovered');
      }
    }
    // passive diffusion of everything contacts know (slow): learning by observation & trade
    for (const c of contacts) {
      const o = s.civs[c.id];
      for (let i = 0; i < TECH_COUNT; i++) {
        if (!o.techs[i] || !canResearch(civ, i, true)) continue;
        civ.research[i] += (IS_ALIEN[i] ? alienCost(civ) : techCost(TECHS[i])) * 0.004 * c.w * (0.5 + civ.education / 8);
      }
    }
  }
}

/**
 * Why a state would want the bomb: hostile neighbours or rivals that already have it, a militaristic regime,
 * or being at war. Non-nuclear members of a non-proliferation treaty do not pursue it at all.
 */
function nuclearMotive(s: SimState, civ: Civ): number {
  if (s.treaties.some((t) => t.end === null && (t.kind === 'non-proliferation' || t.kind === 'disarmament') && t.members.includes(civ.id))) return -10;
  let m = 0.2 + GOVS[civ.government].militarism * 0.8 + (civ.atWar > 0 ? 0.5 : 0);
  for (const [k, r] of Object.entries(s.relations)) {
    if (r.opinion > -0.2) continue;
    const [a, b] = k.split(':').map(Number);
    const other = a === civ.id ? b : b === civ.id ? a : -1;
    if (other >= 0 && s.civs[other].alive && s.civs[other].warheads > 0) { m += 1.5; break; }
  }
  return m;
}

/**
 * Loss of knowledge after a catastrophe: the most advanced technologies that nothing else depends on are forgotten
 * (factories, laboratories and the people who ran them are gone). They can be rediscovered, usually faster, from contacts.
 */
export function forgetTechs(ctx: Ctx, civ: Civ, count: number): string[] {
  const lost: string[] = [];
  for (let k = 0; k < count; k++) {
    let best = -1, bestEra = -1;
    for (let i = 0; i < TECH_COUNT; i++) {
      if (!civ.techs[i] || IS_ALIEN[i] || TECHS[i].era < 7) continue;
      // a leaf: no other known technology requires it
      let leaf = true;
      for (let j = 0; j < TECH_COUNT && leaf; j++) if (civ.techs[j] && TECH_REQ_IDX[j].includes(i)) leaf = false;
      if (!leaf) continue;
      const e = TECHS[i].era + ctx.rng.next() * 0.9;
      if (e > bestEra) { bestEra = e; best = i; }
    }
    if (best < 0) break;
    civ.techs[best] = 0; civ.research[best] = 0;
    lost.push(TECHS[best].name);
  }
  if (lost.length) { civ.era = eraOf(civ); civ.techScore = techScoreOf(civ); civ.fx = computeFx(civ); }
  return lost;
}

/** Contact weights with other civilisations: shared borders, sea links and (phase 4) trade partners. Cached per year. */
const contactCache = new WeakMap<SimState, { year: number; map: Map<number, { id: number; w: number }[]> }>();
export function contactsOf(s: SimState, civ: Civ): { id: number; w: number }[] {
  let c = contactCache.get(s);
  if (!c || c.year !== s.year) { c = { year: s.year, map: computeContacts(s) }; contactCache.set(s, c); }
  return c.map.get(civ.id) ?? [];
}
function computeContacts(s: SimState): Map<number, { id: number; w: number }[]> {
  const pr = s.prov, geo = s.world.provinces;
  const acc = new Map<number, Map<number, number>>();
  const add = (a: number, b: number, w: number) => {
    let m = acc.get(a); if (!m) acc.set(a, (m = new Map()));
    m.set(b, (m.get(b) ?? 0) + w);
  };
  for (let p = 0; p < pr.owner.length; p++) {
    const a = pr.owner[p]; if (a < 0) continue;
    const g = geo[p];
    for (const n of g.neighbors) { const o = pr.owner[n]; if (o >= 0 && o !== a) add(a, o, 0.12); }
    const nav = s.civs[a].fx.navRange;
    for (let k = 0; k < g.seaLinks.length; k++) if (g.seaDist[k] <= nav) { const o = pr.owner[g.seaLinks[k]]; if (o >= 0 && o !== a) add(a, o, 0.06); }
  }
  // trade partners exchange ideas in proportion to how much their trade matters to the smaller economy
  for (const t of s.tradeLinks) {
    const small = Math.max(1, Math.min(s.civs[t.a].gdp, s.civs[t.b].gdp));
    const w = Math.min(0.3, 0.05 + 2 * t.volume / small);
    add(t.a, t.b, w); add(t.b, t.a, w);
  }
  const out = new Map<number, { id: number; w: number }[]>();
  for (const [a, m] of acc) out.set(a, [...m.entries()].filter(([id]) => s.civs[id].alive).map(([id, w]) => ({ id, w: Math.min(0.8, w) })));
  return out;
}

/** Alien technology costs 80% of a technology of the civilisation's own era, whatever its nominal era. */
export const alienCost = (civ: Civ) => eraCost(Math.max(3, civ.era)) * 0.8;

function preference(s: SimState, civ: Civ, t: Tech): number {
  const cap = s.world.provinces[civ.capital];
  const cul = s.cultures[civ.culture]?.traits ?? [0, 0, 0, 0, 0];
  if (t.alien) return civ.xenoAccess ? 5 : 0.5;
  if (t.id === 'nukes') return nuclearMotive(s, civ);
  switch (t.cat) {
    case 'Agriculture': return civ.agShare > 0.6 ? 0.8 : 0.3;
    case 'Navigation': return cap?.coastal ? 0.6 + cul[2] * 0.3 : -0.4;
    case 'Military': return 0.2 + cul[1] * 0.5 + civ.warExhaustion;
    case 'Mathematics': case 'Writing': return 0.4 + cul[4] * 0.3;
    case 'Metallurgy': return ((civ.resources[Res.Iron] ?? 0) + (civ.resources[Res.Copper] ?? 0) > 0 ? 0.5 : 0);
    case 'Energy': return (civ.resources[Res.Coal] ?? 0) > 0 ? 0.6 : 0.1;
    case 'Medicine': return civ.urban * 1.5;
    case 'Manufacturing': return 0.3 + cul[2] * 0.3;
    default: return 0.2;
  }
}

/** Starting technologies for a civilisation at a given era (used by scenarios). */
export function grantEra(civ: Civ, era: number, completeness: number, rng: { next(): number }) {
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < TECH_COUNT; i++) {
      const t = TECHS[i];
      if (civ.techs[i] || t.era > era || t.alien) continue;
      if (!TECH_REQ_IDX[i].every((r) => civ.techs[r])) continue;
      if (t.era < era || rng.next() < completeness) civ.techs[i] = 1;
    }
  }
  civ.era = eraOf(civ); civ.techScore = techScoreOf(civ); civ.fx = computeFx(civ);
}
