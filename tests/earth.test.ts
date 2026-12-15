import { describe, it, expect, beforeAll } from 'vitest';
import { DEFAULT_SETTINGS } from '../src/sim/worldgen';
import { loadEarthData, EARTH_STARTS, type EarthData } from '../src/sim/earth/data';
import { createEarthScenario } from '../src/sim/earth/scenario';
import { statesFor } from '../src/sim/earth/borders';
import { CITIES } from '../src/sim/earth/cities';
import { stepYear } from '../src/sim/engine';
import type { WorldSettings } from '../src/sim/types';

let data: EarthData;
beforeAll(async () => { data = await loadEarthData(); });
const settings = (year: number, seed = 'earth-test'): WorldSettings => ({ ...DEFAULT_SETTINGS, seed, size: 'small', scenario: 'earth', earthYear: year });

describe('Real Earth', () => {
  it('names only real countries and cities in its borders', () => {
    const countries = new Set(data.countries.names);
    const cities = new Set(CITIES.flatMap((c) => [c.name, ...(c.old ?? []).map((o) => o[1])]));
    for (const st of EARTH_STARTS) {
      for (const spec of statesFor(st.year, data.countries.names)) {
        for (const part of [...spec.parts, ...(spec.colonies ?? []).flatMap((c) => c.parts)]) {
          const cs = typeof part === 'string' ? [part] : part.c === undefined ? [] : [part.c].flat();
          for (const c of cs) expect(countries.has(c), `${st.label}: ${spec.name} → ${c}`).toBe(true);
        }
        if (spec.capital) expect(cities.has(spec.capital), `${st.label}: capital ${spec.capital}`).toBe(true);
      }
    }
  });

  it.each(EARTH_STARTS.map((s) => [s.label, s.year] as const))('starts in %s with real states', (_label, year) => {
    const s = createEarthScenario(settings(year), data);
    expect(s.year).toBe(year);
    const alive = s.civs.filter((c) => c.alive);
    expect(alive.length).toBeGreaterThan(15);
    for (const c of alive) expect(c.provinces, c.name).toBeGreaterThan(0);
    const pop = s.prov.pop.reduce((a, b) => a + b, 0);
    expect(pop).toBeGreaterThan(50e6);
    expect(Number.isFinite(pop)).toBe(true);
  });

  it('keeps the historical map through the warm-up', () => {
    const s = createEarthScenario(settings(1914), data);
    const name = (n: string) => s.civs.find((c) => c.name === n);
    expect(name('German Empire')?.alive).toBe(true);
    expect(name('Russian Empire')?.alive).toBe(true);
    expect(s.cityNames[name('French Third Republic')!.capital]).toBe('Paris');
    expect(s.civs.filter((c) => c.overlord >= 0).map((c) => c.name)).toContain('Dominion of Canada');
  });

  it('is deterministic and runs on', () => {
    const a = createEarthScenario(settings(1492, 'same'), data);
    const b = createEarthScenario(settings(1492, 'same'), data);
    for (let k = 0; k < 40; k++) { stepYear(a); stepYear(b); }
    expect(Array.from(a.prov.owner)).toEqual(Array.from(b.prov.owner));
    expect(a.prov.pop.every((v) => Number.isFinite(v) && v >= 0)).toBe(true);
  });
});
