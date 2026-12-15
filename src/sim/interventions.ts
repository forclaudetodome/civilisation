import type { Ctx } from './context';
import type { Civ, DisasterKind, GovType, InterventionRecord, Spending } from './state';
import { TECHS, TECH_COUNT, TECH_REQ_IDX } from './techs';
import { GOVS } from './government';
import { Res, RES_COUNT } from './types';
import { grantTech } from './systems/technology';
import { changeGov } from './systems/politics';
import { declareWar, endWar } from './systems/war';
import { invalidateAdjacency, makeVassal, rel } from './systems/relations';
import { maybeCivilWar, spawnSuccessor } from './systems/fragmentation';
import { foundReligion } from './systems/religion';
import { regionClimateYield, strike } from './systems/environment';
import { createCiv, ensureCityName } from './systems/polity';
import { isNuclear, nuclearCrisis, setArsenal } from './systems/nuclear';
import { globalPandemic, impact, randomTarget, solarStorm, type ImpactSize } from './systems/shocks';
import { TECH_INDEX } from './techs';
import { newCulture } from './systems/culture';

/**
 * GOD-MODE INTERVENTIONS. The overseer acts on civilisations, regions and the whole world, never as a
 * ruler: every intervention changes conditions, and the simulation decides what follows. Each one is
 * applied between two simulated years, emitted as an event and recorded in the intervention history
 * with the exact request.
 */
export type Intervention =
  // civilisation
  | { kind: 'tech-grant'; civ: number; tech: number }
  | { kind: 'tech-accelerate'; civ: number; factor: number; years: number }
  | { kind: 'tech-share'; from: number; to: number }
  | { kind: 'tech-suppress'; civ: number; tech: number; on: boolean }
  | { kind: 'government'; civ: number; gov: GovType }
  | { kind: 'stability'; civ: number; delta: number }
  | { kind: 'policy'; civ: number; tax: number; focus: keyof Spending | 'balanced'; migration: 'open' | 'normal' | 'restricted'; trade: 'open' | 'normal' | 'closed'; years: number }
  | { kind: 'treasury'; civ: number; share: number }
  | { kind: 'population'; civ: number; factor: number }
  | { kind: 'war'; a: number; b: number }
  | { kind: 'peace'; war: number }
  | { kind: 'alliance'; a: number; b: number; on: boolean }
  | { kind: 'vassal'; overlord: number; vassal: number; on: boolean }
  | { kind: 'split'; civ: number }
  | { kind: 'annex'; civ: number; into: number }
  | { kind: 'religion'; civ: number; religion: number }
  | { kind: 'found-religion'; civ: number }
  // region
  | { kind: 'disaster'; province: number; type: DisasterKind; severity: number }
  | { kind: 'region-population'; province: number; factor: number }
  | { kind: 'fertility'; province: number; factor: number }
  | { kind: 'deposit'; province: number; res: Res; amount: number }
  | { kind: 'independence'; province: number }
  | { kind: 'settle'; province: number }
  | { kind: 'new-civ'; province: number }
  // world
  | { kind: 'climate'; delta: number }
  | { kind: 'world-fertility'; factor: number }
  | { kind: 'world-resources'; factor: number }
  | { kind: 'tech-world'; tech: number }
  | { kind: 'world-research'; factor: number; years: number }
  // weapons of mass destruction and world shocks
  | { kind: 'arsenal'; civ: number; delta: number }
  | { kind: 'nuclear-crisis'; a: number; b: number }
  | { kind: 'world-disarm' }
  | { kind: 'meteorite'; province: number; size: ImpactSize; alien: 'none' | 'chance' | 'certain' }
  | { kind: 'pandemic'; severity: number }
  | { kind: 'solar-storm'; severity: number };

export interface InterventionResult { ok: boolean; message: string; record?: InterventionRecord }

const fail = (message: string): InterventionResult => ({ ok: false, message });
const pct = (f: number) => `${f >= 1 ? '+' : '−'}${Math.round(Math.abs(f - 1) * 100)}%`;

function living(ctx: Ctx, id: number): Civ | null {
  const c = ctx.s.civs[id];
  return c && c.alive ? c : null;
}

function provincesOf(ctx: Ctx, id: number): number[] {
  const out: number[] = [];
  const o = ctx.s.prov.owner;
  for (let p = 0; p < o.length; p++) if (o[p] === id) out.push(p);
  return out;
}

/** Grant a technology with any missing prerequisites. */
function grantWithPrereqs(ctx: Ctx, civ: Civ, i: number) {
  for (const r of TECH_REQ_IDX[i]) if (!civ.techs[r]) grantWithPrereqs(ctx, civ, r);
  if (!civ.techs[i]) { civ.banned[i] = 0; grantTech(ctx, civ, i, 'granted'); }
}

export function applyIntervention(ctx: Ctx, a: Intervention): InterventionResult {
  const s = ctx.s, pr = s.prov, geo = s.world.provinces;
  let scope: InterventionRecord['scope'] = 'civilisation';
  let desc = '';
  let civs: number[] = [];
  let province = -1;

  switch (a.kind) {
    case 'tech-grant': {
      const c = living(ctx, a.civ); if (!c) return fail('That civilisation no longer exists.');
      if (c.techs[a.tech]) return fail(`${c.name} already knows ${TECHS[a.tech].name}.`);
      grantWithPrereqs(ctx, c, a.tech);
      desc = `Introduced ${TECHS[a.tech].name} to ${c.name}`; civs = [c.id]; break;
    }
    case 'tech-accelerate': {
      const c = living(ctx, a.civ); if (!c) return fail('That civilisation no longer exists.');
      c.researchBoost = a.factor; c.boostUntil = s.year + a.years;
      desc = `${a.factor >= 1 ? 'Accelerated' : 'Slowed'} research in ${c.name} (×${a.factor}) for ${a.years} years`; civs = [c.id]; break;
    }
    case 'tech-share': {
      const f = living(ctx, a.from), t = living(ctx, a.to);
      if (!f || !t || f === t) return fail('Choose two different living civilisations.');
      let n = 0;
      for (let pass = 0; pass < 3; pass++) for (let i = 0; i < TECH_COUNT; i++) {
        if (f.techs[i] && !t.techs[i] && TECH_REQ_IDX[i].every((r) => t.techs[r])) { t.banned[i] = 0; grantTech(ctx, t, i, 'adopted'); n++; }
      }
      if (!n) return fail(`${t.name} already knows everything ${f.name} knows.`);
      desc = `Shared ${n} technologies from ${f.name} with ${t.name}`; civs = [f.id, t.id]; break;
    }
    case 'tech-suppress': {
      const c = living(ctx, a.civ); if (!c) return fail('That civilisation no longer exists.');
      if (a.on && c.techs[a.tech]) return fail(`${c.name} already knows ${TECHS[a.tech].name}; it can only be suppressed before discovery.`);
      c.banned[a.tech] = a.on ? 1 : 0;
      if (a.on) c.research[a.tech] = 0;
      desc = `${a.on ? 'Suppressed' : 'Lifted the suppression of'} ${TECHS[a.tech].name} in ${c.name}`; civs = [c.id]; break;
    }
    case 'government': {
      const c = living(ctx, a.civ); if (!c) return fail('That civilisation no longer exists.');
      if (c.government === a.gov) return fail(`${c.name} is already ${GOVS[a.gov].label.toLowerCase()}.`);
      const from = GOVS[c.government].label;
      changeGov(ctx, c, a.gov, 'intervention');
      desc = `Changed ${c.name} from ${from.toLowerCase()} to ${GOVS[a.gov].label.toLowerCase()}`; civs = [c.id]; break;
    }
    case 'stability': {
      const c = living(ctx, a.civ); if (!c) return fail('That civilisation no longer exists.');
      c.stability = Math.max(0, Math.min(1, c.stability + a.delta));
      c.satisfaction = Math.max(0, Math.min(1, c.satisfaction + a.delta * 0.6));
      c.legitimacy = Math.max(0, Math.min(1, c.legitimacy + a.delta * 0.5));
      desc = `${a.delta > 0 ? 'Calmed' : 'Stirred unrest in'} ${c.name} (stability ${a.delta > 0 ? '+' : '−'}${Math.round(Math.abs(a.delta) * 100)} points)`; civs = [c.id]; break;
    }
    case 'policy': {
      const c = living(ctx, a.civ); if (!c) return fail('That civilisation no longer exists.');
      const base = { ...GOVS[c.government].spend };
      if (a.focus !== 'balanced') {
        const keys = Object.keys(base) as (keyof Spending)[];
        for (const k of keys) base[k] = k === a.focus ? base[k] + 0.3 : base[k] * 0.7;
        const tot = keys.reduce((x, k) => x + base[k], 0);
        for (const k of keys) base[k] /= tot;
      }
      c.policy = { tax: a.tax, spend: base, migration: a.migration, trade: a.trade, lockedUntil: s.year + a.years };
      desc = `Set ${c.name}'s policy for ${a.years} years: tax ${Math.round(a.tax * 100)}%, ${a.focus === 'balanced' ? 'balanced budget' : `${a.focus} priority`}, ${a.migration} borders, ${a.trade} trade`;
      civs = [c.id]; break;
    }
    case 'treasury': {
      const c = living(ctx, a.civ); if (!c) return fail('That civilisation no longer exists.');
      const amt = c.gdp * a.share;
      c.treasury = Math.max(0, c.treasury + amt);
      desc = `${amt >= 0 ? 'Granted' : 'Took'} ${Math.round(Math.abs(a.share) * 100)}% of a year's GDP ${amt >= 0 ? 'to' : 'from'} ${c.name}'s treasury`; civs = [c.id]; break;
    }
    case 'population': {
      const c = living(ctx, a.civ); if (!c) return fail('That civilisation no longer exists.');
      for (const p of provincesOf(ctx, c.id)) pr.pop[p] *= a.factor;
      desc = `Changed the population of ${c.name} by ${pct(a.factor)}`; civs = [c.id]; break;
    }
    case 'war': {
      const x = living(ctx, a.a), y = living(ctx, a.b);
      if (!x || !y || x === y) return fail('Choose two different living civilisations.');
      const r = rel(s, x.id, y.id);
      r.alliance = false; r.truceUntil = -1e9; r.opinion = Math.min(r.opinion, -0.5);
      if (x.overlord === y.id) x.overlord = -1;
      if (y.overlord === x.id) y.overlord = -1;
      const w = declareWar(ctx, x, y, 'conquest');
      desc = `Provoked the ${w.name}`; civs = [x.id, y.id]; break;
    }
    case 'peace': {
      const w = s.wars[a.war];
      if (!w || w.end !== null) return fail('That war has already ended.');
      endWar(ctx, w, 0, 'The overseer imposes peace; the old borders are restored.');
      invalidateAdjacency(s);
      desc = `Imposed peace in the ${w.name}`; civs = [...w.attackers, ...w.defenders]; break;
    }
    case 'alliance': {
      const x = living(ctx, a.a), y = living(ctx, a.b);
      if (!x || !y || x === y) return fail('Choose two different living civilisations.');
      const r = rel(s, x.id, y.id);
      if (a.on) {
        if (s.wars.some((w) => w.end === null && ((w.attackers.includes(x.id) && w.defenders.includes(y.id)) || (w.attackers.includes(y.id) && w.defenders.includes(x.id)))))
          return fail(`${x.name} and ${y.name} are at war with each other.`);
        r.alliance = true; r.since = s.year; r.opinion = Math.max(r.opinion, 0.5);
      } else { r.alliance = false; r.opinion = Math.min(r.opinion, 0); }
      desc = a.on ? `Brought ${x.name} and ${y.name} into an alliance` : `Broke the alliance of ${x.name} and ${y.name}`; civs = [x.id, y.id]; break;
    }
    case 'vassal': {
      const o = living(ctx, a.overlord), v = living(ctx, a.vassal);
      if (!o || !v || o === v) return fail('Choose two different living civilisations.');
      if (a.on) { if (o.overlord === v.id) o.overlord = -1; makeVassal(s, v, o); desc = `Made ${v.name} a vassal of ${o.name}`; }
      else { if (v.overlord !== o.id) return fail(`${v.name} is not a vassal of ${o.name}.`); v.overlord = -1; desc = `Released ${v.name} from ${o.name}`; }
      civs = [o.id, v.id]; break;
    }
    case 'split': {
      const c = living(ctx, a.civ); if (!c) return fail('That civilisation no longer exists.');
      if (c.provinces < 4) return fail(`${c.name} is too small to split.`);
      const before = s.civs.length;
      // force the split (the civil-war helper is probabilistic; retry with the same rules)
      for (let k = 0; k < 20 && s.civs.length === before; k++) maybeCivilWar(ctx, c, c.government);
      if (s.civs.length === before) {
        const mine = provincesOf(ctx, c.id).filter((p) => p !== c.capital);
        const half = mine.slice(Math.floor(mine.length / 2));
        const n = spawnSuccessor(ctx, c, half);
        if (!n) return fail(`${c.name} could not be split.`);
      }
      desc = `Split ${c.name}; ${s.civs[s.civs.length - 1].name} breaks away`; civs = [c.id, s.civs.length - 1]; break;
    }
    case 'annex': {
      const c = living(ctx, a.civ), into = living(ctx, a.into);
      if (!c || !into || c === into) return fail('Choose two different living civilisations.');
      for (const p of provincesOf(ctx, c.id)) { pr.owner[p] = into.id; pr.controller[p] = -1; }
      for (const v of s.civs) if (v.overlord === c.id) v.overlord = into.id;
      invalidateAdjacency(s);
      desc = `Merged ${c.name} into ${into.name}`; civs = [into.id, c.id]; break;
    }
    case 'religion': {
      const c = living(ctx, a.civ); if (!c) return fail('That civilisation no longer exists.');
      const R = s.religions[a.religion]; if (!R) return fail('Unknown religion.');
      c.religion = R.id;
      for (const p of provincesOf(ctx, c.id)) if (ctx.rng.chance(0.6)) pr.religion[p] = R.id;
      pr.religion[c.capital] = R.id;
      desc = `Converted ${c.name} to ${R.name}`; civs = [c.id]; break;
    }
    case 'found-religion': {
      const c = living(ctx, a.civ); if (!c) return fail('That civilisation no longer exists.');
      const R = foundReligion(ctx, c, c.capital);
      desc = `Founded ${R.name} in ${c.name}`; civs = [c.id]; break;
    }
    // ---- region
    case 'disaster': {
      scope = 'region'; province = a.province;
      if (pr.pop[a.province] <= 0 && a.type !== 'drought') return fail('Nobody lives there.');
      const vei = a.type === 'volcano' ? (a.severity > 0.85 ? 7 : a.severity > 0.5 ? 6 : 5) : undefined;
      strike(ctx, a.province, a.type, { mag: a.severity, vei, forced: true });
      desc = `Caused ${a.type === 'earthquake' ? 'an ' : 'a '}${a.type === 'volcano' ? `VEI ${vei} eruption` : a.type === 'epidemic' ? 'disease outbreak' : a.type} at ${s.cityNames[a.province] || 'a region'}`; break;
    }
    case 'region-population': {
      scope = 'region'; province = a.province;
      if (pr.pop[a.province] <= 0) return fail('Nobody lives there; use “Settle a people” instead.');
      pr.pop[a.province] *= a.factor;
      desc = `Changed the population of ${s.cityNames[a.province] || 'a region'} by ${pct(a.factor)}`; break;
    }
    case 'fertility': {
      scope = 'region'; province = a.province;
      const g = geo[a.province];
      g.arable *= a.factor; g.livestock *= a.factor;
      desc = `${a.factor > 1 ? 'Enriched' : 'Impoverished'} the soils of ${s.cityNames[a.province] || 'a region'} (${pct(a.factor)})`; break;
    }
    case 'deposit': {
      scope = 'region'; province = a.province;
      const g = geo[a.province], w = s.world;
      // place on the region's tile with no deposit closest to its centre
      let best = -1, bd = Infinity;
      for (let k = 0; k < g.tileCount; k++) {
        const t = w.provinceTiles[g.tileStart + k];
        if (w.resource[t] && w.resource[t] !== a.res) continue;
        const d = (t % w.W - g.cx) ** 2 + (Math.floor(t / w.W) - g.cy) ** 2;
        if (d < bd) { bd = d; best = t; }
      }
      if (best < 0) return fail('No room for another deposit in this region.');
      w.resource[best] = a.res; w.resourceAmt[best] += a.amount;
      g.deposits[a.res] += a.amount;
      desc = `Placed ${Res[a.res].replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()} deposits at ${s.cityNames[a.province] || 'a region'}`; break;
    }
    case 'independence': {
      scope = 'region'; province = a.province;
      const o = pr.owner[a.province]; if (o < 0) return fail('This region belongs to no state.');
      const c = s.civs[o];
      if (c.capital === a.province) return fail('A capital cannot secede from itself.');
      const n = spawnSuccessor(ctx, c, [a.province, ...geo[a.province].neighbors.filter((q) => pr.owner[q] === o && pr.culture[q] === pr.culture[a.province])]);
      if (!n) return fail('Independence failed.');
      ctx.emit('civ', 3, `${n.name} declares independence`, `With the overseer's blessing, ${n.name} breaks away from ${c.name}.`, [c.id, n.id], n.capital);
      desc = `Made ${n.name} independent of ${c.name}`; civs = [c.id, n.id]; break;
    }
    case 'settle': {
      scope = 'region'; province = a.province;
      if (geo[a.province].temp < -12) return fail('Too cold for anyone to live there.');
      if (pr.culture[a.province] < 0 || pr.pop[a.province] <= 0) {
        const cu = newCulture(ctx, a.province, -1);
        pr.culture[a.province] = cu.id;
        desc = `Settled a new people, the ${cu.name}, in empty land`;
      } else desc = `Sent settlers to ${s.cityNames[a.province] || 'a region'}`;
      pr.pop[a.province] += 2000;
      break;
    }
    case 'new-civ': {
      scope = 'region'; province = a.province;
      if (pr.owner[a.province] >= 0) return fail('This region already belongs to a state.');
      if (pr.pop[a.province] < 500 || pr.culture[a.province] < 0) return fail('A state needs at least 500 settled people.');
      pr.farming[a.province] = Math.max(0.6, pr.farming[a.province]);
      const c = createCiv(ctx, a.province, { government: 'chiefdom' });
      let k = 0;
      for (const q of geo[a.province].neighbors) if (k < 3 && pr.owner[q] < 0 && pr.pop[q] > 0) { pr.owner[q] = c.id; k++; if (pr.pop[q] > 2000) ensureCityName(ctx, q); }
      ctx.emit('civ', 3, `${c.name} is founded`, `The overseer unites the people around ${s.cityNames[a.province] || 'this land'} into ${c.name}.`, [c.id], a.province);
      invalidateAdjacency(s);
      desc = `Founded ${c.name}`; civs = [c.id]; break;
    }
    // ---- world
    case 'climate': {
      scope = 'world';
      s.climate.overseer += a.delta;
      s.climate.anomaly += a.delta;
      // recompute crop effects now rather than at the next five-year update
      for (let p = 0; p < geo.length; p++) pr.climateYield[p] = regionClimateYield(s, p);
      desc = `${a.delta > 0 ? 'Warmed' : 'Cooled'} the world by ${Math.abs(a.delta).toFixed(1)} °C`; break;
    }
    case 'world-fertility': {
      scope = 'world';
      for (const g of geo) { g.arable *= a.factor; g.livestock *= a.factor; }
      desc = `Changed soil fertility everywhere by ${pct(a.factor)}`; break;
    }
    case 'world-resources': {
      scope = 'world';
      const w = s.world;
      for (let i = 0; i < w.resourceAmt.length; i++) if (w.resource[i]) w.resourceAmt[i] *= a.factor;
      for (const g of geo) for (let r = 1; r < RES_COUNT; r++) g.deposits[r] *= a.factor;
      desc = `Changed mineral reserves everywhere by ${pct(a.factor)}`; break;
    }
    case 'tech-world': {
      scope = 'world';
      let n = 0;
      for (const c of s.civs) if (c.alive && !c.techs[a.tech]) { grantWithPrereqs(ctx, c, a.tech); n++; }
      if (!n) return fail('Every civilisation already knows it.');
      desc = `Gave ${TECHS[a.tech].name} to every civilisation`; civs = []; break;
    }
    case 'world-research': {
      scope = 'world';
      for (const c of s.civs) if (c.alive) { c.researchBoost = a.factor; c.boostUntil = s.year + a.years; }
      desc = `${a.factor >= 1 ? 'Accelerated' : 'Slowed'} research everywhere (×${a.factor}) for ${a.years} years`; break;
    }
    // ---- weapons of mass destruction
    case 'arsenal': {
      const c = living(ctx, a.civ); if (!c) return fail('That civilisation no longer exists.');
      if (a.delta > 0 && !c.techs[TECH_INDEX.nukes]) return fail(`${c.name} does not know how to build nuclear weapons. Introduce Nuclear Weapons first.`);
      if (a.delta < 0 && c.warheads < 1) return fail(`${c.name} has no nuclear weapons.`);
      const before = Math.round(c.warheads);
      setArsenal(c, a.delta > 0 ? c.warheads + a.delta : 0, s.year);
      desc = a.delta > 0 ? `Gave ${c.name} ${a.delta} nuclear warheads (now ${Math.round(c.warheads)})` : `Dismantled ${c.name}'s ${before} nuclear warheads`; civs = [c.id]; break;
    }
    case 'nuclear-crisis': {
      const x = living(ctx, a.a), y = living(ctx, a.b);
      if (!x || !y || x === y) return fail('Choose two different living civilisations.');
      if (!isNuclear(x) && !isNuclear(y)) return fail('At least one of them must have nuclear weapons.');
      const r = rel(s, x.id, y.id);
      r.opinion = Math.min(r.opinion, -0.5); r.alliance = false;
      const escalated = nuclearCrisis(ctx, x, y, 0.35);
      desc = `Provoked a nuclear crisis between ${x.name} and ${y.name}${escalated ? '; it escalated' : '; both sides stepped back'}`; civs = [x.id, y.id]; break;
    }
    case 'world-disarm': {
      scope = 'world';
      const armed = s.civs.filter(isNuclear);
      if (!armed.length) return fail('No one holds nuclear weapons.');
      for (const c of armed) c.warheads = 0;
      desc = `Dismantled every nuclear weapon in the world (${armed.length} arsenals)`; civs = armed.map((c) => c.id); break;
    }
    // ---- world shocks
    case 'meteorite': {
      scope = a.province >= 0 ? 'region' : 'world';
      const p = a.province >= 0 ? a.province : randomTarget(s, ctx.rng);
      province = p;
      const alien = a.alien === 'certain' || (a.alien === 'chance' && ctx.rng.chance(0.35));
      desc = impact(ctx, p, a.size, alien);
      civs = pr.owner[p] >= 0 ? [pr.owner[p]] : [];
      break;
    }
    case 'pandemic': {
      scope = 'world';
      desc = globalPandemic(ctx, a.severity);
      if (!desc) return fail('There are no cities to infect.');
      break;
    }
    case 'solar-storm': {
      scope = 'world';
      desc = solarStorm(ctx, a.severity);
      break;
    }
  }
  const record: InterventionRecord = { id: s.interventions.length, year: s.year, scope, kind: a.kind, description: desc, civs, province, action: a };
  s.interventions.push(record);
  ctx.emit('intervention', 2, desc, 'An act of the overseer.', civs.filter((id) => s.civs[id]), province >= 0 ? province : civs.length ? s.civs[civs[0]].capital : -1);
  return { ok: true, message: desc, record };
}
