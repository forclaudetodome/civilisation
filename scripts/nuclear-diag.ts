/**
 * Nuclear and world-shock diagnostics: npm run nukes -- <seed> <scenario> <years>
 * Prints arsenals, treaties and nuclear events; SHOCK=meteorite|pandemic|storm applies a shock in year 10.
 */
import { createScenario } from '../src/sim/scenario';
import { DEFAULT_SETTINGS } from '../src/sim/worldgen';
import { stepYear } from '../src/sim/engine';
import { Ctx } from '../src/sim/context';
import { applyIntervention } from '../src/sim/interventions';
import { TECH_INDEX, TECHS } from '../src/sim/techs';
import type { ScenarioId } from '../src/sim/types';

const seed = process.argv[2] ?? 'amber';
const scenario = (process.argv[3] ?? 'modern') as ScenarioId;
const years = Number(process.argv[4] ?? 300);
const s = createScenario({ ...DEFAULT_SETTINGS, seed, scenario, size: (process.env.SIZE as any) ?? 'medium' });
const t0 = performance.now();
const pat = /Xeno|Zero-point|Alien Cog|Gravitics|nuclear|treaty|arms race|knowledge|meteor|asteroid|artefact|Stone|pandemic|superstorm|deflect|skies|famine|collapse/i;
for (let y = 0; y < years; y++) {
  if (y === 10 && process.env.SHOCK) {
    const ctx = new Ctx(s);
    const kind = process.env.SHOCK;
    const r = kind === 'meteorite' ? applyIntervention(ctx, { kind: 'meteorite', province: -1, size: Number(process.env.SIZE_M ?? 2) as 1 | 2 | 3, alien: 'certain' })
      : kind === 'pandemic' ? applyIntervention(ctx, { kind: 'pandemic', severity: 0.8 })
      : kind === 'crisis' ? (() => { const p = s.civs.filter((c) => c.alive).sort((a, b) => b.pop - a.pop); for (const c of p.slice(0, 2)) { applyIntervention(ctx, { kind: 'tech-grant', civ: c.id, tech: TECH_INDEX.icbm }); applyIntervention(ctx, { kind: 'tech-grant', civ: c.id, tech: TECH_INDEX.nukes }); applyIntervention(ctx, { kind: 'arsenal', civ: c.id, delta: Number(process.env.WARHEADS ?? 600) }); } let r; for (let k = 0; k < 30; k++) { r = applyIntervention(ctx, { kind: 'nuclear-crisis', a: p[0].id, b: p[1].id }); if (/escalated/.test(r.message)) break; } return r!; })()
      : applyIntervention(ctx, { kind: 'solar-storm', severity: 0.8 });
    ctx.finish();
    console.log(`  ${s.year}: SHOCK ${r.message}`);
    for (const e of ctx.newEvents) console.log(`  ${e.year}: ${e.title} — ${e.text}`);
  }
  const ev = stepYear(s);
  for (const e of ev) if (pat.test(e.title) && !/^Economic/.test(e.title)) console.log(`  ${e.year}: ${e.title}${e.importance >= 3 && /strike|exchange|knowledge|meteor|asteroid|found|takes/i.test(e.title) ? ' — ' + e.text : ''}`);
  if ((y + 1) % Math.max(1, Math.floor(years / 12)) === 0) {
    const pop = s.prov.pop.reduce((a, b) => a + b, 0);
    const powers = s.civs.filter((c) => c.alive && c.warheads >= 1).map((c) => `${c.name}:${Math.round(c.warheads)}`).join(' ');
    const soot = s.climate.soot.toFixed(1);
    console.log(`${s.year}: pop ${(pop / 1e6).toFixed(0)}M dT ${s.climate.anomaly.toFixed(2)} soot ${soot} wars ${s.wars.filter((w) => w.end === null).length} taboo ${s.nuclear.taboo.toFixed(2)} det ${s.nuclear.detonations} | ${powers || 'no nuclear powers'} | treaties ${s.treaties.filter((t) => t.end === null).map((t) => t.kind[0]).join('')}`);
  }
}
const alien = s.civs.filter((c) => c.alive).map((c) => [c.name, TECHS.filter((t, i) => t.alien && c.techs[i]).map((t) => t.name)] as const).filter(([, l]) => l.length);
if (alien.length) console.log('alien technology:', alien.map(([n, l]) => `${n}: ${l.join(', ')}`).join(' | '));
console.log(`${years} years in ${Math.round(performance.now() - t0)} ms`);
for (const a of s.artefacts) { const h = s.civs[a.holder]; console.log(`artefact ${a.name} holder ${h?.name ?? '-'} found ${a.foundYear} access ${h?.xenoAccess} progress ${h ? Math.round(h.research[TECH_INDEX.xenostudy]) : '-'} era ${h?.era} rate ${h?.researchRate.toFixed(1)} focus ${h?.focus}`); }
