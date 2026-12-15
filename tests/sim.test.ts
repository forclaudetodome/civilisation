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
    // a sudden drought or disaster can push a region above its (reduced) capacity for a few years
    for (let p = 0; p < s.prov.pop.length; p++) if (s.prov.droughtYears[p] === 0 && s.prov.devastation[p] < 0.05) expect(s.prov.pop[p]).toBeLessThanOrEqual(s.prov.capacity[p] * 1.2 + 100);
  });
  it('civilisations emerge from farming populations', () => {
    const s = run('emerge', 'dawn', 800);
    expect(s.civs.length).toBeGreaterThan(0);
  });
  it.each(['ancient', 'medieval', 'industrial', 'modern', 'custom'] as ScenarioId[])('scenario %s starts with states and runs cleanly', (sc) => {
    const s = run('scen-' + sc, sc, 60);
    const alive = s.civs.filter((c) => c.alive);
    expect(alive.length).toBeGreaterThan(1);
    for (const c of alive) {
      expect(Number.isFinite(c.gdp)).toBe(true);
      expect(Number.isFinite(c.stability)).toBe(true);
      expect(c.techs.reduce((a, b) => a + b, 0)).toBeGreaterThan(0);
    }
    for (let p = 0; p < s.prov.pop.length; p++) expect(Number.isFinite(s.prov.pop[p])).toBe(true);
  });
  it('technology advances over time', () => {
    const s = createScenario({ ...DEFAULT_SETTINGS, size: 'small', seed: 'tech-adv', scenario: 'ancient' });
    const before = Math.max(...s.civs.map((c) => c.techScore));
    for (let y = 0; y < 1000; y++) stepYear(s);
    expect(Math.max(...s.civs.filter((c) => c.alive).map((c) => c.techScore))).toBeGreaterThan(before);
  });
});

describe('international relations', () => {
  it('wars are declared and settled, and borders stay consistent', () => {
    const s = run('wars-test', 'medieval', 300);
    expect(s.wars.length).toBeGreaterThan(0);
    expect(s.wars.some((w) => w.end !== null)).toBe(true);
    expect(s.tradeLinks.length).toBeGreaterThan(0);
    for (let p = 0; p < s.prov.owner.length; p++) {
      const o = s.prov.owner[p];
      if (o >= 0) expect(s.civs[o].alive).toBe(true);
      const c = s.prov.controller[p];
      if (c >= 0) expect(s.wars.some((w) => w.end === null && (w.attackers.includes(c) || w.defenders.includes(c)))).toBe(true);
    }
    for (const c of s.civs) if (c.alive) { expect(Number.isFinite(c.stability)).toBe(true); expect(c.atWar).toBe(s.wars.filter((w) => w.end === null && (w.attackers.includes(c.id) || w.defenders.includes(c.id))).length); }
  });
});

describe('climate and environment', () => {
  it('industrial economies raise CO2 and warm the planet; values stay bounded', () => {
    const s = run('climate-test', 'modern', 150);
    expect(s.climate.co2).toBeGreaterThan(290);
    expect(s.climate.forced).toBeGreaterThan(0);
    expect(Number.isFinite(s.climate.anomaly)).toBe(true);
    for (let p = 0; p < s.prov.pop.length; p++) {
      expect(s.prov.degradation[p]).toBeLessThanOrEqual(0.8);
      expect(s.prov.pollution[p]).toBeLessThanOrEqual(1);
      expect(s.prov.climateYield[p]).toBeGreaterThan(0);
    }
  });
  it('disasters happen and are recorded', () => {
    const s = run('hazard-test', 'medieval', 200);
    expect(s.disasters.length).toBeGreaterThan(0);
  });
});
