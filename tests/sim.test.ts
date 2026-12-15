import { describe, it, expect } from 'vitest';
import { createScenario } from '../src/sim/scenario';
import { DEFAULT_SETTINGS } from '../src/sim/worldgen';
import { stepYear } from '../src/sim/engine';
import type { ScenarioId } from '../src/sim/types';
import { Ctx } from '../src/sim/context';
import { applyIntervention, type Intervention } from '../src/sim/interventions';
import { ERA_TECH_COUNT, TECHS, TECH_COUNT, TECH_INDEX } from '../src/sim/techs';
import { declareWar } from '../src/sim/systems/war';
import { launch } from '../src/sim/systems/nuclear';
import { migrateState } from '../src/sim/migrate';
import { SAVE_FORMAT_VERSION } from '../src/config';
import { parseYear, plural } from '../src/sim/text';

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
    // states move food between their regions, so a core region can sit somewhat above its own capacity
    let pop = 0, cap = 0;
    for (let p = 0; p < s.prov.pop.length; p++) {
      pop += s.prov.pop[p]; cap += s.prov.capacity[p];
      if (s.prov.droughtYears[p] === 0 && s.prov.devastation[p] < 0.05) expect(s.prov.pop[p]).toBeLessThanOrEqual(s.prov.capacity[p] * 1.5 + 100);
    }
    expect(pop).toBeLessThanOrEqual(cap * 1.05);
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

describe('overseer interventions', () => {
  const act = (s: ReturnType<typeof run>, a: Intervention) => { const ctx = new Ctx(s); const r = applyIntervention(ctx, a); ctx.finish(); return r; };
  it('grants a technology with its prerequisites and records it', () => {
    const s = run('int-tech', 'medieval', 5);
    const civ = s.civs.find((c) => c.alive)!;
    const tech = TECHS.findIndex((t, i) => !civ.techs[i] && t.era >= 6);
    const r = act(s, { kind: 'tech-grant', civ: civ.id, tech });
    expect(r.ok).toBe(true);
    expect(civ.techs[tech]).toBeTruthy();
    for (const id of TECHS[tech].req) expect(civ.techs[TECHS.findIndex((t) => t.id === id)]).toBeTruthy();
    expect(s.interventions.length).toBe(1);
    expect(s.events.some((e) => e.category === 'intervention')).toBe(true);
  });
  it('declares war and imposes peace', () => {
    const s = run('int-war', 'medieval', 5);
    const [a, b] = s.civs.filter((c) => c.alive);
    expect(act(s, { kind: 'war', a: a.id, b: b.id }).ok).toBe(true);
    const war = s.wars.find((w) => w.end === null);
    expect(war).toBeTruthy();
    expect(act(s, { kind: 'peace', war: war!.id }).ok).toBe(true);
    expect(war!.end).toBe(s.year);
    expect(s.civs[a.id].atWar + s.civs[b.id].atWar).toBe(0);
  });
  it('shifts the climate and keeps running deterministically', () => {
    const s = run('int-clim', 'medieval', 5);
    const before = s.climate.overseer;
    expect(act(s, { kind: 'climate', delta: 2 }).ok).toBe(true);
    expect(s.climate.overseer).toBeCloseTo(before + 2);
    for (let y = 0; y < 30; y++) stepYear(s);
    for (let p = 0; p < s.prov.pop.length; p++) expect(Number.isFinite(s.prov.pop[p])).toBe(true);
  });
});

describe('history and timeline', () => {
  it('keeps a border snapshot every decade for map playback', () => {
    const s = run('snap-test', 'ancient', 100);
    const years = s.ownerSnapshots.map((x) => x.year);
    expect(years.length).toBeGreaterThanOrEqual(10);
    for (let i = 1; i < years.length; i++) expect(years[i] - years[i - 1]).toBeLessThanOrEqual(10);
    expect(s.ownerSnapshots[0].owner.length).toBe(s.prov.owner.length);
  });
  it('parses years typed into the timeline', () => {
    expect(parseYear('1200')).toBe(1200);
    expect(parseYear('500 BCE')).toBe(-500);
    expect(parseYear('-3,000')).toBe(-3000);
    expect(parseYear('44 bc')).toBe(-44);
    expect(parseYear('1066 AD')).toBe(1066);
    expect(parseYear('soon')).toBeNull();
    expect(plural(1, 'year')).toBe('1 year');
    expect(plural(3, 'battle')).toBe('3 battles');
  });
});

describe('long-run balance', () => {
  it('a dawn world stays healthy and eventful over 4,000 years', () => {
    const s = run('long-run', 'dawn', 4000);
    const alive = s.civs.filter((c) => c.alive);
    expect(alive.length).toBeGreaterThan(2);
    // states move food between their regions, so the bound holds for the world as a whole
    let pop = 0, cap = 0;
    for (let p = 0; p < s.prov.pop.length; p++) { expect(Number.isFinite(s.prov.pop[p])).toBe(true); pop += s.prov.pop[p]; cap += s.prov.capacity[p]; }
    expect(pop).toBeLessThanOrEqual(cap * 1.1);
    for (const c of alive) { expect(Number.isFinite(c.gdp)).toBe(true); expect(Number.isFinite(c.stability)).toBe(true); }
    // history keeps moving: wars still start in the last thousand years
    expect(s.wars.filter((w) => w.start > s.year - 1000).length).toBeGreaterThan(0);
    // technology has advanced well beyond the Neolithic but not run out
    const maxEra = Math.max(...alive.map((c) => c.era));
    expect(maxEra).toBeGreaterThanOrEqual(4);
  }, 60000);
  it('economic crises happen in market economies', () => {
    const s = run('crisis-test', 'industrial', 150);
    expect(s.events.some((e) => e.category === 'economy' && e.title.startsWith('Economic crisis'))).toBe(true);
  });
  it('advanced societies leave the land and stay below carrying capacity', () => {
    const s = run('modern-balance', 'modern', 150);
    let pop = 0, ag = 0, cap = 0;
    for (const c of s.civs) if (c.alive && c.era >= 9) { pop += c.pop; ag += c.agShare * c.pop; }
    for (let p = 0; p < s.prov.pop.length; p++) if (s.prov.owner[p] >= 0 && s.civs[s.prov.owner[p]].era >= 9) cap += s.prov.capacity[p];
    expect(pop).toBeGreaterThan(0);
    expect(ag / pop).toBeLessThan(0.25);
    expect(pop / cap).toBeLessThan(0.95);
  });
});

describe('future era, nuclear weapons and world shocks', () => {
  const act = (s: ReturnType<typeof run>, a: Intervention) => { const ctx = new Ctx(s); const r = applyIntervention(ctx, a); ctx.finish(); return r; };
  const total = (s: ReturnType<typeof run>) => s.prov.pop.reduce((a, b) => a + b, 0);
  const armTwo = (s: ReturnType<typeof run>, n: number) => {
    const [a, b] = s.civs.filter((c) => c.alive).sort((x, y) => y.pop - x.pop);
    for (const c of [a, b]) {
      act(s, { kind: 'tech-grant', civ: c.id, tech: TECH_INDEX.nukes });
      act(s, { kind: 'tech-grant', civ: c.id, tech: TECH_INDEX.icbm });
      expect(act(s, { kind: 'arsenal', civ: c.id, delta: n }).ok).toBe(true);
    }
    return [a, b];
  };

  it('alien technologies sit outside the era ladder and are never granted by scenarios', () => {
    expect(ERA_TECH_COUNT.reduce((a, b) => a + b, 0)).toBe(TECHS.filter((t) => !t.alien).length);
    const s = createScenario({ ...DEFAULT_SETTINGS, size: 'small', seed: 'future', scenario: 'custom', startEra: 11 });
    for (const c of s.civs) expect(TECHS.some((t, i) => t.alien && c.techs[i])).toBe(false);
  });
  it('a full nuclear exchange devastates regions, causes a nuclear winter and a famine', () => {
    const s = run('nuke-war', 'modern', 5);
    const [a, b] = armTwo(s, 800);
    const before = total(s);
    const ctx = new Ctx(s);
    const w = declareWar(ctx, a, b, 'conquest');
    launch(ctx, w, a, w.defenders, 'full', 0);
    ctx.finish();
    expect(s.nuclear.detonations).toBeGreaterThan(100);
    expect(s.climate.soot).toBeGreaterThan(20);
    expect(Math.max(...Array.from(s.prov.fallout))).toBeGreaterThan(0.5);
    for (let y = 0; y < 4; y++) stepYear(s);
    expect(s.climate.anomaly).toBeLessThan(-1.5);
    expect(total(s)).toBeLessThan(before * 0.9);
    // the veil settles and harvests recover
    for (let y = 0; y < 40; y++) stepYear(s);
    expect(s.climate.soot).toBeLessThan(1);
    expect(s.climate.anomaly).toBeGreaterThan(-1);
  });
  it('nuclear powers build arsenals and deter attacks; treaties stay consistent', () => {
    const s = run('arms', 'modern', 2);
    const [a] = armTwo(s, 50);
    for (let y = 0; y < 120; y++) stepYear(s);
    expect(s.series.warheads.some((x) => x > 0)).toBe(true);
    for (const t of s.treaties) {
      expect(t.members.length).toBeGreaterThan(0);
      if (t.end !== null) expect(t.end).toBeGreaterThanOrEqual(t.start);
    }
    for (const c of s.civs) expect(Number.isFinite(c.warheads) && c.warheads >= 0).toBe(true);
    expect(a.nuclearSince).not.toBeNull();
  });
  it('a meteorite kills, darkens the sky and can bring an alien artefact that is studied', () => {
    const s = run('sky', 'industrial', 5);
    const before = total(s);
    const r = act(s, { kind: 'meteorite', province: -1, size: 2, alien: 'certain' });
    expect(r.ok).toBe(true);
    expect(total(s)).toBeLessThan(before);
    expect(s.climate.soot).toBeGreaterThan(10);
    expect(s.artefacts.length).toBe(1);
    expect(s.strikes.some((x) => x.kind === 'impact')).toBe(true);
    for (let y = 0; y < 150; y++) stepYear(s);
    const holder = s.civs[s.artefacts[0].holder];
    if (holder) expect(holder.xenoAccess).toBe(1);
    expect(s.civs.some((c) => c.techs[TECH_INDEX.xenostudy])).toBe(true);
  });
  it('pandemics and solar storms are applied and recorded', () => {
    const s = run('shock', 'modern', 3);
    expect(act(s, { kind: 'pandemic', severity: 0.5 }).ok).toBe(true);
    expect(Array.from(s.prov.infected).filter((x) => x >= 0).length).toBeGreaterThan(1);
    expect(act(s, { kind: 'solar-storm', severity: 0.8 }).ok).toBe(true);
    expect(s.civs.some((c) => c.alive && c.crisis > 0.1)).toBe(true);
    expect(s.interventions.map((r) => r.kind)).toEqual(['pandemic', 'solar-storm']);
  });
  it('migrates saves from format 6', () => {
    const s = run('migrate', 'industrial', 3) as any;
    const old = TECH_COUNT - 18; // technologies added in format 7
    for (const c of s.civs) { c.techs = c.techs.slice(0, old); c.banned = c.banned.slice(0, old); c.research = c.research.slice(0, old); delete c.warheads; delete c.series.warheads; }
    delete s.prov.fallout; delete s.treaties; delete s.nuclear; delete s.series.warheads; s.version = 6;
    const m = migrateState(s);
    expect(m.version).toBe(SAVE_FORMAT_VERSION);
    expect(m.civs[0].techs.length).toBe(TECH_COUNT);
    for (let y = 0; y < 20; y++) stepYear(m);
  });
});
