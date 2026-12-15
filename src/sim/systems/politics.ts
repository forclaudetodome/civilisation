import type { Ctx } from '../context';
import type { Civ, GovType, SimState } from '../state';
import { GOVS, GOV_TYPES } from '../government';
import { hasTech } from './technology';
import { adminCapacity } from './economy';
import { religiousDiversity } from './religion';
import { maybeCivilWar } from './fragmentation';

/**
 * How well each form of government suits a society's current conditions (≈0..1).
 * No sequence is imposed: any form can arise wherever its conditions hold.
 */
export function govFit(s: SimState, civ: Civ): Record<GovType, number> {
  const t = s.cultures[civ.culture]?.traits ?? [0, 0, 0, 0, 0];
  const [coll, mil, merc, relig, open] = t;
  const edu = civ.education, urban = civ.urban, era = civ.era;
  const wealth = Math.max(0, Math.min(1, Math.log10(Math.max(1, civ.gdpPC) / 300) / 2.3));
  const ind = civ.fx.energyTier >= 2 ? 1 : 0;
  const writing = hasTech(civ, 'writing'), printing = hasTech(civ, 'printing'), factories = hasTech(civ, 'factories'), coinage = hasTech(civ, 'coinage');
  const n = civ.provinces;
  const f: Record<GovType, number> = {
    tribal: (civ.pop < 80000 ? 0.9 : 0.15) * (era <= 1 ? 1 : 0.3),
    chiefdom: (civ.pop > 30000 && civ.pop < 2e6 ? 0.85 : 0.25) * (era <= 3 ? 1 : 0.35) * (writing ? 0.6 : 1),
    monarchy: writing ? 0.55 + 0.15 * (1 - Math.min(1, edu / 8)) + 0.1 * relig - 0.25 * ind - 0.2 * wealth : 0.15,
    empire: writing && n > 18 ? 0.4 + civ.diversity * 0.6 + mil * 0.2 + Math.min(0.3, n / 100) - 0.2 * wealth : 0,
    republic: writing ? 0.25 + merc * 0.3 + urban * 0.6 + edu * 0.025 + open * 0.15 - Math.min(0.4, n / 80) : 0,
    oligarchy: coinage ? 0.22 + merc * 0.35 + civ.inequality * 0.35 + wealth * 0.15 : 0,
    democracy: printing ? 0.05 + edu * 0.05 + urban * 0.45 + wealth * 0.45 + open * 0.25 - mil * 0.2 : 0,
    theocracy: writing && civ.religion >= 0 ? 0.2 + relig * 0.5 + (1 - Math.min(1, edu / 12)) * 0.15 : 0,
    authoritarian: era >= 5 ? 0.15 + (1 - civ.stability) * 0.55 + mil * 0.3 + ind * 0.1 - open * 0.2 : 0,
    socialist: factories ? 0.05 + civ.inequality * 0.5 + coll * 0.35 + (1 - civ.satisfaction) * 0.3 + ind * 0.1 - merc * 0.2 : 0,
    federation: printing && n > 15 ? 0.12 + civ.diversity * 0.4 + edu * 0.025 + Math.min(0.3, n / 60) + open * 0.1 : 0,
  };
  f[civ.government] += 0.15; // institutional inertia
  return f;
}

/**
 * SATISFACTION & STABILITY
 * satisfaction* = 0.45 + 0.25·LS + 0.8·(LS − expectations) − famine − excess tax − inequality − unemployment
 *                 − war exhaustion + welfare + government & religious factors;   moves 15%/yr towards target.
 * stability*    = 0.15 + 0.35·satisfaction + 0.25·legitimacy + gov bonus + 0.12·cultural unity
 *                 − overextension (regions beyond administrative capacity) − war exhaustion − religious division
 *                 ± economic growth;   moves 8%/yr towards target.
 * Low stability brings revolutions; middling stability with a poorly fitting regime brings coups;
 * stable states with a poorly fitting regime reform peacefully.
 */
export function politicsSystem(ctx: Ctx) {
  const s = ctx.s, rng = ctx.rng;
  for (const civ of s.civs) {
    if (!civ.alive) continue;
    const g = GOVS[civ.government];
    const taxExcess = Math.max(0, civ.policy.tax - g.tax * 1.3);
    const welfareInt = civ.gdp > 0 ? (civ.revenue * civ.policy.spend.welfare) / civ.gdp : 0;
    const food = civ.gdp > 0 ? civ.sectors[0] / (civ.pop * 220) : 1;
    const relDiv = s.year % 5 === 0 ? religiousDiversity(ctx, civ.id) : ((civ as any)._relDiv ?? 0);
    (civ as any)._relDiv = relDiv;
    const satT = 0.45 + 0.25 * civ.livingStd + 0.8 * (civ.livingStd - civ.expectations) - 0.8 * Math.max(0, 0.95 - food)
      - 1.5 * taxExcess - 0.3 * civ.inequality - 0.6 * civ.unemployment - 0.4 * civ.warExhaustion - 0.3 * civ.disasterShock + Math.min(0.12, welfareInt * 2)
      + g.satisfaction - 0.1 * relDiv;
    civ.satisfaction += (Math.max(0, Math.min(1, satT)) - civ.satisfaction) * 0.15;
    const fit = govFit(s, civ);
    const cur = fit[civ.government];
    civ.legitimacy = Math.max(0, Math.min(1, civ.legitimacy + 0.015 * (cur - 0.45) + 0.006));
    const reach = civ.provinces / Math.max(1, adminCapacity(civ));
    const stT = 0.15 + 0.35 * civ.satisfaction + 0.25 * civ.legitimacy + g.stability + 0.12 * (1 - civ.diversity)
      - 0.35 * Math.max(0, reach - 1) - 0.3 * civ.warExhaustion - 0.15 * relDiv
      + (civ.gdpGrowth > 0 ? 0.03 : Math.max(-0.15, civ.gdpGrowth * 2));
    civ.stability += (Math.max(0, Math.min(1, stT)) - civ.stability) * 0.08;

    // regime change
    let best: GovType = civ.government, bv = -1;
    for (const k of GOV_TYPES) if (k !== civ.government && fit[k] > bv) { bv = fit[k]; best = k; }
    const gap = bv - cur;
    const age = s.year - civ.govSince;
    if (age < 10) continue;
    if (civ.stability < 0.22 && rng.chance(0.05)) {
      const pool = GOV_TYPES.filter((k) => k !== civ.government && fit[k] > 0.05);
      const w = pool.map((k) => Math.pow(fit[k], 3));
      const pick = pool[rng.weighted(w)] ?? best;
      const coup = pick === 'authoritarian' || (GOVS[civ.government].militarism > 0.5 && rng.chance(0.3));
      const old = civ.government;
      changeGov(ctx, civ, coup ? (fit.authoritarian > 0.05 ? 'authoritarian' : pick) : pick, coup ? 'coup' : 'revolution');
      if (!coup) maybeCivilWar(ctx, civ, old);
    } else if (civ.stability < 0.45 && gap > 0.2 && rng.chance(0.012)) {
      changeGov(ctx, civ, fit.authoritarian > 0.3 && rng.chance(0.5) ? 'authoritarian' : best, 'coup');
    } else if (civ.stability >= 0.45 && gap > 0.18 && rng.chance(0.02 + gap * 0.05)) {
      changeGov(ctx, civ, best, 'reform');
    }
  }
}

export function changeGov(ctx: Ctx, civ: Civ, to: GovType, how: 'revolution' | 'coup' | 'reform' | 'intervention') {
  const s = ctx.s;
  if (to === civ.government) return;
  const from = GOVS[civ.government].label, toL = GOVS[to].label;
  civ.government = to; civ.govSince = s.year;
  civ.govHistory.push({ year: s.year, gov: to });
  const title = how === 'revolution' ? `Revolution in ${civ.name}` : how === 'coup' ? `Coup in ${civ.name}` : how === 'reform' ? (to === 'democracy' ? `${civ.name} democratises` : `Reform in ${civ.name}`) : `${civ.name} changes government`;
  const text = how === 'revolution' ? `Amid deep unrest the ${from.toLowerCase()} is overthrown; a ${toL.toLowerCase()} takes power.`
    : how === 'coup' ? `Military and elite factions seize power from the ${from.toLowerCase()}, establishing ${aOrAn(toL)} ${toL.toLowerCase()}.`
    : how === 'reform' ? `Peaceful constitutional change transforms the ${from.toLowerCase()} into ${aOrAn(toL)} ${toL.toLowerCase()}.`
    : `By the overseer's hand, the ${from.toLowerCase()} becomes ${aOrAn(toL)} ${toL.toLowerCase()}.`;
  ctx.emit('politics', how === 'reform' && !['democracy', 'empire', 'socialist', 'federation'].includes(to) ? 2 : 3, title, text, [civ.id], civ.capital);
  if (how === 'revolution' || how === 'coup') {
    civ.legitimacy = how === 'coup' ? 0.3 : 0.25;
    civ.stability = Math.max(civ.stability, 0.35);
    civ.satisfaction = Math.max(civ.satisfaction, 0.45);
    if (how === 'revolution') {
      const pr = s.prov;
      for (let p = 0; p < pr.owner.length; p++) if (pr.owner[p] === civ.id && ctx.rng.chance(0.3)) { pr.devastation[p] = Math.min(1, pr.devastation[p] + 0.15); pr.capital[p] *= 0.9; }
    }
  } else civ.legitimacy = Math.max(0.4, civ.legitimacy * 0.8);
  civ.policy.lockedUntil = Math.min(civ.policy.lockedUntil, s.year);
}
const aOrAn = (w: string) => (/^[aeiou]/i.test(w) ? 'an' : 'a');
