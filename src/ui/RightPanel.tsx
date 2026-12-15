import { useEffect, useState } from 'react';
import { client } from './client';
import { useStore } from './store';
import { Section, Row, Stat, fmtBig, fmtInt, fmtPct, fmtYear } from './components';
import { Flag } from './Flag';
import { LineChart } from './Chart';
import { BIOME_NAMES, RES_INFO } from '../render/palette';
import { govLabel } from '../sim/systems/polity';
import type { Civ } from '../sim/state';
import type { CivDetail as CivDetailT } from '../sim/protocol';
import { WarScore } from './LeftPanel';
import { EventLine, selectEvent } from './EventsBar';
import { TILE_KM2 } from './scene';
import { lifeExpectancy } from '../sim/systems/demography';
import { BASE_FX } from '../sim/fx';
import { SECTORS } from '../sim/state';
import { GOVS } from '../sim/government';
import { TECHS, TECH_COUNT, TECH_INDEX, techLevel } from '../sim/techs';
import { ERAS } from '../sim/types';
import { seriesColor } from './Chart';

type CivDetail = CivDetailT;

export function RightPanel() {
  const civId = useStore(client.store, (s) => s.selectedCiv);
  const prov = useStore(client.store, (s) => s.selectedProvince);
  if (civId < 0 && prov < 0) return null;
  return (
    <aside className="absolute right-3 top-3 bottom-3 w-[340px] panel rounded-xl z-20 flex flex-col overflow-hidden fade-in">
      <div className="overflow-y-auto flex-1">
        {civId >= 0 && <CivPanel id={civId} />}
        {prov >= 0 && <RegionPanel p={prov} compact={civId >= 0} />}
      </div>
    </aside>
  );
}

function useCivDetail(id: number) {
  const year = useStore(client.store, (s) => s.year);
  const [d, setD] = useState<CivDetail | null>(null);
  const bucket = Math.floor(year / 5);
  useEffect(() => { let live = true; client.query<CivDetail>({ kind: 'civ', id }).then((r) => live && setD(r)); return () => { live = false; }; }, [id, bucket]);
  return d;
}

function CivPanel({ id }: { id: number }) {
  const civ = useStore(client.store, (s) => s.civs[id]);
  const year = useStore(client.store, (s) => s.year);
  const cityNames = useStore(client.store, (s) => s.cityNames);
  const cultures = useStore(client.store, (s) => s.cultures);
  const detail = useCivDetail(id);
  if (!civ) return null;
  const age = (civ.alive ? year : civ.died ?? year) - civ.founded;
  return (
    <div>
      <div className="px-4 pt-4 pb-3 border-b border-line flex gap-3 items-start">
        <Flag flag={civ.flag} size={54} />
        <div className="flex-1 min-w-0">
          <div className="font-display text-[24px] font-semibold leading-tight truncate">{civ.name}</div>
          <div className="text-ink-2 text-[12px]">{govLabel(civ.government)}{civ.alive ? '' : ` · fell in ${fmtYear(civ.died!)}`}</div>
        </div>
        <button className="btn btn-ghost -mr-2 -mt-1" onClick={() => client.store.set({ selectedCiv: -1, selectedProvince: -1 })} aria-label="Close">✕</button>
      </div>
      <div className="grid grid-cols-3 gap-3 px-4 py-3 border-b border-line">
        <Stat label="Population" value={fmtBig(civ.pop)} />
        <Stat label="Territory" value={`${civ.provinces} regions`} sub={`${fmtBig(civ.area * TILE_KM2)} km²`} />
        <Stat label="Age" value={`${fmtInt(age)} yrs`} sub={`since ${fmtYear(civ.founded)}`} />
        <Stat label="Capital" value={cityNames[civ.capital] || '—'} />
        <Stat label="Culture" value={cultures[civ.culture]?.name ?? '—'} />
        <Stat label="Urban" value={fmtPct(civ.urban, 1)} />
        <Stat label="Era" value={ERAS[civ.era]} />
        <Stat label="GDP per person" value={fmtMoney(civ.gdpPC)} />
        <Stat label="Stability" value={fmtPct(civ.stability)} tone={civ.stability < 0.3 ? 'bad' : civ.stability > 0.6 ? 'good' : 'neutral'} />
      </div>
      <Section title="Population history">
        {detail && <LineChart series={[{ name: 'Population', x: detail.series.year, y: detail.series.pop, color: civ.color }]} format={fmtBig} yMin={0} />}
      </Section>
      <Section title="Territory history" defaultOpen={false}>
        {detail && <LineChart series={[{ name: 'Regions', x: detail.series.year, y: detail.series.territory, color: civ.color }]} yMin={0} />}
      </Section>
      <RelationsSection civ={civ} detail={detail} />
      <EconomySection civ={civ} detail={detail} />
      <PoliticsSection civ={civ} detail={detail} />
      <TechnologySection civ={civ} detail={detail} />
      <WeaponsSection civ={civ} detail={detail} />
      <Section title="History">
        {!detail && <div className="text-ink-3 text-[12px]">Loading…</div>}
        {detail && detail.eventList.length === 0 && <div className="text-ink-3 text-[12px]">No recorded events.</div>}
        <div className="-mx-3">
          {detail && detail.eventList.slice().reverse().slice(0, 60).map((e) => <EventLine key={e.id} e={e} wrap onClick={() => selectEvent(e)} />)}
        </div>
      </Section>
    </div>
  );
}

const fmtMoney = (n: number) => '$' + fmtBig(n);
type Summary = Omit<Civ, 'series' | 'events'>;

/** A single horizontal bar split into labelled shares (legend below; colour never carries identity alone). */
function ShareBar({ parts }: { parts: { label: string; value: number }[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0) || 1;
  const shown = parts.map((p, i) => ({ ...p, i, share: p.value / total }));
  return (
    <div>
      <div className="flex h-3 rounded overflow-hidden gap-[2px]">
        {shown.filter((p) => p.share > 0.004).map((p) => (
          <div key={p.label} title={`${p.label}: ${fmtPct(p.share, 1)}`} style={{ width: `${p.share * 100}%`, background: seriesColor(p.i) }} />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 mt-1.5">
        {shown.map((p) => (
          <div key={p.label} className="flex items-center gap-1.5 text-[11.5px]">
            <span className="w-2 h-2 rounded-sm shrink-0" style={{ background: seriesColor(p.i) }} />
            <span className="flex-1 truncate text-ink-2">{p.label}</span><span className="tnum">{fmtPct(p.share)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function CivLink({ id }: { id: number }) {
  const c = useStore(client.store, (s) => s.civs[id]);
  if (!c) return null;
  return (
    <button className="inline-flex items-center gap-1.5 hover:underline min-w-0" onClick={() => { client.store.set({ selectedCiv: id }); if (c.alive) client.focusProvince(c.capital); }}>
      <Flag flag={c.flag} size={16} /><span className="truncate">{c.name}</span>
    </button>
  );
}

function WeaponsSection({ civ, detail }: { civ: Summary; detail: CivDetail | null }) {
  const view = useStore(client.store, (s) => s.view);
  if (!civ.alive || !view) return null;
  const knows = civ.techs[TECH_INDEX.nukes] === 1;
  const treaties = view.treaties.filter((t) => t.end === null && t.members.includes(civ.id));
  const artefact = view.artefacts.find((a) => a.holder === civ.id);
  const alien = TECHS.filter((t, i) => t.alien && civ.techs[i]);
  const hit = view.strikes.filter((x) => x.kind === 'nuclear' && view.owner[x.province] === civ.id).reduce((a, x) => a + x.warheads, 0);
  if (!knows && civ.warheads < 1 && !treaties.length && !artefact && !alien.length && !hit) return null;
  return (
    <Section title="Weapons & the unknown">
      {(knows || civ.warheads >= 1) && <Row label="Nuclear warheads" value={civ.warheads >= 1 ? fmtInt(civ.warheads) : 'None'} hint="Built towards a target set by threats, regime and economy; capped by treaties" />}
      {civ.nuclearSince !== null && <Row label="Nuclear power since" value={fmtYear(civ.nuclearSince)} />}
      {civ.fx.reach > 0 && <Row label="Delivery" value={civ.fx.reach >= 2 ? 'Global (missiles)' : 'Regional (aircraft)'} />}
      {civ.fx.interception > 0 && <Row label="Missile shield" value={`intercepts ~${fmtPct(civ.fx.interception)}`} />}
      {hit > 0 && <Row label={<span className="text-danger">Struck by</span>} value={`${fmtInt(hit)} warheads (last 20 years)`} />}
      {treaties.map((t) => <Row key={t.id} label="Treaty" value={<span className="text-right">{t.name}{t.kind === 'limitation' ? ` (cap ${t.cap})` : ''}</span>} />)}
      {artefact && <Row label="Holds" value={<span className="text-right">{artefact.name}</span>} hint="An alien artefact: it lets this state study alien technology" />}
      {alien.length > 0 && <Row label="Alien technology" value={<span className="text-right">{alien.map((t) => t.name).join(', ')}</span>} />}
      {detail && civ.warheads >= 1 && detail.series.warheads?.some((x) => x > 0) && <>
        <div className="label mt-3 mb-1">Arsenal</div>
        <LineChart series={[{ name: 'Warheads', x: detail.series.year, y: detail.series.warheads, color: civ.color }]} format={fmtBig} yMin={0} />
      </>}
    </Section>
  );
}

function RelationsSection({ civ, detail }: { civ: Summary; detail: CivDetail | null }) {
  const wars = useStore(client.store, (s) => s.wars);
  const civs = useStore(client.store, (s) => s.civs);
  const trade = useStore(client.store, (s) => s.tradeLinks);
  const mine = wars.filter((w) => w.attackers.includes(civ.id) || w.defenders.includes(civ.id));
  const active = mine.filter((w) => w.end === null);
  const past = mine.filter((w) => w.end !== null).slice(-6).reverse();
  const vassals = civs.filter((c) => c.alive && c.overlord === civ.id);
  const partners = trade.filter((t) => t.a === civ.id || t.b === civ.id).map((t) => ({ id: t.a === civ.id ? t.b : t.a, v: t.volume, sea: t.sea })).sort((x, y) => y.v - x.v);
  const rels = (detail?.relations ?? []).slice().sort((a, b) => b.rel.opinion - a.rel.opinion);
  const allies = rels.filter((r) => r.rel.alliance);
  const year = useStore(client.store, (s) => s.year);
  if (!civ.alive) return null;
  return (
    <Section title="Foreign relations">
      {civ.overlord >= 0 && <Row label="Vassal of" value={<CivLink id={civ.overlord} />} />}
      {vassals.length > 0 && <Row label="Vassals" value={<span className="flex flex-col items-end gap-0.5">{vassals.map((v) => <CivLink key={v.id} id={v.id} />)}</span>} />}
      <Row label="Allies" value={allies.length ? <span className="flex flex-col items-end gap-0.5">{allies.map((r) => <CivLink key={r.other} id={r.other} />)}</span> : 'None'} />
      {civ.crisis > 0.01 && <Row label={<span className="text-danger">Economic crisis</span>} value={`−${Math.round(civ.crisis * 100)}% output`} hint="Output lost to an economic crisis; it fades by a fifth each year" />}
      <Row label="Trade" value={`${fmtMoney(civ.tradeVolume)} / yr`} hint="Total value of trade with all partners; raises productivity" />
      {civ.colonies > 0 && <Row label="Colonial regions" value={civ.colonies} />}
      {active.length > 0 && <div className="label mt-3 mb-1">At war</div>}
      {active.map((w) => {
        const att = w.attackers.includes(civ.id);
        const enemy = att ? w.defenders[0] : w.attackers[0];
        return (
          <div key={w.id} className="py-1">
            <div className="text-[12px] font-semibold">{w.name}</div>
            <div className="flex items-center gap-2 text-[11.5px] mt-0.5">
              <span className="text-ink-3">vs</span><CivLink id={enemy} />
              <WarScore score={att ? w.score : -w.score} />
              <span className="tnum text-ink-3">{w.battles} battle{w.battles === 1 ? "" : "s"}</span>
            </div>
            <div className="text-[10.5px] text-ink-3">Since {fmtYear(w.start)} · about {fmtBig(w.casualties)} dead</div>
          </div>
        );
      })}
      {partners.length > 0 && <>
        <div className="label mt-3 mb-1">Trade partners</div>
        {partners.map((p) => <Row key={p.id} label={<CivLink id={p.id} />} value={`${fmtMoney(p.v)}${p.sea ? ' · sea' : ''}`} />)}
      </>}
      {rels.length > 0 && <>
        <div className="label mt-3 mb-1">Opinion of neighbours</div>
        {rels.slice(0, 10).map((r) => (
          <div key={r.other} className="flex items-center gap-2 py-0.5 text-[12px]">
            <span className="flex-1 min-w-0"><CivLink id={r.other} /></span>
            {r.rel.truceUntil > year && <span className="text-[10.5px] text-ink-3">truce</span>}
            <OpinionBar v={r.rel.opinion} />
          </div>
        ))}
      </>}
      {past.length > 0 && <>
        <div className="label mt-3 mb-1">Past wars</div>
        {past.map((w) => (
          <div key={w.id} className="py-0.5 text-[11.5px]">
            <span className="font-semibold">{w.name}</span> <span className="text-ink-3">({fmtYear(w.start)}–{fmtYear(w.end!)})</span>
            <div className="text-ink-3 text-[11px] leading-snug">{w.outcome}</div>
          </div>
        ))}
      </>}
    </Section>
  );
}

/** Opinion from −1 (hostile) to +1 (friendly), drawn from a centre line. */
function OpinionBar({ v }: { v: number }) {
  const w = Math.min(1, Math.abs(v)) * 50;
  return (
    <span className="relative w-[90px] h-2 rounded-full bg-panel-2 shrink-0" title={`Opinion ${v >= 0 ? '+' : ''}${Math.round(v * 100)}`}>
      <span className="absolute top-0 bottom-0 w-px left-1/2 bg-[var(--c-ink-3)]" />
      <span className="absolute top-0 bottom-0 rounded-full" style={{ left: v >= 0 ? '50%' : `${50 - w}%`, width: `${w}%`, background: v >= 0 ? 'var(--c-good)' : 'var(--c-danger)' }} />
    </span>
  );
}

function EconomySection({ civ, detail }: { civ: Summary; detail: CivDetail | null }) {
  return (
    <Section title="Economy">
      <Row label="GDP" value={fmtMoney(civ.gdp)} />
      <Row label="Growth" value={`${civ.gdpGrowth >= 0 ? '+' : ''}${(civ.gdpGrowth * 100).toFixed(1)}% / yr`} />
      <Row label="Workers in farming" value={fmtPct(civ.agShare)} />
      {civ.era >= 6 && <Row label="Unemployment" value={fmtPct(civ.unemployment, 1)} />}
      <Row label="State revenue" value={fmtMoney(civ.revenue) + ' / yr'} hint="Taxes actually collected after collection losses" />
      <Row label="Treasury" value={fmtMoney(civ.treasury)} />
      <Row label="Living standards" value={fmtPct(civ.livingStd)} hint="Index of consumption per head, food security and health" />
      <Row label="Inequality" value={civ.inequality.toFixed(2)} hint="Gini-like index, 0 = equal" />
      <div className="label mt-3 mb-1.5">Output by sector</div>
      <ShareBar parts={SECTORS.map((n, i) => ({ label: n, value: civ.sectors[i] ?? 0 }))} />
      {detail && detail.series.gdp.length > 1 && <>
        <div className="label mt-3 mb-1">GDP</div>
        <LineChart series={[{ name: 'GDP', x: detail.series.year, y: detail.series.gdp, color: civ.color }]} format={(v) => fmtMoney(v)} yMin={0} />
      </>}
    </Section>
  );
}

function PoliticsSection({ civ, detail }: { civ: Summary; detail: CivDetail | null }) {
  const religions = useStore(client.store, (s) => s.religions);
  const year = useStore(client.store, (s) => s.year);
  const sp = civ.policy.spend;
  return (
    <Section title="Politics & society">
      <Row label="Government" value={GOVS[civ.government].label} />
      <Row label="In power since" value={`${fmtYear(civ.govSince)} (${fmtInt(year - civ.govSince)} yrs)`} />
      <Row label="Stability" value={fmtPct(civ.stability)} hint="Below about 20% revolutions and coups become likely" />
      <Row label="Public satisfaction" value={fmtPct(civ.satisfaction)} />
      <Row label="Legitimacy" value={fmtPct(civ.legitimacy)} />
      <Row label="State religion" value={civ.religion >= 0 ? religions[civ.religion]?.name ?? '—' : 'Folk traditions'} />
      <Row label="Minorities" value={fmtPct(civ.diversity)} hint="Share of people not of the ruling culture" />
      <Row label="Schooling" value={`${civ.education.toFixed(1)} yrs`} />
      <Row label="Life expectancy" value={`${Math.round(lifeExpectancy(civ.fx.health))} yrs`} />
      <Row label="Tax rate" value={fmtPct(civ.policy.tax, 1)} />
      <div className="label mt-3 mb-1.5">State budget</div>
      <ShareBar parts={[
        { label: 'Military', value: sp.military }, { label: 'Education', value: sp.education }, { label: 'Health', value: sp.health },
        { label: 'Infrastructure', value: sp.infrastructure }, { label: 'Administration', value: sp.administration }, { label: 'Welfare', value: sp.welfare },
      ]} />
      {detail && detail.series.stability.length > 1 && <>
        <div className="label mt-3 mb-1">Stability</div>
        <LineChart series={[{ name: 'Stability', x: detail.series.year, y: detail.series.stability.map((v) => v * 100), color: civ.color }]} format={(v) => `${Math.round(v)}%`} yMin={0} />
      </>}
      {detail && detail.govHistory.length > 1 && <>
        <div className="label mt-3 mb-1">Governments</div>
        {detail.govHistory.slice().reverse().map((g) => <Row key={g.year + g.gov} label={fmtYear(g.year)} value={GOVS[g.gov].label} />)}
      </>}
    </Section>
  );
}

function TechnologySection({ civ, detail }: { civ: Summary; detail: CivDetail | null }) {
  const known = TECHS.reduce((a, t, i) => a + (t.alien ? 0 : civ.techs[i]), 0);
  const level = techLevel(civ.techs, civ.era);
  return (
    <Section title="Technology">
      <Row label="Era" value={ERAS[civ.era]} />
      <Row label="Progress to next era" value={civ.era >= 11 ? '—' : fmtPct(level - civ.era)} hint="An era is reached when 40% of its technologies are known" />
      <Row label="Technologies known" value={`${known} / ${TECH_COUNT - TECHS.filter((t) => t.alien).length}${TECHS.some((t, i) => t.alien && civ.techs[i]) ? ' (+ alien)' : ''}`} />
      <Row label="Researching" value={civ.focus || '—'} />
      <Row label="Research output" value={`${civ.researchRate.toFixed(1)} / yr`} />
      <div className="label mt-3 mb-1.5">Tree by era</div>
      <div className="space-y-1">
        {ERAS.map((era, e) => {
          const ts = TECHS.map((t, i) => ({ t, i })).filter(({ t }) => t.era === e && !t.alien);
          if (!ts.length) return null;
          return (
            <div key={era} className="flex items-center gap-2">
              <span className="w-[86px] shrink-0 text-[11px] text-ink-3 truncate">{era}</span>
              <div className="flex flex-wrap gap-[3px]">
                {ts.map(({ t, i }) => {
                  const k = civ.techs[i] === 1, prog = !k && civ.research[i] > 0;
                  return <span key={t.id} title={`${t.name} (${t.cat})${k ? ' · known' : prog ? ' · in progress' : ''}${civ.banned[i] ? ' · suppressed' : ''}\n${t.desc}`}
                    className="w-[11px] h-[11px] rounded-[3px] border"
                    style={{ background: k ? civ.color : 'transparent', borderColor: k ? civ.color : prog ? 'var(--c-ink-2)' : 'var(--c-line)' }} />;
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div className="text-[11px] text-ink-3 mt-1.5">Filled = known, outlined = in progress. Hover a square for details.</div>
      {detail && detail.series.tech.length > 1 && <>
        <div className="label mt-3 mb-1">Technology level (era)</div>
        <LineChart series={[{ name: 'Tech', x: detail.series.year, y: detail.series.tech, color: civ.color }]} format={(v) => v.toFixed(1)} yMin={0} />
      </>}
    </Section>
  );
}

function RegionPanel({ p, compact }: { p: number; compact: boolean }) {
  const world = useStore(client.store, (s) => s.world)!;
  const view = useStore(client.store, (s) => s.view);
  const cityNames = useStore(client.store, (s) => s.cityNames);
  const cultures = useStore(client.store, (s) => s.cultures);
  const civs = useStore(client.store, (s) => s.civs);
  const religions = useStore(client.store, (s) => s.religions);
  const g = world.provinces[p];
  if (!g) return null;
  const biomes = new Map<number, number>();
  for (let k = 0; k < g.tileCount; k++) { const b = world.biome[world.provinceTiles[g.tileStart + k]]; biomes.set(b, (biomes.get(b) ?? 0) + 1); }
  const top = [...biomes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const deposits = g.deposits.map((v, k) => [k, v] as const).filter(([, v]) => v > 0);
  const pop = view ? view.pop[p] : 0;
  const owner = view ? view.owner[p] : -1;
  const farming = view ? view.farming[p] : 0;
  const settlement = pop <= 0 ? 'Uninhabited' : farming < 0.3 ? 'Forager bands' : pop * Math.max(0.01, view!.urban[p]) > 20000 ? 'City' : pop > 3000 && farming > 0.5 ? 'Villages & towns' : 'Farming hamlets';
  return (
    <div className={compact ? 'border-t-4 border-line' : ''}>
      <div className="flex items-center justify-between px-4 py-3 border-b border-line">
        <div className="min-w-0">
          <div className="label">Region</div>
          <div className="font-display text-[19px] font-semibold truncate">{cityNames[p] || BIOME_NAMES[top[0][0]]}</div>
          <div className="text-[12px] text-ink-2">{settlement}{owner >= 0 && civs[owner] ? ` · ${civs[owner].name}` : pop > 0 ? ' · stateless' : ''}</div>
          {view && view.controller[p] >= 0 && civs[view.controller[p]] && <div className="text-[12px] text-danger font-semibold">Occupied by {civs[view.controller[p]].name}</div>}
        </div>
        {!compact && <button className="btn btn-ghost" onClick={() => client.store.set({ selectedProvince: -1 })}>✕</button>}
      </div>
      {view && pop > 0 && (
        <Section title="People">
          <Row label="Population" value={fmtInt(pop)} />
          <Row label="Density" value={`${(pop / (g.tileCount * TILE_KM2)).toFixed(2)} / km²`} />
          <Row label="Culture" value={view.culture[p] >= 0 ? cultures[view.culture[p]]?.name : '—'} />
          <Row label="Religion" value={view.religion[p] >= 0 ? religions[view.religion[p]]?.name : 'Folk traditions'} />
          <Row label="Output per person" value={'$' + fmtBig(view.gdp[p] / pop)} />
          <Row label="Way of life" value={`${fmtPct(farming)} farming`} />
          <Row label="Urban" value={fmtPct(view.urban[p], 1)} />
          <Row label="Food supply" value={fmtPct(view.foodPC[p])} hint="Food produced or received per person relative to need" />
          <Row label="Life expectancy" value={`${Math.round(lifeExpectancy(owner >= 0 && civs[owner] ? civs[owner].fx.health : BASE_FX.health))} yrs`} />
        </Section>
      )}
      <Section title="Geography" defaultOpen={!compact}>
        <Row label="Area" value={`${fmtInt(g.tileCount * TILE_KM2)} km²`} />
        <Row label="Terrain" value={top.map(([b]) => BIOME_NAMES[b]).join(', ')} />
        <Row label="Mean elevation" value={`${fmtInt(g.elev * 5000)} m`} />
        <Row label="Climate" value={`${g.temp.toFixed(1)} °C · ${fmtInt(g.rain)} mm`} />
        <Row label="Coastal" value={g.coastal ? 'Yes' : 'No'} />
        <Row label="Fresh water" value={g.freshWater >= 1 ? 'River or lake' : g.freshWater > 0 ? 'Limited' : 'Scarce'} />
      </Section>
      <Section title="Resources" defaultOpen={!compact}>
        <Row label="Arable potential" value={g.arable.toFixed(1)} hint="Sum of tile fertility" />
        <Row label="Timber · Pasture · Fish" value={`${g.timber.toFixed(0)} · ${g.livestock.toFixed(0)} · ${g.fish.toFixed(0)}`} />
        {deposits.length === 0 && <div className="text-ink-3 text-[12px] pt-1">No mineral deposits.</div>}
        {deposits.map(([k, v]) => <Row key={k} label={RES_INFO[k].name} value={fmtInt(v)} />)}
      </Section>
      {view && (
        <Section title="Environment" defaultOpen={!compact}>
          <Row label="Soil degradation" value={fmtPct(view.degradation[p])} hint="Lost fertility from overuse; recovers when pressure eases" />
          <Row label="Pollution" value={fmtPct(view.pollution[p])} />
          <Row label="Local warming" value={`${(view.climate.anomaly * (0.7 + 1.6 * Math.abs(g.cy / world.H * 2 - 1))).toFixed(1)} °C`} />
          {view.infected[p] >= 0 && <Row label="Epidemic" value={<span className="text-danger font-semibold">Infected</span>} />}
          {view.fallout[p] > 0.01 && <Row label={<span className="text-danger">Radioactive fallout</span>} value={fmtPct(view.fallout[p])} hint="Raises mortality and cuts food output; decays over decades" />}
          {view.strikes.some((x) => x.province === p && x.kind === 'impact') && <Row label="Meteorite crater" value={fmtYear(view.strikes.find((x) => x.province === p && x.kind === 'impact')!.year)} />}
          {view.artefacts.some((a) => a.province === p) && <Row label="Alien artefact" value={view.artefacts.find((a) => a.province === p)!.name} />}
        </Section>
      )}
      <Section title="Natural hazards" defaultOpen={false}>
        <Row label="Drought" value={`${Math.round(g.droughtRisk * 100)}%`} />
        <Row label="Flood" value={`${Math.round(g.floodRisk * 100)}%`} />
        <Row label="Earthquake" value={`${Math.round(g.quakeRisk * 100)}%`} />
        <Row label="Volcanic" value={`${Math.round(g.volcanoRisk * 100)}%`} />
      </Section>
    </div>
  );
}
