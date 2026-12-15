import type { SimState, Civ } from '../state';
import { TECH_INDEX, TECH_REQ_IDX } from '../techs';
import { computeFx, eraOf, techScoreOf } from '../systems/technology';
import { rel } from '../systems/relations';

/**
 * The nuclear age at the Real Earth start dates: real arsenals, Cold War blocs and rivalries, and the
 * Non-Proliferation Treaty. Warhead counts are total inventories (Bulletin of the Atomic Scientists / FAS
 * estimates for 1960, SIPRI Yearbook 2025 for the present day), rounded.
 */
interface Power { warheads: number; since: number; icbm: boolean }
const ARSENALS: Record<number, Record<string, Power>> = {
  1960: {
    'United States': { warheads: 18600, since: 1945, icbm: true },
    'Soviet Union': { warheads: 1600, since: 1949, icbm: true },
    'United Kingdom': { warheads: 105, since: 1952, icbm: false },
    'French Fifth Republic': { warheads: 4, since: 1960, icbm: false },
  },
  2025: {
    Russia: { warheads: 5460, since: 1949, icbm: true },
    'United States': { warheads: 5180, since: 1945, icbm: true },
    China: { warheads: 600, since: 1964, icbm: true },
    France: { warheads: 290, since: 1960, icbm: true },
    'United Kingdom': { warheads: 225, since: 1952, icbm: true },
    India: { warheads: 180, since: 1974, icbm: true },
    Pakistan: { warheads: 170, since: 1998, icbm: false },
    Israel: { warheads: 90, since: 1967, icbm: false },
    'North Korea': { warheads: 50, since: 2006, icbm: true },
  },
};

/** Alliances (every pair within a bloc is allied). */
const BLOCS: Record<number, string[][]> = {
  1960: [
    ['United States', 'United Kingdom', 'French Fifth Republic', 'Canada', 'Italy', 'West Germany', 'Netherlands', 'Belgium',
      'Luxembourg', 'Norway', 'Denmark', 'Iceland', 'Portugal', 'Greece', 'Turkey'], // NATO
    ['Soviet Union', 'Poland', 'East Germany', 'Czechoslovakia', 'Hungary', 'Romania', 'Bulgaria', 'Albania'], // Warsaw Pact
    ['United States', 'Japan'], ['United States', 'South Korea'], ['United States', 'Republic of China'],
    ['United States', 'Australia'], ['United States', 'New Zealand'], ['United States', 'Philippines'],
    ['Soviet Union', 'North Korea'], ["People's Republic of China", 'North Korea'], // the Sino-Soviet alliance is already breaking up
  ],
  2025: [
    ['United States', 'Canada', 'United Kingdom', 'France', 'Germany', 'Italy', 'Spain', 'Portugal', 'Netherlands', 'Belgium',
      'Luxembourg', 'Denmark', 'Norway', 'Iceland', 'Sweden', 'Finland', 'Poland', 'Czechia', 'Slovakia', 'Hungary', 'Romania',
      'Bulgaria', 'Greece', 'Turkey', 'Estonia', 'Latvia', 'Lithuania', 'Slovenia', 'Croatia', 'Albania', 'Montenegro',
      'North Macedonia'], // NATO
    ['Russia', 'Belarus', 'Kazakhstan', 'Kyrgyzstan', 'Tajikistan', 'Armenia'], // CSTO
    ['United States', 'Japan'], ['United States', 'South Korea'], ['United States', 'Australia'], ['United States', 'Philippines'],
    ['United States', 'New Zealand'], ['China', 'North Korea'], ['Russia', 'North Korea'],
  ],
};

/** Hostile pairs and their opinion of each other (−1 … −0.2). */
const RIVALRIES: Record<number, [string, string, number][]> = {
  1960: [
    ['United States', 'Soviet Union', -0.6], ['United States', "People's Republic of China", -0.6], ['United Kingdom', 'Soviet Union', -0.45],
    ['West Germany', 'East Germany', -0.6], ["People's Republic of China", 'Republic of China', -0.8], ['North Korea', 'South Korea', -0.8],
    ['North Vietnam', 'South Vietnam', -0.7], ['India', 'Pakistan', -0.55], ['United Arab Republic', 'Israel', -0.7],
    ['Jordan', 'Israel', -0.5], ['United States', 'Cuba', -0.6],
  ],
  2025: [
    ['United States', 'Russia', -0.55], ['United Kingdom', 'Russia', -0.5], ['France', 'Russia', -0.45], ['Poland', 'Russia', -0.6],
    ['Ukraine', 'Russia', -0.9], ['United States', 'China', -0.35], ['China', 'Taiwan', -0.7], ['India', 'China', -0.35],
    ['India', 'Pakistan', -0.6], ['United States', 'North Korea', -0.7], ['South Korea', 'North Korea', -0.75], ['Japan', 'North Korea', -0.6],
    ['Israel', 'Iran', -0.75], ['United States', 'Iran', -0.6], ['Saudi Arabia', 'Iran', -0.4], ['Armenia', 'Azerbaijan', -0.6],
    ['Israel', 'Lebanon', -0.55], ['Israel', 'Syria', -0.6], ['Ethiopia', 'Eritrea', -0.45],
  ],
};

/** Non-members of the Non-Proliferation Treaty in the present day (South Sudan never joined; the others are nuclear). */
const NPT_OUTSIDE = new Set(['India', 'Pakistan', 'Israel', 'North Korea', 'South Sudan']);

function learnWithPrereqs(civ: Civ, i: number) {
  if (civ.techs[i]) return;
  for (const r of TECH_REQ_IDX[i]) learnWithPrereqs(civ, r);
  civ.techs[i] = 1;
}

/**
 * Give the nuclear powers of `year` their arsenals and set up blocs, rivalries and treaties.
 * Runs after the warm-up, which clears relations and arsenals.
 */
export function seedNuclearAge(s: SimState, year: number) {
  // arsenals built during the warm-up are not history
  for (const c of s.civs) { c.warheads = 0; c.nuclearSince = null; }
  const key = year >= 2000 ? 2025 : year >= 1945 ? 1960 : 0;
  if (!key) return;
  const byName = new Map(s.civs.filter((c) => c.alive).map((c) => [c.name, c]));
  const civ = (name: string) => byName.get(name);

  let first = year;
  for (const [name, p] of Object.entries(ARSENALS[key])) {
    const c = civ(name);
    if (!c) continue;
    learnWithPrereqs(c, TECH_INDEX.nukes);
    if (p.icbm) learnWithPrereqs(c, TECH_INDEX.icbm);
    c.era = eraOf(c); c.techScore = techScoreOf(c); c.fx = computeFx(c);
    c.warheads = p.warheads;
    c.nuclearSince = p.since;
    first = Math.min(first, p.since);
  }
  // the norm against use has grown since the bombings of 1945
  s.nuclear.firstUse = 1945; s.nuclear.lastUse = 1945; s.nuclear.detonations = 2;
  s.nuclear.taboo = Math.min(0.8, 0.3 + 0.004 * (year - first));

  for (const bloc of BLOCS[key]) {
    const members = bloc.map(civ).filter((c): c is Civ => !!c);
    for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) {
      const r = rel(s, members[i].id, members[j].id);
      r.alliance = true; r.since = year - 10; r.opinion = Math.max(r.opinion, 0.5);
    }
  }
  for (const [a, b, op] of RIVALRIES[key]) {
    const ca = civ(a), cb = civ(b);
    if (!ca || !cb) continue;
    const r = rel(s, ca.id, cb.id);
    r.opinion = op; r.alliance = false;
    if (ca.warheads > 15 && cb.warheads > 15) r.armsRace = year - 5;
  }

  if (key === 2025) {
    const members = s.civs.filter((c) => c.alive && !NPT_OUTSIDE.has(c.name)).map((c) => c.id);
    s.treaties.push({ id: s.treaties.length, name: 'Treaty on the Non-Proliferation of Nuclear Weapons', kind: 'non-proliferation', members, start: 1970, end: null, cap: 0, outcome: '' });
  }
}
