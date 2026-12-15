import { techLevel } from '../techs';
import type { Ctx } from '../context';

/** Recompute per-civilisation aggregates; sample history series and border snapshots. */
export function statsSystem(ctx: Ctx, record: boolean) {
  const s = ctx.s, pr = s.prov, geo = s.world.provinces;
  for (const c of s.civs) { c.pop = 0; c.provinces = 0; c.area = 0; c.urban = 0; c.colonies = 0; }
  let wpop = 0, wurban = 0, wfarm = 0;
  for (let p = 0; p < geo.length; p++) {
    const pop = pr.pop[p];
    wpop += pop; wurban += pop * pr.urban[p]; wfarm += pop * pr.farming[p];
    const o = pr.owner[p];
    if (o < 0) continue;
    const c = s.civs[o];
    c.pop += pop; c.provinces++; c.colonies += pr.colony[p]; c.area += geo[p].tileCount; c.urban += pop * pr.urban[p];
  }
  for (const c of s.civs) {
    if (!c.alive) continue;
    c.urban = c.pop > 0 ? c.urban / c.pop : 0;
    if (c.pop > c.peakPop) c.peakPop = c.pop;
    if (c.provinces > c.peakProvinces) c.peakProvinces = c.provinces;
  }
  if (!record) return;
  const S = s.series;
  S.year.push(s.year); S.pop.push(wpop); S.civs.push(s.civs.filter((c) => c.alive).length);
  S.urban.push(wpop > 0 ? wurban / wpop : 0); S.farming.push(wpop > 0 ? wfarm / wpop : 0);
  let gdp = 0, tech = 0, tp = 0;
  for (let p = 0; p < geo.length; p++) gdp += pr.gdp[p];
  for (const c of s.civs) if (c.alive) { tech += techLevel(c.techs, c.era) * c.pop; tp += c.pop; }
  S.gdp.push(gdp); S.tech.push(tp > 0 ? tech / tp : 0);
  S.wars.push(s.wars.filter((w) => w.end === null).length);
  S.tradeLinks.push(s.tradeLinks.length);
  S.temp.push(Math.round(s.climate.anomaly * 100) / 100); S.co2.push(Math.round(s.climate.co2));
  S.warheads.push(Math.round(s.civs.reduce((a, c) => a + (c.alive ? c.warheads : 0), 0)));
  S.religions.push(new Set(Array.from(pr.religion).filter((r) => r >= 0)).size);
  for (const c of s.civs) {
    if (!c.alive) continue;
    const prev = c.series.pop.length ? c.series.pop[c.series.pop.length - 1] : 0;
    for (const m of [1e6, 1e7, 1e8, 1e9]) {
      if (prev > 0 && prev < m && c.pop >= m) ctx.emit('population', m >= 1e7 ? 3 : 2, `${c.name} passes ${fmtM(m)} people`, `The population of ${c.name} has grown past ${fmtM(m)}.`, [c.id], c.capital);
    }
    c.series.year.push(s.year); c.series.pop.push(c.pop); c.series.territory.push(c.provinces);
    c.series.gdp.push(c.gdp); c.series.tech.push(Math.round(techLevel(c.techs, c.era) * 100) / 100); c.series.stability.push(c.stability); c.series.military.push(c.military); c.series.warheads.push(Math.round(c.warheads));
  }
}
const fmtM = (m: number) => (m >= 1e9 ? `${m / 1e9} billion` : `${m / 1e6} million`);

export function snapshotOwners(ctx: Ctx) {
  ctx.s.ownerSnapshots.push({ year: ctx.s.year, owner: ctx.s.prov.owner.slice() });
}
