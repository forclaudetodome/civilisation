/**
 * Headless long-run simulation for testing & balancing:
 *   npm run sim -- <seed> <scenario> <years>
 */
import { createScenario } from '../src/sim/scenario';
import { DEFAULT_SETTINGS } from '../src/sim/worldgen';
import { stepYear } from '../src/sim/engine';
import type { ScenarioId } from '../src/sim/types';

const seed = process.argv[2] ?? 'amber-river-1024';
const scenario = (process.argv[3] ?? 'untouched') as ScenarioId;
const years = Number(process.argv[4] ?? 2000);
const t0 = performance.now();
const s = createScenario({ ...DEFAULT_SETTINGS, seed, scenario });
console.log(`world ready in ${Math.round(performance.now() - t0)} ms; start ${s.year}`);
const t1 = performance.now();
let major = 0;
for (let y = 0; y < years; y++) {
  const ev = stepYear(s);
  for (const e of ev) if (e.importance >= 3) { major++; if (major < 150) console.log(`  ${e.year}: ${e.title}`); }
  if ((y + 1) % Math.max(1, Math.floor(years / 10)) === 0) {
    const pop = s.prov.pop.reduce((a, b) => a + b, 0);
    const alive = s.civs.filter((c) => c.alive);
    const farm = s.series.farming[s.series.farming.length - 1];
    const big = alive.sort((a, b) => b.pop - a.pop).slice(0, 3).map((c) => `${c.name}(${c.provinces}p ${(c.pop / 1e6).toFixed(1)}M e${c.era} ${c.government} $${Math.round(c.gdpPC)} st${c.stability.toFixed(2)} edu${c.education.toFixed(1)} ag${c.agShare.toFixed(2)} u${c.urban.toFixed(2)})`).join(', ');
    const maxEra = Math.max(0, ...alive.map((c) => c.era));
    console.log(`${s.year}: pop ${(pop / 1e6).toFixed(2)}M  farming ${(farm * 100).toFixed(0)}%  civs ${alive.length}/${s.civs.length} maxEra ${maxEra} rel ${s.religions.length} wars ${s.wars.filter((w) => w.end === null).length}/${s.wars.length} trade ${s.tradeLinks.length} vassals ${alive.filter((c) => c.overlord >= 0).length} dT ${s.climate.anomaly.toFixed(2)} co2 ${s.climate.co2.toFixed(0)} epi ${s.epidemics.length}  ${big}`);
  }
}
console.log(`${years} years in ${Math.round(performance.now() - t1)} ms (${((performance.now() - t1) / years).toFixed(2)} ms/yr); ${s.events.length} events`);
