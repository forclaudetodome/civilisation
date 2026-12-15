import { Rng } from './rng';

/**
 * Procedural languages. Each culture owns a phonology (consonant/vowel inventories, syllable
 * shapes and characteristic endings); every name it produces (civilisations, cities, religions)
 * comes from that phonology, so neighbouring peoples sound related but distinct. Daughter
 * languages are created by mutating a parent's inventories.
 */
export interface Language {
  onsets: string[];
  vowels: string[];
  codas: string[];
  minSyl: number;
  maxSyl: number;
  codaChance: number;
  placeEnds: string[];   // e.g. -ia, -ar, -heim
  peopleEnds: string[];  // adjective endings
  cityEnds: string[];
  doubleVowel: number;
}

const ONSETS = ['b', 'c', 'd', 'f', 'g', 'h', 'j', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'w', 'z', 'th', 'sh', 'kh', 'ch', 'br', 'dr', 'tr', 'kr', 'gr', 'st', 'sk', 'pr', 'qu', 'y', 'zh', 'ts', 'mb', 'nd', 'gh', 'x'];
const VOWELS = ['a', 'e', 'i', 'o', 'u', 'a', 'e', 'i', 'o', 'ai', 'ei', 'au', 'ou', 'ia', 'y', 'ae', 'io', 'ea'];
const CODAS = ['n', 'r', 'l', 's', 'm', 'th', 'k', 'sh', 't', 'nd', 'rn', 'x', 'ng', 'z', 'st', 'rk'];
const PLACE = ['ia', 'a', 'ar', 'an', 'or', 'um', 'is', 'ea', 'heim', 'land', 'stan', 'ova', 'ania', 'eth', 'ur', 'ai', 'esh', 'oth', 'ene', 'ica', 'ira', 'ay', 'ond'];
const PEOPLE = ['ian', 'an', 'ese', 'i', 'ic', 'ish', 'ite', 'ar', 'en', 'ov', 'ine'];
const CITY = ['a', 'on', 'is', 'ar', 'eth', 'ium', 'grad', 'pur', 'ton', 'bad', 'polis', 'ka', 'mar', 'dun', 'esh', 'ai', 'or', 'em', 'kesh', 'ara', 'holm', 'ville'];

function sample<T>(rng: Rng, arr: readonly T[], n: number): T[] {
  return rng.shuffle([...arr]).slice(0, n);
}

export function makeLanguage(rng: Rng): Language {
  return {
    onsets: sample(rng, ONSETS, rng.int(7, 14)),
    vowels: sample(rng, VOWELS, rng.int(3, 7)),
    codas: sample(rng, CODAS, rng.int(2, 6)),
    minSyl: 1 + (rng.chance(0.3) ? 1 : 0),
    maxSyl: rng.int(2, 4),
    codaChance: rng.range(0.15, 0.55),
    placeEnds: sample(rng, PLACE, 3),
    peopleEnds: sample(rng, PEOPLE, 2),
    cityEnds: sample(rng, CITY, 4),
    doubleVowel: rng.range(0, 0.15),
  };
}

export function mutateLanguage(l: Language, rng: Rng): Language {
  const swap = (arr: string[], pool: readonly string[], k: number) => {
    const a = [...arr];
    for (let i = 0; i < k; i++) a[rng.int(0, a.length)] = rng.pick(pool);
    return [...new Set(a)];
  };
  return {
    ...l,
    onsets: swap(l.onsets, ONSETS, rng.int(1, 4)),
    vowels: swap(l.vowels, VOWELS, rng.int(0, 2)),
    codas: swap(l.codas, CODAS, rng.int(1, 2)),
    codaChance: Math.min(0.7, Math.max(0.05, l.codaChance + rng.range(-0.1, 0.1))),
    placeEnds: swap(l.placeEnds, PLACE, 1),
    peopleEnds: rng.chance(0.4) ? swap(l.peopleEnds, PEOPLE, 1) : l.peopleEnds,
    cityEnds: swap(l.cityEnds, CITY, 2),
  };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function word(l: Language, rng: Rng, minSyl = l.minSyl, maxSyl = l.maxSyl): string {
  const n = rng.int(minSyl, maxSyl + 1);
  let w = '';
  for (let i = 0; i < n; i++) {
    if (i === 0 || rng.chance(0.85)) w += rng.pick(l.onsets);
    w += rng.pick(l.vowels);
    if (rng.chance(l.doubleVowel)) w += rng.pick(l.vowels);
    if (rng.chance(l.codaChance) && i === n - 1) w += rng.pick(l.codas);
  }
  // tidy awkward clusters
  w = w.replace(/(.)\1\1+/g, '$1$1').replace(/([aeiouy]{2})[aeiouy]+/g, '$1').replace(/^([^aeiouy]{3,})/, (m) => m.slice(-2));
  if (w.length > 11) w = w.slice(0, 9);
  return w;
}

function joinEnd(root: string, end: string): string {
  const v = /[aeiouy]$/.test(root), ev = /^[aeiouy]/.test(end);
  if (v && ev) return root.slice(0, -1) + end;
  return root + end;
}

export function placeName(l: Language, rng: Rng): { name: string; root: string } {
  const root = word(l, rng, 1, Math.min(2, l.maxSyl));
  return { name: cap(joinEnd(root, rng.pick(l.placeEnds))), root };
}
export function adjectiveFrom(l: Language, root: string, rng: Rng): string { return cap(joinEnd(root, rng.pick(l.peopleEnds))); }
export function cityName(l: Language, rng: Rng): string {
  if (rng.chance(0.45)) return cap(word(l, rng, 2, Math.max(2, l.maxSyl)));
  return cap(joinEnd(word(l, rng, 1, 2), rng.pick(l.cityEnds)));
}
export function personName(l: Language, rng: Rng): string { return cap(word(l, rng, 2, 3)); }
