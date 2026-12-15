/**
 * Deterministic, serialisable pseudo-random number generator (sfc32).
 * All simulation randomness flows through an Rng whose state is stored in
 * the simulation state, so identical seeds + identical interventions give
 * identical histories.
 */
export class Rng {
  a: number; b: number; c: number; d: number;
  constructor(seed: number | number[]) {
    if (Array.isArray(seed)) {
      [this.a, this.b, this.c, this.d] = seed.map((v) => v >>> 0) as [number, number, number, number];
    } else {
      this.a = 0x9e3779b9; this.b = 0x243f6a88; this.c = 0xb7e15162; this.d = seed >>> 0;
      for (let i = 0; i < 15; i++) this.nextU32();
    }
  }
  nextU32(): number {
    const t = (((this.a + this.b) | 0) + this.d) | 0;
    this.d = (this.d + 1) | 0;
    this.a = this.b ^ (this.b >>> 9);
    this.b = (this.c + (this.c << 3)) | 0;
    this.c = (this.c << 21) | (this.c >>> 11);
    this.c = (this.c + t) | 0;
    return t >>> 0;
  }
  /** Uniform float in [0,1). */
  next(): number { return this.nextU32() / 4294967296; }
  range(lo: number, hi: number): number { return lo + (hi - lo) * this.next(); }
  int(lo: number, hiExclusive: number): number { return lo + Math.floor(this.next() * (hiExclusive - lo)); }
  chance(p: number): boolean { return this.next() < p; }
  pick<T>(arr: readonly T[]): T { return arr[Math.floor(this.next() * arr.length)]; }
  /** Approximately normal(0,1) via sum of uniforms (cheap, deterministic). */
  normal(): number { return (this.next() + this.next() + this.next() + this.next() - 2) * 1.732; }
  weighted(weights: ArrayLike<number>): number {
    let total = 0;
    for (let i = 0; i < weights.length; i++) total += Math.max(0, weights[i]);
    if (total <= 0) return -1;
    let r = this.next() * total;
    for (let i = 0; i < weights.length; i++) {
      r -= Math.max(0, weights[i]);
      if (r < 0) return i;
    }
    return weights.length - 1;
  }
  shuffle<T>(arr: T[]): T[] {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }
  getState(): number[] { return [this.a, this.b, this.c, this.d]; }
  fork(salt: number): Rng { return new Rng(hash2(this.nextU32(), salt)); }
}

/** Hash a string to a 32-bit seed (FNV-1a + avalanche). */
export function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return avalanche(h);
}
export function avalanche(h: number): number {
  h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}
export function hash2(a: number, b: number): number { return avalanche((a * 0x9e3779b1) ^ avalanche(b + 0x632be5ab)); }
export function hash3(a: number, b: number, c: number): number { return hash2(hash2(a, b), c); }
/** Hash to float in [0,1). */
export function hashFloat(a: number, b: number, c = 0): number { return hash3(a, b, c) / 4294967296; }

export function randomSeedString(): string {
  const words = ['amber', 'basalt', 'cedar', 'delta', 'ember', 'fjord', 'granite', 'harbor', 'indigo', 'jade',
    'kestrel', 'lotus', 'meridian', 'nimbus', 'onyx', 'prairie', 'quartz', 'river', 'sierra', 'tundra',
    'umber', 'valley', 'willow', 'xenon', 'yarrow', 'zephyr', 'atlas', 'boreal', 'coral', 'dune'];
  const r = Math.random;
  return `${words[Math.floor(r() * words.length)]}-${words[Math.floor(r() * words.length)]}-${Math.floor(r() * 9000 + 1000)}`;
}
