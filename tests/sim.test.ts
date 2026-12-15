import { describe, it, expect } from 'vitest';
import { createScenario } from '../src/sim/scenario';
import { DEFAULT_SETTINGS } from '../src/sim/worldgen';
import { stepYear } from '../src/sim/engine';
import type { ScenarioId } from '../src/sim/types';

const run = (seed: string, scenario: ScenarioId, years: number) => {
  const s = createScenario({ ...DEFAULT_SETTINGS, size: 'small', seed, scenario });
  for (let y = 0; y < years; y++) stepYear(s);
  return s;
};

describe('simulation', () => {
  it('is deterministic for the same seed', () => {
    const a = run('det-test', 'dawn', 300), b = run('det-test', 'dawn', 300);
    expect(Array.from(a.prov.pop)).toEqual(Array.from(b.prov.pop));
    expect(a.civs.map((c) => c.name)).toEqual(b.civs.map((c) => c.name));
  });
  it('populations stay bounded by carrying capacity', () => {
    const s = run('bounds', 'dawn', 600);
    for (let p = 0; p < s.prov.pop.length; p++) expect(s.prov.pop[p]).toBeLessThanOrEqual(s.prov.capacity[p] * 1.2 + 100);
  });
  it('civilisations emerge from farming populations', () => {
    const s = run('emerge', 'dawn', 800);
    expect(s.civs.length).toBeGreaterThan(0);
  });
});
