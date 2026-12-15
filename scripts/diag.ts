/** Balancing diagnostics: npm run diag -- <seed> <scenario> <years> <every> */
import { createScenario } from '../src/sim/scenario';
import { DEFAULT_SETTINGS } from '../src/sim/worldgen';
import { stepYear } from '../src/sim/engine';
import type { ScenarioId } from '../src/sim/types';

const [seed = 'amber', scenario = 'modern', yearsS = '300', everyS = '30'] = process.argv.slice(2);
const s = createScenario({ ...DEFAULT_SETTINGS, seed, scenario: scenario as ScenarioId, ...(process.env.SIZE ? { size: process.env.SIZE as 'small' } : {}) });
const years = Number(yearsS), every = Number(everyS);
const report = () => {
  const pr = s.prov; let pop = 0, cap = 0, b = 0, d = 0, fpc = 0, ag = 0, urb = 0, owned = 0;
  for (let p = 0; p < pr.pop.length; p++) { const x = pr.pop[p]; pop += x; cap += pr.capacity[p]; b += pr.births[p] * x; d += pr.deaths[p] * x; fpc += pr.foodPC[p] * x; ag += pr.agShare[p] * x; urb += pr.urban[p] * x; if (pr.owner[p] >= 0) owned += x; }
  const alive = s.civs.filter((c) => c.alive);
  const eraCount = new Map<number, number>(); for (const c of alive) eraCount.set(c.era, (eraCount.get(c.era) ?? 0) + 1);
  const meanEra = alive.reduce((a, c) => a + c.era * c.pop, 0) / Math.max(1, alive.reduce((a, c) => a + c.pop, 0));
  const wars = s.wars.filter((w) => w.end !== null && w.end > s.year - every);
  const avgLen = wars.length ? wars.reduce((a, w) => a + (w.end! - w.start), 0) / wars.length : 0;
  console.log(`${s.year}: pop ${(pop / 1e6).toFixed(0)}M cap ${(cap / 1e6).toFixed(0)}M (${(pop / cap * 100).toFixed(0)}%) birth ${(b / pop * 1000).toFixed(1)} death ${(d / pop * 1000).toFixed(1)} food ${(fpc / pop).toFixed(2)} ag ${(ag / pop).toFixed(2)} urban ${(urb / pop).toFixed(2)} inState ${(owned / pop * 100).toFixed(0)}% civs ${alive.length} meanEra ${meanEra.toFixed(1)} eras ${[...eraCount].sort((a, b) => a[0] - b[0]).map(([e, n]) => `${e}:${n}`).join(' ')} warsEnded ${wars.length} avgLen ${avgLen.toFixed(1)} dT ${s.climate.anomaly.toFixed(2)} co2 ${s.climate.co2.toFixed(0)}`);
};
report();
const t = performance.now();
for (let y = 1; y <= years; y++) { stepYear(s); if (y % every === 0) report(); }
console.log(`${((performance.now() - t) / years).toFixed(2)} ms/yr`);
