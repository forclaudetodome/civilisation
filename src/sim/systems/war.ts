import { plural } from '../text';
import type { Ctx } from '../context';
import type { Civ, SimState, War, WarCause } from '../state';
import { GOVS } from '../government';
import { isNuclear, canReach } from './nuclear';
import { alliesOf, atWarWith, invalidateAdjacency, makeVassal, neighboursOf, peekRel, rel, vassalsOf, culturalHoldings, claimsOf } from './relations';

/**
 * WARFARE.
 *
 * Declaration: each year a state that is stable, at peace and not exhausted considers war with a
 * probability set by its government's and culture's militarism. It picks a hostile neighbour
 * (opinion < 0, no alliance, no truce) that its side outmatches by at least 25% (allies and vassals
 * counted), preferring populous, disliked targets and those of another faith.
 *
 * Fighting: every year battles are fought along the fronts (pairs of adjacent regions controlled by
 * opposite sides; sea links in range if there is no land front). The stronger side more often takes
 * the initiative. Each battle compares side strength × random factor (0.5–1.5); the defender gains
 * from mountains, its capital and infrastructure. The winner occupies the region. Battles kill
 * people, damage regions and destroy military capital, and raise war exhaustion.
 *
 * War score = share of the defenders' population under occupation − share of the attackers'.
 * Peace becomes likelier with exhaustion, time and a decisive score; the capture of the enemy
 * leader's capital forces capitulation. Winners annex occupied regions; a capitulating loser may be
 * annexed outright (if small) or made a vassal. Wars of independence and civil wars have their own
 * settlements. Outcomes are never fixed in advance.
 */

const WAR_NAMES: Record<WarCause, (a: Civ, d: Civ) => string> = {
  conquest: (a, d) => `${a.adjective}–${d.adjective} War`,
  religious: (a, d) => `${a.adjective} Holy War against ${d.name}`,
  independence: (a) => `${a.adjective} War of Independence`,
  civil: (_a, d) => `${d.adjective} Civil War`,
  colonial: (a, d) => `${a.adjective} conquest of ${d.name}`,
  liberation: (a, d) => `${a.adjective} revolt against ${d.name}`,
};

function strength(s: SimState, ids: number[]): number {
  let t = 0;
  ids.forEach((id, i) => { const c = s.civs[id]; if (c.alive) t += c.military * (1 - 0.5 * c.warExhaustion) * (i === 0 ? 1 : 0.6); });
  return Math.max(1, t);
}

function sideFor(s: SimState, lead: number, enemy: number): number[] {
  const out = [lead];
  const push = (id: number) => { if (!out.includes(id) && id !== enemy && s.civs[id].alive) out.push(id); };
  for (const v of vassalsOf(s, lead)) push(v);
  const ov = s.civs[lead].overlord; if (ov >= 0) push(ov);
  for (const a of alliesOf(s, lead)) {
    if (peekRel(s, a, enemy)?.alliance) continue;   // will not fight its own ally
    push(a);
  }
  return out;
}

export function declareWar(ctx: Ctx, attacker: Civ, defender: Civ, cause: WarCause): War {
  const s = ctx.s;
  const defenders = sideFor(s, defender.id, attacker.id);
  const attackers = sideFor(s, attacker.id, defender.id).filter((id) => !defenders.includes(id));
  // civil wars and independence wars stay internal unless allies already exist
  const w: War = {
    id: s.wars.length, name: WAR_NAMES[cause](attacker, defender), cause, attackers, defenders,
    start: s.year, end: null, score: 0, battles: 0, casualties: 0, outcome: '',
  };
  s.wars.push(w);
  for (const id of [...attackers, ...defenders]) s.civs[id].atWar++;
  const big = attacker.pop + defender.pop > 15e6 || attackers.length + defenders.length > 3 || cause === 'civil';
  const others = [...attackers.slice(1), ...defenders.slice(1)].map((id) => s.civs[id].name);
  const why: Record<WarCause, string> = {
    conquest: `${attacker.name} goes to war with ${defender.name} to seize territory.`,
    religious: `${attacker.name} wages war on ${defender.name}, whose faith it rejects.`,
    independence: `${attacker.name} fights to break free from ${defender.name}.`,
    civil: `Rival factions of ${defender.name} take up arms; ${attacker.name} contests the government.`,
    colonial: `${attacker.name} sends expeditions to subdue ${defender.name}.`,
    liberation: `${attacker.name} rises against its overlord ${defender.name}.`,
  };
  ctx.emit('war', big ? 3 : 2, `War: ${w.name}`, why[cause] + (others.length ? ` Also involved: ${others.join(', ')}.` : ''), [...attackers, ...defenders], defender.capital);
  return w;
}

/** Yearly: states decide whether to start wars. */
export function warDeclarations(ctx: Ctx) {
  const s = ctx.s, rng = ctx.rng;
  let held: Map<number, Map<number, number>> | undefined;
  for (const civ of s.civs) {
    if (!civ.alive || civ.overlord >= 0 || civ.atWar > 0 || civ.provinces < 2) continue;
    if (civ.stability < 0.3 || civ.warExhaustion > 0.25 || civ.military <= 0) continue;
    const cul = s.cultures[civ.culture]?.traits ?? [0, 0, 0, 0, 0];
    const aggression = 0.6 * GOVS[civ.government].militarism + 0.4 * (cul[1] + 1) / 2;
    if (!rng.chance(0.045 * aggression)) continue;
    const mySide = sideFor(s, civ.id, -1);
    held ??= culturalHoldings(s);
    let best: Civ | null = null, bestV = 0, bestCause: WarCause = 'conquest';
    for (const [tid, border] of neighboursOf(s, civ.id)) {
      const t = s.civs[tid];
      if (!t.alive || t.overlord === civ.id || civ.overlord === tid || mySide.includes(tid)) continue;
      const r = peekRel(s, civ.id, tid);
      const op = r?.opinion ?? 0;
      // militaristic regimes will attack neighbours they merely feel lukewarm about
      if (r?.alliance || (r && r.truceUntil > s.year) || op > 0.25 * GOVS[civ.government].militarism - 0.1) continue;
      const theirSide = sideFor(s, tid, civ.id);
      const ratio = strength(s, mySide) / strength(s, theirSide);
      if (ratio < 1.15) continue;
      // nuclear deterrence: a power (or its allies) that can strike back makes war far less attractive
      const deterred = theirSide.some((id) => isNuclear(s.civs[id]) && canReach(s, s.civs[id], civ));
      const deterrence = deterred ? (mySide.some((id) => isNuclear(s.civs[id])) ? 0.25 : 0.15) : 1;
      // an alien artefact is a prize worth fighting for
      const prize = t.xenoAccess && !civ.xenoAccess ? 2 : 1;
      const otherFaith = civ.religion >= 0 && t.religion >= 0 && civ.religion !== t.religion;
      const v = Math.sqrt(t.pop + 1000) * Math.min(3, ratio) * (0.2 - op) * (t.culture === civ.culture ? 0.7 : 1) * (otherFaith ? 1.3 : 1) * Math.min(2, 0.5 + border * 0.2) * (1 + 0.15 * Math.min(8, claimsOf(held, civ, t))) * deterrence * prize;
      if (deterred && !ctx.rng.chance(deterrence * 2)) continue;
      if (v > bestV) {
        bestV = v; best = t;
        bestCause = otherFaith && (civ.government === 'theocracy' || cul[3] > 0.3) ? 'religious'
          : t.era <= civ.era - 3 && !(border >= 1) ? 'colonial' : 'conquest';
      }
    }
    if (best) declareWar(ctx, civ, best, bestCause);
  }
}

const ctl = (s: SimState, p: number) => (s.prov.controller[p] >= 0 ? s.prov.controller[p] : s.prov.owner[p]);

/** Yearly: fight battles, update scores and make peace. */
export function warSystem(ctx: Ctx) {
  const s = ctx.s, rng = ctx.rng, pr = s.prov, geo = s.world.provinces;
  let bordersChanged = false;
  for (const w of s.wars) {
    if (w.end !== null) continue;
    w.attackers = w.attackers.filter((id) => s.civs[id].alive);
    w.defenders = w.defenders.filter((id) => s.civs[id].alive);
    if (!w.attackers.length || !w.defenders.length) { endWar(ctx, w, w.attackers.length ? 1 : -1, w.attackers.length ? 'The enemy ceased to exist.' : 'The attackers ceased to exist.'); bordersChanged = true; continue; }
    const side = new Map<number, number>();
    for (const id of w.attackers) side.set(id, 1);
    for (const id of w.defenders) side.set(id, -1);
    const sideOf = (p: number) => side.get(ctl(s, p)) ?? 0;
    // fronts
    const fronts: [number, number][] = [];
    for (let p = 0; p < pr.owner.length; p++) {
      if (sideOf(p) !== 1) continue;
      for (const n of geo[p].neighbors) if (sideOf(n) === -1) fronts.push([p, n]);
    }
    if (!fronts.length) {
      // naval war: landings along sea links within the attackers' range
      const nav = s.civs[w.attackers[0]].fx.navRange;
      for (let p = 0; p < pr.owner.length; p++) {
        if (sideOf(p) !== 1) continue;
        const g = geo[p];
        for (let k = 0; k < g.seaLinks.length; k++) if (g.seaDist[k] <= nav && sideOf(g.seaLinks[k]) === -1) fronts.push([p, g.seaLinks[k]]);
      }
    }
    const sA = strength(s, w.attackers), sD = strength(s, w.defenders);
    const nBattles = fronts.length ? 1 + Math.min(3, Math.floor(fronts.length / 6)) : 0;
    const lossA = new Map<number, number>(), lossD = new Map<number, number>();
    for (let b = 0; b < nBattles; b++) {
      const [pa, pd] = fronts[rng.int(0, fronts.length)];
      const aInit = rng.chance(sA / (sA + sD));
      const from = aInit ? pa : pd, target = aInit ? pd : pa;
      if (sideOf(from) === sideOf(target)) continue; // already taken this year
      const g = geo[target];
      const owner = pr.owner[target];
      const isCap = owner >= 0 && s.civs[owner].capital === target;
      const def = 1 + 1.5 * Math.max(0, g.elev - 0.25) + (isCap ? 0.3 : 0) + 0.2 * pr.infra[target];
      const powAtk = (aInit ? sA : sD) * rng.range(0.5, 1.5), powDef = (aInit ? sD : sA) * def * rng.range(0.5, 1.5);
      const won = powAtk > powDef;
      const era = Math.max(s.civs[w.attackers[0]].era, s.civs[w.defenders[0]].era);
      const cas = 0.01 * (pr.pop[from] + pr.pop[target]) * rng.range(0.3, 1) * (era >= 8 ? 2 : 1);
      for (const [p, share] of [[from, 0.4], [target, 0.6]] as const) pr.pop[p] = Math.max(0, pr.pop[p] - cas * share);
      pr.devastation[target] = Math.min(1, pr.devastation[target] + 0.15);
      pr.devastation[from] = Math.min(1, pr.devastation[from] + 0.05);
      const atkCiv = ctl(s, from), defCiv = ctl(s, target);
      const winSide = won ? (aInit ? 1 : -1) : (aInit ? -1 : 1);
      for (const id of w.attackers) s.civs[id].milStock *= winSide === 1 ? 0.97 : 0.93;
      for (const id of w.defenders) s.civs[id].milStock *= winSide === -1 ? 0.97 : 0.93;
      (aInit ? lossA : lossD).set(atkCiv, ((aInit ? lossA : lossD).get(atkCiv) ?? 0) + cas * 0.4);
      (aInit ? lossD : lossA).set(defCiv, ((aInit ? lossD : lossA).get(defCiv) ?? 0) + cas * 0.6);
      w.battles++; w.casualties += cas;
      if (won) {
        pr.controller[target] = atkCiv === owner ? -1 : atkCiv;
        if (isCap) ctx.emit('war', 2, `${s.cityNames[target] || 'The capital'} falls`, `Forces of ${s.civs[atkCiv].name} capture the capital of ${s.civs[owner].name}.`, [atkCiv, owner], target);
      }
      s.battles.push({ year: s.year, province: target, war: w.id, attackerWon: winSide === 1, size: cas });
    }
    // exhaustion
    const bump = (ids: number[], losses: Map<number, number>) => {
      for (const id of ids) {
        const c = s.civs[id];
        let occ = 0;
        for (let p = 0; p < pr.owner.length; p++) if (pr.owner[p] === id && pr.controller[p] >= 0) occ += pr.pop[p];
        c.warExhaustion = Math.min(1, c.warExhaustion + 0.02 + 8 * (losses.get(id) ?? 0) / Math.max(1, c.pop) + 0.1 * occ / Math.max(1, c.pop));
      }
    };
    bump(w.attackers, lossA); bump(w.defenders, lossD);
    // score
    let popA = 0, popD = 0, occA = 0, occD = 0;
    for (let p = 0; p < pr.owner.length; p++) {
      const os = side.get(pr.owner[p]) ?? 0;
      if (!os) continue;
      const cs = sideOf(p);
      if (os === 1) { popA += pr.pop[p]; if (cs === -1) occA += pr.pop[p]; }
      else { popD += pr.pop[p]; if (cs === 1) occD += pr.pop[p]; }
    }
    w.score = (popD > 0 ? occD / popD : 1) - (popA > 0 ? occA / popA : 1);
    // peace
    const years = s.year - w.start;
    const leadA = s.civs[w.attackers[0]], leadD = s.civs[w.defenders[0]];
    const capD = sideOf(leadD.capital) === 1, capA = sideOf(leadA.capital) === -1;
    if (capD && w.score > 0.25) { endWar(ctx, w, 1, `${leadD.name} capitulates.`, true); bordersChanged = true; continue; }
    if (capA && w.score < -0.25) { endWar(ctx, w, -1, `${leadA.name} capitulates.`, true); bordersChanged = true; continue; }
    if (years < 2) continue;
    const ex = Math.max(leadA.warExhaustion, leadD.warExhaustion);
    if (rng.chance(Math.min(0.6, 0.03 + 0.25 * ex + 0.4 * Math.abs(w.score) + (fronts.length ? 0 : 0.2)))) {
      endWar(ctx, w, w.score > 0.08 ? 1 : w.score < -0.08 ? -1 : 0, w.score > 0.08 || w.score < -0.08 ? 'A negotiated peace.' : 'Neither side can prevail; a white peace restores the old borders.');
      bordersChanged = true;
    }
  }
  // occupations only last while their war does
  for (let p = 0; p < pr.owner.length; p++) {
    const c = pr.controller[p];
    if (c >= 0 && (!s.civs[c].alive || pr.owner[p] < 0 || pr.owner[p] === c || !atWarWith(s, c, pr.owner[p]))) pr.controller[p] = -1;
  }
  if (s.battles.length && s.battles[0].year < s.year - 30) s.battles = s.battles.filter((b) => b.year >= s.year - 30);
  // recovery at peace
  for (const c of s.civs) if (c.alive && c.atWar === 0) c.warExhaustion *= 0.93;
  if (bordersChanged) invalidateAdjacency(s);
}

/** Settle a war. winner: 1 attackers, −1 defenders, 0 white peace. */
export function endWar(ctx: Ctx, w: War, winner: number, how: string, capitulation = false) {
  const s = ctx.s, pr = s.prov;
  w.end = s.year;
  const A = new Set(w.attackers), D = new Set(w.defenders);
  const all = new Set([...A, ...D]);
  const leadA = s.civs[w.attackers[0] ?? -1], leadD = s.civs[w.defenders[0] ?? -1];
  const winners = winner === 1 ? A : winner === -1 ? D : null;
  const losers = winner === 1 ? D : winner === -1 ? A : null;
  const gained = new Map<number, number>();
  const internal = w.cause === 'independence' || w.cause === 'civil' || w.cause === 'liberation';
  for (let p = 0; p < pr.owner.length; p++) {
    const o = pr.owner[p], c = pr.controller[p];
    if (c < 0 || !all.has(o) || !all.has(c)) continue;
    if (winners && losers && winners.has(c) && losers.has(o)) { pr.owner[p] = c; gained.set(c, (gained.get(c) ?? 0) + 1); }
    pr.controller[p] = -1;
  }
  let outcome = how;
  if (internal && leadA && leadD) {
    // attackers = rebels / challengers, defenders = the established state
    if (winner === -1) {
      // rebellion crushed: rebel lands return
      for (let p = 0; p < pr.owner.length; p++) if (A.has(pr.owner[p]) && pr.owner[p] === leadA.id) pr.owner[p] = leadD.id;
      outcome += w.cause === 'civil' ? ` ${leadD.name} reunites the country.` : ` ${leadD.name} restores its rule over ${leadA.name}.`;
    } else if (winner === 1 && w.cause === 'civil' && capitulation) {
      for (let p = 0; p < pr.owner.length; p++) if (pr.owner[p] === leadD.id) pr.owner[p] = leadA.id;
      outcome += ` ${leadA.name} takes over the whole country.`;
    } else {
      if (w.cause === 'liberation') leadA.overlord = -1;
      outcome += ` ${leadA.name} is recognised as independent.`;
    }
  } else if (winners && losers && capitulation) {
    const wl = winner === 1 ? leadA : leadD, ll = winner === 1 ? leadD : leadA;
    let remaining = 0;
    for (let p = 0; p < pr.owner.length; p++) if (pr.owner[p] === ll.id) remaining++;
    if (remaining <= 3 || ll.pop < wl.pop * 0.08) {
      for (let p = 0; p < pr.owner.length; p++) if (pr.owner[p] === ll.id) pr.owner[p] = wl.id;
      outcome += ` ${wl.name} annexes ${ll.name}.`;
    } else if (wl.era >= 2 && ll.overlord !== wl.id && wl.overlord !== ll.id) {
      makeVassal(s, ll, wl);
      outcome += ` ${ll.name} becomes a vassal of ${wl.name}.`;
    }
  }
  if (gained.size && !internal) outcome += ` Territory changes hands: ${[...gained.entries()].map(([id, n]) => `${s.civs[id].name} +${n}`).join(', ')}.`;
  w.outcome = outcome;
  for (const id of all) s.civs[id].atWar = Math.max(0, s.civs[id].atWar - 1);
  for (const a of A) for (const d of D) {
    const r = rel(s, a, d);
    r.truceUntil = s.year + 25; r.lastWar = s.year; r.opinion = Math.max(-1, r.opinion - 0.3); r.alliance = false;
  }
  const place = winners ? s.cityNames[(winner === 1 ? leadA : leadD)?.capital ?? -1] : s.cityNames[leadD?.capital ?? -1];
  const big = capitulation || (internal && w.cause === 'civil');
  ctx.emit('war', big ? 3 : 2, `${place ? `Peace of ${place}` : 'Peace'}: the ${w.name} ends`,
    `After ${plural(Math.max(1, s.year - w.start), 'year')}, ${plural(w.battles, 'battle')} and about ${Math.round(w.casualties).toLocaleString('en-GB')} dead. ${outcome}`,
    [...all].filter((id) => s.civs[id]), (leadD ?? leadA)?.capital ?? -1);
}

/** Wars a civilisation is (or was) involved in. */
export const warsOf = (s: SimState, id: number) => s.wars.filter((w) => w.attackers.includes(id) || w.defenders.includes(id));
export { atWarWith };
