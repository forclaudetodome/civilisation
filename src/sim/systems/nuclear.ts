import { plural } from '../text';
import type { Ctx } from '../context';
import type { Civ, SimState, Treaty, TreatyKind, War } from '../state';
import { GOVS } from '../government';
import { dist } from '../grid';
import { Res } from '../types';
import { TECH_INDEX } from '../techs';
import { declareWar } from './war';
import { atWarWith, peekRel, rel } from './relations';
import { forgetTechs } from './technology';

/**
 * WEAPONS OF MASS DESTRUCTION: arsenals, arms races, deterrence, treaties and nuclear war.
 *
 * Arsenals. A state that knows Nuclear Weapons and can obtain uranium builds warheads towards a target:
 *   target = min(GDP / $3bn, max(minimum deterrent, 1.1 × the largest arsenal of a hostile power that can reach it))
 * where the minimum deterrent (10–25 warheads) is wanted by any state facing a hostile nuclear power, by
 * militaristic regimes with hostile neighbours, and by great powers (target ≥ 300) at war — but not by a state
 * sheltered by a nuclear ally or overlord. A new programme yields its first bomb with p = 8% a year (≈ 12 years).
 * Arsenals move 15% a year towards the target; without a treaty an established power draws down by at most 3% of
 * its arsenal per target step, so arsenals are sticky. Two hostile powers that keep matching each other are in an
 * arms race; treaties cap or abolish arsenals.
 *
 * Deterrence. Attacking a nuclear power that can reach you is much less attractive (war declarations weigh it at
 * 15%, or 25% between two nuclear powers). In war a state uses nuclear weapons only when it is losing badly:
 *   p(first use) = 0.06 · desperation · (0.5 + militarism) · (1 − 0.8·taboo) · (0.25 if the enemy can retaliate)
 *                  · (0.4 for democracies, republics and federations) · (1.5 if unstable)
 * Retaliation follows with probability 0.6–0.95 and may escalate from limited strikes to an all-out exchange.
 * Peacetime crises between hostile nuclear powers occur with p = 0.4%·(0.6 + militarism)·(1.5 in an arms race) a year;
 * a crisis ends in a launch with p = 12%·(1 − 0.6·taboo)·(0.6 + the hawk's militarism), otherwise relations improve.
 *
 * Effects. Each warhead that gets through (missile shields intercept some) burns cities: in a region hit by n warheads
 *   urban deaths = urban pop × 0.65·(1 − e^(−n/3)),  rural deaths = rural pop × 0.2·(1 − e^(−n/15)),
 * capital and infrastructure are destroyed, fallout contaminates the region and its neighbours (raising mortality and
 * cutting food output, decaying ~15% a year), and burning cities loft ~0.11 Tg of soot per warhead into the
 * stratosphere. The climate system turns soot into cooling and darkness (nuclear winter), which cuts harvests
 * everywhere. States that lose much of their urban population lose their most advanced technologies. Famine,
 * instability, revolutions and collapse then follow from the ordinary rules, and so does the slow recovery.
 *
 * The nuclear taboo grows by 0.4% a year while nuclear weapons exist unused (up to 0.8); limited use halves it, while a
 * war with 60 or more detonations makes survivors swear "never again" (taboo 0.9) and makes disarmament treaties likely.
 */

export const isNuclear = (c: Civ) => c.alive && c.warheads >= 1;
const FREE = new Set(['democracy', 'republic', 'federation']);
/** Yearly chance that a weapons programme produces its first bomb (about 12 years on average). */
const PROGRAMME_P = 0.08;

/** Whether a nuclear ally or overlord that is not itself a threat shelters `civ`. */
function underUmbrella(s: SimState, civ: Civ, threats: Civ[]): boolean {
  const lord = civ.overlord >= 0 ? s.civs[civ.overlord] : null;
  if (lord && isNuclear(lord) && !threats.includes(lord)) return true;
  for (const o of s.civs) if (o !== civ && isNuclear(o) && !threats.includes(o) && peekRel(s, civ.id, o.id)?.alliance) return true;
  return false;
}
const REGIONAL_REACH = 60; // tiles: bombers and short-range missiles

/** Whether `a` can deliver warheads to `b`'s territory. */
export function canReach(s: SimState, a: Civ, b: Civ): boolean {
  if (a.fx.reach >= 2) return true;
  if (a.fx.reach < 1) return false;
  const ga = s.world.provinces[a.capital], gb = s.world.provinces[b.capital];
  return !!ga && !!gb && dist(ga.cx, ga.cy, gb.cx, gb.cy, s.world.W) <= REGIONAL_REACH * 1.5;
}

function activeTreaties(s: SimState, civ: number, kind?: TreatyKind): Treaty[] {
  return s.treaties.filter((t) => t.end === null && t.members.includes(civ) && (!kind || t.kind === kind));
}

/** Hostile nuclear powers that can reach `civ`, with their arsenals. */
function nuclearThreats(s: SimState, civ: Civ): Civ[] {
  const out: Civ[] = [];
  // a state without the bomb feels threatened only by open enmity; an armed one also by mere rivalry
  const minOp = isNuclear(civ) ? -0.25 : -0.5;
  for (const h of hostilesOf(s, civ.id)) {
    const o = s.civs[h.other];
    if (isNuclear(o) && h.opinion < minOp && !peekRel(s, civ.id, o.id)?.alliance && canReach(s, o, civ)) out.push(o);
  }
  if (civ.atWar > 0) for (const o of s.civs) if (o !== civ && isNuclear(o) && !out.includes(o) && atWarWith(s, civ.id, o.id) && canReach(s, o, civ)) out.push(o);
  return out;
}

/** For each civilisation, the others it is on bad terms with (opinion below −0.2). Cached per year. */
const hostileCache = new WeakMap<SimState, { year: number; map: Map<number, { other: number; opinion: number }[]> }>();
export function hostilesOf(s: SimState, id: number): { other: number; opinion: number }[] {
  let c = hostileCache.get(s);
  if (!c || c.year !== s.year) {
    const map = new Map<number, { other: number; opinion: number }[]>();
    for (const k in s.relations) {
      const r = s.relations[k];
      if (r.opinion > -0.2) continue;
      const i = k.indexOf(':'), a = +k.slice(0, i), b = +k.slice(i + 1);
      if (!s.civs[a].alive || !s.civs[b].alive) continue;
      (map.get(a) ?? map.set(a, []).get(a)!).push({ other: b, opinion: r.opinion });
      (map.get(b) ?? map.set(b, []).get(b)!).push({ other: a, opinion: r.opinion });
    }
    c = { year: s.year, map };
    hostileCache.set(s, c);
  }
  return c.map.get(id) ?? [];
}

const cityOf = (s: SimState, civ: Civ) => s.cityNames[civ.capital] || civ.name;

/** Yearly. Runs after the war system. */
export function nuclearSystem(ctx: Ctx) {
  const s = ctx.s;
  const nuc = s.nuclear;
  // the norm against use grows with every year in which nuclear weapons exist and are not used
  if (s.civs.some(isNuclear) && s.year - (nuc.lastUse ?? -1e9) > 1) nuc.taboo = Math.min(0.8, nuc.taboo + 0.004);
  arsenals(ctx);
  if (((s.year % 5) + 5) % 5 === 2) treaties(ctx);
  treatyBreaches(ctx);
  crises(ctx);
  wartimeUse(ctx);
  // fallout decays (short-lived isotopes first, then a slower tail)
  const f = s.prov.fallout;
  for (let p = 0; p < f.length; p++) if (f[p] > 0) { f[p] *= f[p] > 0.3 ? 0.8 : 0.88; if (f[p] < 0.01) f[p] = 0; }
  if (s.strikes.length && s.strikes[0].year < s.year - 60) s.strikes = s.strikes.filter((x) => x.kind === 'impact' || x.year >= s.year - 60);
}

function arsenals(ctx: Ctx) {
  const s = ctx.s;
  const nukes = TECH_INDEX.nukes;
  for (const civ of s.civs) {
    if (!civ.alive) { civ.warheads = 0; continue; }
    if (!civ.techs[nukes]) { if (civ.warheads > 0) civ.warheads = Math.max(0, civ.warheads * 0.9 - 1); continue; }
    const threats = nuclearThreats(s, civ);
    const threat = Math.max(0, ...threats.map((t) => t.warheads));
    const mil = GOVS[civ.government].militarism;
    const cul = (s.cultures[civ.culture]?.traits[1] ?? 0);
    const hostile = hostilesOf(s, civ.id).some((h) => h.opinion < -0.3);
    // free states want the bomb only under nuclear threat; militaristic regimes also want it against hostile neighbours
    let wants = threats.length > 0 || (!FREE.has(civ.government) && hostile && mil + 0.3 * cul > 0.6);
    const cap = civ.gdp / 3e9 * (0.6 + mil);
    // a great power at war builds the bomb whatever its government
    if (civ.atWar > 0 && cap >= 300) wants = true;
    // a state sheltered by a nuclear ally or overlord (a nuclear umbrella) does not start a programme of its own
    if (wants && civ.warheads < 1 && underUmbrella(s, civ, threats)) wants = false;
    const deterrent = wants ? 10 + 15 * mil : 0;
    // against a hostile power, aim to outnumber it: two rivals doing so spiral upwards (an arms race)
    let target = wants ? Math.min(cap, Math.max(deterrent, threat * 1.3)) : 0;
    // arsenals are sticky: without a treaty, an established power draws down slowly rather than disarming
    if (civ.warheads >= 1) target = Math.max(target, civ.warheads * 0.97);
    for (const t of activeTreaties(s, civ.id)) {
      if (t.kind === 'limitation') target = Math.min(target, t.cap);
      else if (t.kind === 'disarmament') target = 0;
      else if (t.kind === 'non-proliferation' && civ.nuclearSince === null) target = 0;
    }
    const hasU = (civ.resources[Res.Uranium] ?? 0) > 0;
    const before = civ.warheads;
    let d = (target - civ.warheads) * 0.15;
    if (d > 0) { if (!hasU) d = 0; d = Math.min(d, Math.max(1, cap * 0.08)); if (target >= 1 && civ.warheads < 1 && d > 0) d = civ.nuclearSince === null && !ctx.rng.chance(PROGRAMME_P) ? 0 : Math.max(d, 1); }
    else d = Math.max(d, -civ.warheads * 0.08 - 1);
    civ.warheads = Math.max(0, civ.warheads + d);
    if (civ.warheads < 0.5 && d < 0) civ.warheads = 0;
    if (before < 1 && civ.warheads >= 1) {
      const first = civ.nuclearSince === null;
      civ.nuclearSince ??= s.year;
      const powers = s.civs.filter(isNuclear).length;
      ctx.emit('war', 3, first ? `${civ.name} tests a nuclear weapon` : `${civ.name} rearms with nuclear weapons`,
        `${civ.name} becomes ${powers === 1 ? 'the first nuclear power in history' : `the world's ${ordinal(powers)} nuclear power`}${threats.length ? `, citing the threat from ${threats[0].name}` : ''}.`, [civ.id], civ.capital);
    }
    if (before >= 1 && civ.warheads < 1) ctx.emit('diplomacy', 2, `${civ.name} gives up nuclear weapons`, `The last ${civ.adjective} warheads are dismantled.`, [civ.id], civ.capital);
    // arms races: hostile nuclear powers building up against each other
    for (const t of threats) {
      const r = rel(s, civ.id, t.id);
      if (!(r.armsRace && r.armsRace > 0) && !(r.armsRace && s.year + r.armsRace < 40) && d > 0.5 && civ.warheads > 15 && t.warheads > 15 && !activeTreaties(s, civ.id, 'limitation').some((x) => x.members.includes(t.id))) {
        r.armsRace = s.year;
        ctx.emit('war', 2, `Arms race between ${civ.name} and ${t.name}`, `Each side builds more warheads to match the other (${Math.round(civ.warheads)} and ${Math.round(t.warheads)}).`, [civ.id, t.id], civ.capital);
      }
    }
  }
  // a race ends when relations thaw (remembered as minus the year it ended, so it is not announced again at once)
  for (const r of Object.values(s.relations)) if (r.armsRace && r.armsRace > 0 && r.opinion > 0.15) r.armsRace = -s.year;
}

const ordinal = (n: number) => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;

function newTreaty(ctx: Ctx, kind: TreatyKind, members: number[], cap: number, host: Civ): Treaty {
  const s = ctx.s;
  const label = kind === 'limitation' ? 'Arms Limitation Treaty' : kind === 'non-proliferation' ? 'Non-Proliferation Treaty' : 'Treaty on the Abolition of Nuclear Weapons';
  const t: Treaty = { id: s.treaties.length, name: `${cityOf(s, host)} ${label}`, kind, members, start: s.year, end: null, cap, outcome: '' };
  s.treaties.push(t);
  return t;
}

/** Every five years: limitation between rivals, non-proliferation, and disarmament. */
function treaties(ctx: Ctx) {
  const s = ctx.s, rng = ctx.rng;
  const powers = s.civs.filter(isNuclear);
  if (!powers.length) return;
  // bilateral limitation (at most one new treaty per round)
  limitation: for (let i = 0; i < powers.length; i++) for (let j = i + 1; j < powers.length; j++) {
    const a = powers[i], b = powers[j];
    const r = peekRel(s, a.id, b.id);
    if (!r || atWarWith(s, a.id, b.id) || r.opinion < -0.45) continue;
    if (a.warheads < 150 || b.warheads < 150) continue;
    if (activeTreaties(s, a.id, 'limitation').some((t) => t.members.includes(b.id))) continue;
    const burden = Math.min(1, (a.warheads + b.warheads) / Math.max(1, (a.gdp + b.gdp) / 3e9));
    const p = 0.06 + 0.12 * Number(FREE.has(a.government) && FREE.has(b.government)) + (r.crisis && s.year - r.crisis < 15 ? 0.3 : 0) + 0.15 * burden + 0.1 * s.nuclear.taboo;
    if (!rng.chance(p)) continue;
    const cap = Math.round(Math.max(20, 0.65 * Math.min(a.warheads, b.warheads)));
    const t = newTreaty(ctx, 'limitation', [a.id, b.id], cap, rng.chance(0.5) ? a : b);
    r.armsRace = -s.year; r.opinion = Math.min(1, r.opinion + 0.1);
    ctx.emit('diplomacy', 3, `${t.name} signed`, `${a.name} and ${b.name} agree to cut their arsenals to ${cap} warheads each${r.crisis && s.year - r.crisis < 15 ? ', sobered by their recent crisis' : ''}.`, [a.id, b.id], a.capital);
    break limitation;
  }
  // non-proliferation
  const npt = s.treaties.find((t) => t.end === null && t.kind === 'non-proliferation');
  if (!npt && s.year - Math.min(...powers.map((c) => c.nuclearSince ?? s.year)) >= 5 && rng.chance(0.25 + 0.25 * s.nuclear.taboo)) {
    const members: number[] = [];
    for (const c of s.civs) {
      if (!c.alive) continue;
      const threatened = nuclearThreats(s, c).length > 0;
      const p = isNuclear(c) ? 0.85 : threatened ? 0.3 : 0.85 - 0.4 * GOVS[c.government].militarism;
      if (rng.chance(p)) members.push(c.id);
    }
    if (members.length >= 3 && members.some((id) => !isNuclear(s.civs[id]))) {
      const host = s.civs[members.find((id) => isNuclear(s.civs[id])) ?? members[0]];
      const t = newTreaty(ctx, 'non-proliferation', members, 0, host);
      ctx.emit('diplomacy', 3, `${t.name} signed`, `${plural(members.length, 'state')} agree that no further countries should acquire nuclear weapons. ${s.civs.filter((c) => c.alive).length - members.length} stay outside it.`, members.slice(0, 8), host.capital);
    }
  } else if (npt) {
    // newcomers sign up
    for (const c of s.civs) if (c.alive && !npt.members.includes(c.id) && !isNuclear(c) && !nuclearThreats(s, c).length && rng.chance(0.15)) npt.members.push(c.id);
  }
  // disarmament: after a nuclear war ("never again"), or among powers that trust each other
  if (!s.treaties.some((t) => t.end === null && t.kind === 'disarmament')) {
    const afterWar = s.nuclear.lastUse !== null && s.year - s.nuclear.lastUse < 80 && s.nuclear.detonations > 30;
    let minOp = 1;
    for (let i = 0; i < powers.length; i++) for (let j = i + 1; j < powers.length; j++) minOp = Math.min(minOp, peekRel(s, powers[i].id, powers[j].id)?.opinion ?? 0);
    const willing = powers.every((c) => c.stability > 0.35 && (GOVS[c.government].militarism < 0.6 || afterWar));
    const p = afterWar ? 0.35 : minOp > 0.3 && willing ? 0.08 * s.nuclear.taboo : 0;
    if (willing && powers.every((c) => c.atWar === 0) && rng.chance(p)) {
      const members = s.civs.filter((c) => c.alive && (isNuclear(c) || rng.chance(0.8))).map((c) => c.id);
      const t = newTreaty(ctx, 'disarmament', members, 0, powers[0]);
      ctx.emit('diplomacy', 3, `${t.name} signed`, `${afterWar ? 'Haunted by the nuclear war, ' : ''}${powers.map((c) => c.name).join(', ')} agree to dismantle every nuclear weapon.`, members.slice(0, 8), powers[0].capital);
    }
  }
}

function endTreaty(ctx: Ctx, t: Treaty, by: Civ, why: string) {
  t.end = ctx.s.year; t.outcome = `${by.name} withdrew: ${why}`;
  ctx.emit('diplomacy', t.kind === 'limitation' ? 2 : 3, `${by.name} leaves the ${t.name}`, `${by.name} withdraws ${why}.`, [by.id, ...t.members.filter((m) => m !== by.id).slice(0, 4)], by.capital);
}

function treatyBreaches(ctx: Ctx) {
  const s = ctx.s, rng = ctx.rng;
  for (const t of s.treaties) {
    if (t.end !== null) continue;
    t.members = t.members.filter((id) => s.civs[id].alive);
    if (t.kind === 'limitation') {
      if (t.members.length < 2) { t.end = s.year; t.outcome = 'A signatory ceased to exist.'; continue; }
      const [a, b] = t.members.map((id) => s.civs[id]);
      const r = peekRel(s, a.id, b.id);
      if (atWarWith(s, a.id, b.id)) endTreaty(ctx, t, a, `as war breaks out with ${b.name}`);
      else if (r && r.opinion < -0.6 && rng.chance(0.08)) endTreaty(ctx, t, rng.chance(0.5) ? a : b, 'amid mounting hostility');
      continue;
    }
    // non-proliferation and disarmament: a member facing a hostile nuclear power outside the treaty may leave
    for (const id of t.members) {
      const c = s.civs[id];
      if (t.kind === 'non-proliferation' && isNuclear(c)) continue;
      const threats = nuclearThreats(s, c).filter((o) => !t.members.includes(o.id));
      if (threats.length && !underUmbrella(s, c, threats) && rng.chance(t.kind === 'disarmament' ? 0.06 : 0.04 * (0.5 + GOVS[c.government].militarism))) {
        t.members = t.members.filter((m) => m !== id);
        ctx.emit('diplomacy', 3, `${c.name} leaves the ${t.name}`, `${c.name} withdraws, unwilling to stay unarmed while ${threats[0].name} holds nuclear weapons.`, [c.id, threats[0].id], c.capital);
        break;
      }
    }
    if (t.members.length < 2) { t.end = s.year; t.outcome = 'Too few members remained.'; continue; }
    if (t.kind === 'disarmament' && !t.outcome && !s.civs.some(isNuclear)) {
      t.outcome = 'All nuclear weapons dismantled.';
      ctx.emit('diplomacy', 3, 'The last nuclear weapon is dismantled', 'For the first time since the bomb was invented, no state holds a nuclear weapon.', [], -1);
    }
  }
}

/** Peacetime crises between hostile nuclear powers; a few escalate. */
function crises(ctx: Ctx) {
  const s = ctx.s, rng = ctx.rng;
  const powers = s.civs.filter((c) => isNuclear(c) && c.warheads >= 5);
  for (let i = 0; i < powers.length; i++) for (let j = i + 1; j < powers.length; j++) {
    const a = powers[i], b = powers[j];
    const r = peekRel(s, a.id, b.id);
    if (!r || r.opinion > -0.3 || atWarWith(s, a.id, b.id) || (r.crisis && s.year - r.crisis < 8)) continue;
    if (!canReach(s, a, b) && !canReach(s, b, a)) continue;
    const mil = (GOVS[a.government].militarism + GOVS[b.government].militarism) / 2;
    if (rng.chance(0.004 * (0.6 + mil) * (r.armsRace ? 1.5 : 1) * (1.4 - 0.6 * s.nuclear.taboo))) nuclearCrisis(ctx, a, b, 0.12);
  }
}

/** A nuclear stand-off. `escalation` is the chance it ends in a strike rather than a climb-down. */
export function nuclearCrisis(ctx: Ctx, a: Civ, b: Civ, escalation: number): boolean {
  const s = ctx.s, rng = ctx.rng;
  const r = rel(s, a.id, b.id);
  r.crisis = s.year;
  s.nuclear.crises++;
  const hawk = GOVS[a.government].militarism >= GOVS[b.government].militarism ? a : b;
  const dove = hawk === a ? b : a;
  const pEsc = escalation * (1 - 0.6 * s.nuclear.taboo) * (0.6 + GOVS[hawk.government].militarism);
  if (!rng.chance(pEsc)) {
    r.opinion = Math.min(1, r.opinion + 0.12);
    ctx.emit('war', 2, `Nuclear crisis between ${a.name} and ${b.name}`,
      `For days the world stands on the brink as ${a.name} (${Math.round(a.warheads)} warheads) and ${b.name} (${Math.round(b.warheads)}) put their forces on alert. Both sides step back.`, [a.id, b.id], a.capital);
    return false;
  }
  ctx.emit('war', 3, `Nuclear crisis between ${a.name} and ${b.name} spirals out of control`,
    `A stand-off between ${a.name} and ${b.name} ends with a launch order.`, [a.id, b.id], a.capital);
  r.truceUntil = -1e9; r.alliance = false;
  const w = atWarWith(s, a.id, b.id) ? s.wars.find((x) => x.end === null && ((x.attackers.includes(a.id) && x.defenders.includes(b.id)) || (x.attackers.includes(b.id) && x.defenders.includes(a.id))))! : declareWar(ctx, hawk, dove, 'conquest');
  launch(ctx, w, hawk, w.attackers.includes(hawk.id) ? w.defenders : w.attackers, 'limited', 0);
  return true;
}

/** Wartime decisions to use nuclear weapons. */
function wartimeUse(ctx: Ctx) {
  const s = ctx.s, rng = ctx.rng, pr = s.prov;
  for (const w of s.wars) {
    if (w.end !== null || s.year === w.start) continue;
    for (const sideIsA of [true, false]) {
      const mine = sideIsA ? w.attackers : w.defenders, theirs = sideIsA ? w.defenders : w.attackers;
      const score = sideIsA ? w.score : -w.score;
      for (const id of mine) {
        const c = s.civs[id];
        if (!isNuclear(c) || c.fx.reach < 1) continue;
        const enemies = theirs.map((e) => s.civs[e]).filter((e) => e.alive && canReach(s, c, e));
        if (!enemies.length) continue;
        // desperation: losing the war, the capital or much of the country
        let occ = 0;
        for (let p = 0; p < pr.owner.length; p++) if (pr.owner[p] === id && pr.controller[p] >= 0) occ += pr.pop[p];
        const capLost = pr.controller[c.capital] >= 0;
        const desperation = Math.max(0, Math.min(1, (-score - 0.12) / 0.45)) + (capLost ? 0.6 : 0) + (occ / Math.max(1, c.pop) > 0.3 ? 0.3 : 0);
        const struckBy = (w.nuclear ?? 0) > 0 && s.strikes.some((x) => x.year >= s.year - 1 && x.kind === 'nuclear' && theirs.includes(x.by) && mine.includes(pr.owner[x.province]));
        if (desperation <= 0 && !struckBy) continue;
        const retaliators = theirs.map((e) => s.civs[e]).filter((e) => isNuclear(e) && canReach(s, e, c));
        const deterred = retaliators.length ? (c.fx.interception > 0.5 ? 0.5 : 0.25) : 1;
        const mil = GOVS[c.government].militarism;
        let p = 0.06 * desperation * (0.5 + mil) * (1 - 0.8 * s.nuclear.taboo) * deterred * (FREE.has(c.government) ? 0.4 : 1) * (c.stability < 0.3 ? 1.5 : 1);
        if (struckBy) p = Math.max(p, 0.5);
        if (rng.chance(p)) launch(ctx, w, c, theirs, struckBy || rng.chance(0.15) ? 'full' : 'limited', 0);
      }
    }
  }
}

/**
 * Fire part of `c`'s arsenal at the enemy side. Limited strikes hit military targets and front-line regions;
 * a full strike hits cities. The targets may retaliate, and escalation can follow.
 */
export function launch(ctx: Ctx, w: War, c: Civ, enemyIds: number[], scale: 'limited' | 'full', depth: number) {
  if (depth === 0) aftermath.clear();
  fire(ctx, w, c, enemyIds, scale, depth);
  if (depth > 0) return;
  // when the missiles stop flying: states that lost much of their cities lose their most advanced knowledge
  for (const [id, loss] of aftermath) {
    const vc = ctx.s.civs[id];
    if (loss <= 0.3 || !vc.alive) continue;
    const lost = forgetTechs(ctx, vc, Math.round(Math.min(1, loss) * 8));
    if (lost.length) ctx.emit('tech', 3, `${vc.name} loses knowledge`, `With its cities in ruins, ${vc.name} can no longer sustain ${lost.slice(0, 4).join(', ')}${lost.length > 4 ? ` and ${lost.length - 4} more` : ''}.`, [vc.id], vc.capital);
  }
  aftermath.clear();
}
const aftermath = new Map<number, number>();

function fire(ctx: Ctx, w: War, c: Civ, enemyIds: number[], scale: 'limited' | 'full', depth: number) {
  const s = ctx.s, rng = ctx.rng, pr = s.prov, geo = s.world.provinces;
  if (c.warheads < 1) return;
  const n = Math.max(1, Math.round(c.warheads * (scale === 'full' ? rng.range(0.5, 0.85) : rng.range(0.03, 0.1))));
  const enemies = new Set(enemyIds.filter((e) => s.civs[e].alive && canReach(s, c, s.civs[e])));
  if (!enemies.size) return;
  // candidate targets: enemy-held regions (by controller), valued by urban population; fronts matter for limited strikes
  const mineCtl = (p: number) => (pr.controller[p] >= 0 ? pr.controller[p] : pr.owner[p]);
  const cands: { p: number; v: number }[] = [];
  for (let p = 0; p < pr.owner.length; p++) {
    const o = mineCtl(p);
    if (!enemies.has(o) || pr.pop[p] <= 0) continue;
    let v = Math.sqrt(pr.pop[p] * (0.2 + pr.urban[p]));
    if (scale === 'limited') {
      const front = geo[p].neighbors.some((q) => mineCtl(q) === c.id);
      v = front ? v * 3 : v * 0.3;
    }
    if (s.civs[o].capital === p) v *= scale === 'full' ? 3 : 0.5;
    cands.push({ p, v });
  }
  if (!cands.length) return;
  cands.sort((a, b) => b.v - a.v);
  const top = cands.slice(0, Math.max(1, Math.min(cands.length, Math.ceil(n / (scale === 'full' ? 4 : 2)))));
  const tv = top.reduce((a, x) => a + x.v, 0);
  c.warheads -= n;
  let deaths = 0, hits = 0, intercepted = 0;
  const victims = new Map<number, { deaths: number; urbanBefore: number }>();
  for (const { p, v } of top) {
    const owner = pr.owner[p];
    const share = Math.max(1, Math.round(n * v / tv));
    const defender = s.civs[owner];
    const through = Math.round(share * (1 - (defender?.fx.interception ?? 0) * rng.range(0.7, 1)));
    intercepted += share - through;
    if (through <= 0) continue;
    if (owner >= 0 && !victims.has(owner)) victims.set(owner, { deaths: 0, urbanBefore: s.civs[owner].urban * s.civs[owner].pop });
    const d = detonate(ctx, p, through, c.id);
    deaths += d; hits += through;
    if (owner >= 0) victims.get(owner)!.deaths += d;
  }
  w.nuclear = (w.nuclear ?? 0) + hits;
  w.casualties += deaths;
  const nuc = s.nuclear;
  const firstEver = nuc.firstUse === null;
  nuc.firstUse ??= s.year;
  nuc.lastUse = s.year;
  nuc.detonations += hits;
  // limited use erodes the norm; a war that burns many cities makes survivors swear "never again"
  nuc.taboo = (w.nuclear ?? 0) >= 60 ? Math.max(nuc.taboo, 0.9) : nuc.taboo * 0.5;
  // the world recoils from the first user
  for (const o of s.civs) if (o.alive && o !== c) { const r = peekRel(s, c.id, o.id); if (r) r.opinion = Math.max(-1, r.opinion - (enemies.has(o.id) ? 0.4 : 0.15)); }
  const names = [...victims.keys()].map((id) => s.civs[id].name);
  const kind = scale === 'limited' ? 'a limited nuclear strike' : hits >= 20 ? 'a massive nuclear strike' : 'a nuclear strike';
  ctx.emit('war', depth === 0 ? 3 : 2, `${firstEver ? 'First use of nuclear weapons: ' : ''}${c.name} launches ${kind}`,
    `${plural(hits, 'warhead')} strike ${names.join(', ') || 'the enemy'}${intercepted ? ` (${intercepted} intercepted)` : ''}; about ${Math.round(deaths).toLocaleString('en-GB')} people die at once.`,
    [c.id, ...victims.keys()], top[0].p);
  // consequences for the victims: shock and broken armies now; lost knowledge once the exchange is over
  for (const [id, v] of victims) {
    const vc = s.civs[id];
    const urbanLoss = v.urbanBefore > 0 ? Math.min(1, v.deaths * 0.8 / v.urbanBefore) : 0;
    vc.disasterShock = 1;
    vc.warExhaustion = Math.min(1, vc.warExhaustion + (scale === 'full' ? 0.6 : 0.25));
    vc.stability = Math.max(0, vc.stability - (scale === 'full' ? 0.3 : 0.1) * (0.5 + urbanLoss));
    vc.legitimacy = Math.max(0, vc.legitimacy - 0.15 * urbanLoss);
    vc.milStock *= scale === 'full' ? 0.5 : 0.85;
    vc.crisis = Math.min(0.3, vc.crisis + 0.3 * urbanLoss + 0.05);
    aftermath.set(id, (aftermath.get(id) ?? 0) + urbanLoss);
  }
  c.warExhaustion = Math.min(1, c.warExhaustion + 0.1);
  // retaliation and escalation
  if (depth >= 4) return;
  const mySide = w.attackers.includes(c.id) ? w.attackers : w.defenders;
  for (const id of [...victims.keys(), ...enemyIds.filter((e) => !victims.has(e))]) {
    const r = s.civs[id];
    if (!isNuclear(r) || !canReach(s, r, c)) continue;
    const pRet = scale === 'full' ? 0.95 : victims.has(id) ? 0.6 * (1 - 0.3 * s.nuclear.taboo) : 0.25;
    if (!rng.chance(pRet)) continue;
    const esc = scale === 'full' || rng.chance(0.35 + 0.1 * depth) ? 'full' : 'limited';
    fire(ctx, w, r, mySide, esc, depth + 1);
    if (!s.events.some((e) => e.year === s.year && e.title.startsWith('Nuclear exchange'))) {
      if (esc === 'full' || scale === 'full') nuc.exchanges++;
      ctx.emit('war', 3, `Nuclear exchange in the ${w.name}`, `${r.name} retaliates against ${c.name}. Deterrence has failed.`, [r.id, c.id], r.capital);
    }
  }
}

/** One region hit by `n` warheads. Returns deaths. */
export function detonate(ctx: Ctx, p: number, n: number, by: number, kind: 'nuclear' | 'impact' = 'nuclear'): number {
  const s = ctx.s, pr = s.prov, geo = s.world.provinces;
  const pop = pr.pop[p], urbanPop = pop * pr.urban[p];
  const deaths = urbanPop * 0.65 * (1 - Math.exp(-n / 3)) + (pop - urbanPop) * 0.2 * (1 - Math.exp(-n / 15));
  pr.pop[p] = Math.max(0, pop - deaths);
  pr.urban[p] *= Math.exp(-n / 5);
  pr.infra[p] *= Math.exp(-n / 4);
  pr.capital[p] *= Math.exp(-n / 3);
  pr.devastation[p] = 1;
  pr.fallout[p] = Math.min(1, pr.fallout[p] + n / 5);
  for (const q of geo[p].neighbors) pr.fallout[q] = Math.min(1, pr.fallout[q] + 0.3 * Math.min(1, n / 5));
  s.climate.soot += n * 0.11 * Math.min(1, 0.3 + pr.urban[p] * 1.5 + urbanPop / 2e6);
  s.strikes.push({ year: s.year, province: p, kind, by, warheads: n, deaths });
  return deaths;
}

/** Overseer: add or remove warheads. */
export function setArsenal(c: Civ, n: number, year: number) {
  c.warheads = Math.max(0, n);
  if (c.warheads >= 1) c.nuclearSince ??= year;
}
