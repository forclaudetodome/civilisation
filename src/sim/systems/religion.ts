import type { Ctx } from '../context';
import type { Civ, Religion } from '../state';
import { placeName, word } from '../names';
import { civColor } from '../identity';
import { hasTech } from './technology';

const FORMS = ['{X}ism', 'The Way of {X}', 'Faith of {X}', 'The {X} Covenant', 'Church of {X}', '{X} Mysteries', 'The {X} Path', 'Order of {X}'];

/**
 * RELIGION. Organised religions are founded in literate societies, more often in times of
 * hardship (low satisfaction) and where no organised faith yet exists. They spread to neighbouring
 * regions in proportion to their proselytising zeal, more easily into folk traditions, and states
 * push their official faith on their own regions (theocracies twice as hard). The state religion
 * is the faith of the majority; a change of majority faith is a conversion event.
 */
export function religionSystem(ctx: Ctx) {
  const s = ctx.s, rng = ctx.rng;
  // founding
  for (const civ of s.civs) {
    if (!civ.alive || civ.pop < 250000 || !hasTech(civ, 'writing')) continue;
    const p0 = 0.00015 * (civ.religion < 0 ? 3 : 0.25) * (1 + (1 - civ.satisfaction) * 1.5) * Math.min(2, civ.pop / 2e6 + 0.5);
    if (!rng.chance(p0)) continue;
    foundReligion(ctx, civ);
  }
  if (s.year % 5 !== 0) return;
  spreadReligions(ctx);
}

/** Found a new organised religion in a civilisation (at `at`, or a populous region of it). */
export function foundReligion(ctx: Ctx, civ: Civ, at?: number): Religion {
  const s = ctx.s, pr = s.prov, rng = ctx.rng;
  {
    const lang = s.cultures[civ.culture].language;
    const X = placeName(lang, rng).root;
    const name = rng.pick(FORMS).replace('{X}', X.charAt(0).toUpperCase() + X.slice(1));
    let origin = at ?? civ.capital;
    if (at === undefined) for (let k = 0; k < 6; k++) { const p = rng.int(0, pr.owner.length); if (pr.owner[p] === civ.id && pr.pop[p] > pr.pop[origin] * 0.3) { origin = p; break; } }
    const r: Religion = {
      id: s.religions.length, name, color: civColor(s.religions.length * 5 + 2, rng), founded: s.year, origin, culture: civ.culture,
      proselytism: rng.range(0.2, 1), tolerance: rng.range(0, 1), organisation: rng.range(0.2, 1), deity: word(lang, rng, 2, 3),
    };
    s.religions.push(r);
    pr.religion[origin] = r.id;
    ctx.emit('culture', 3, `${name} is founded`,
      `A new ${r.proselytism > 0.6 ? 'missionary ' : ''}faith arises in ${s.cityNames[origin] || civ.name}, teaching of ${r.deity.charAt(0).toUpperCase() + r.deity.slice(1)}.`, [civ.id], origin);
    return r;
  }
}

function spreadReligions(ctx: Ctx) {
  const s = ctx.s, pr = s.prov, geo = s.world.provinces, rng = ctx.rng;
  const next = pr.religion.slice();
  for (let p = 0; p < pr.religion.length; p++) {
    const r = pr.religion[p];
    if (r < 0 || pr.pop[p] <= 0) continue;
    const R = s.religions[r];
    for (const n of geo[p].neighbors) {
      const t = pr.religion[n];
      if (t === r || pr.pop[n] <= 0) continue;
      const resist = t < 0 ? 0.5 : 1 + s.religions[t].organisation;
      const sameState = pr.owner[n] >= 0 && pr.owner[n] === pr.owner[p] ? 1.5 : 0.6;
      if (rng.chance(0.05 * R.proselytism * sameState / resist)) next[n] = r;
    }
  }
  for (let p = 0; p < pr.religion.length; p++) {
    const o = pr.owner[p];
    if (o < 0 || pr.pop[p] <= 0) continue;
    const civ = s.civs[o];
    if (civ.religion >= 0 && next[p] !== civ.religion) {
      const R = s.religions[civ.religion];
      if (rng.chance(0.025 * (0.5 + R.organisation) * (civ.government === 'theocracy' ? 2 : 1))) next[p] = civ.religion;
    }
  }
  pr.religion.set(next);
  // state religion follows the majority
  const tally = new Map<number, Map<number, number>>();
  for (let p = 0; p < pr.religion.length; p++) {
    const o = pr.owner[p]; if (o < 0) continue;
    let m = tally.get(o); if (!m) tally.set(o, (m = new Map()));
    m.set(pr.religion[p], (m.get(pr.religion[p]) ?? 0) + pr.pop[p]);
  }
  for (const civ of s.civs) {
    if (!civ.alive) continue;
    const m = tally.get(civ.id); if (!m) continue;
    let best = civ.religion, bv = m.get(civ.religion) ?? 0;
    for (const [r, v] of m) if (v > bv * 1.15) { bv = v; best = r; }
    if (best !== civ.religion) {
      const from = civ.religion >= 0 ? s.religions[civ.religion].name : 'its ancestral traditions';
      civ.religion = best;
      if (best >= 0) ctx.emit('culture', 2, `${civ.name} adopts ${s.religions[best].name}`, `The majority of ${civ.name} now follows ${s.religions[best].name}, replacing ${from}.`, [civ.id], civ.capital);
    }
  }
}

/** Share of a civilisation's people who do not follow the state religion. */
export function religiousDiversity(ctx: Ctx, civId: number): number {
  const s = ctx.s, pr = s.prov;
  const civ = s.civs[civId];
  let tot = 0, other = 0;
  for (let p = 0; p < pr.owner.length; p++) if (pr.owner[p] === civId) { tot += pr.pop[p]; if (pr.religion[p] !== civ.religion) other += pr.pop[p]; }
  return tot > 0 ? other / tot : 0;
}
