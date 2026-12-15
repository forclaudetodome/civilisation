import { useEffect, useState } from 'react';
import { client } from './client';
import { useStore } from './store';
import { Section, Row, Stat, fmtBig, fmtInt, fmtPct, fmtYear } from './components';
import { Flag } from './Flag';
import { LineChart } from './Chart';
import { BIOME_NAMES, RES_INFO } from '../render/palette';
import { govLabel } from '../sim/systems/polity';
import type { Civ, SimEvent } from '../sim/state';
import { EventLine, selectEvent } from './EventsBar';
import { TILE_KM2 } from './scene';
import { lifeExpectancy } from '../sim/systems/demography';
import { BASE_FX } from '../sim/fx';

type CivDetail = Civ & { eventList: SimEvent[] };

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
      </div>
      <Section title="Population history">
        {detail && <LineChart series={[{ name: 'Population', x: detail.series.year, y: detail.series.pop, color: civ.color }]} format={fmtBig} yMin={0} />}
      </Section>
      <Section title="Territory history" defaultOpen={false}>
        {detail && <LineChart series={[{ name: 'Regions', x: detail.series.year, y: detail.series.territory, color: civ.color }]} yMin={0} />}
      </Section>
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

function RegionPanel({ p, compact }: { p: number; compact: boolean }) {
  const world = useStore(client.store, (s) => s.world)!;
  const view = useStore(client.store, (s) => s.view);
  const cityNames = useStore(client.store, (s) => s.cityNames);
  const cultures = useStore(client.store, (s) => s.cultures);
  const civs = useStore(client.store, (s) => s.civs);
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
        </div>
        {!compact && <button className="btn btn-ghost" onClick={() => client.store.set({ selectedProvince: -1 })}>✕</button>}
      </div>
      {view && pop > 0 && (
        <Section title="People">
          <Row label="Population" value={fmtInt(pop)} />
          <Row label="Density" value={`${(pop / (g.tileCount * TILE_KM2)).toFixed(2)} / km²`} />
          <Row label="Culture" value={view.culture[p] >= 0 ? cultures[view.culture[p]]?.name : '—'} />
          <Row label="Way of life" value={`${fmtPct(farming)} farming`} />
          <Row label="Urban" value={fmtPct(view.urban[p], 1)} />
          <Row label="Food supply" value={fmtPct(view.foodPC[p])} hint="Food produced or received per person relative to need" />
          <Row label="Life expectancy" value={`${Math.round(lifeExpectancy(BASE_FX.health))} yrs`} />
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
      <Section title="Natural hazards" defaultOpen={false}>
        <Row label="Drought" value={`${Math.round(g.droughtRisk * 100)}%`} />
        <Row label="Flood" value={`${Math.round(g.floodRisk * 100)}%`} />
        <Row label="Earthquake" value={`${Math.round(g.quakeRisk * 100)}%`} />
        <Row label="Volcanic" value={`${Math.round(g.volcanoRisk * 100)}%`} />
      </Section>
    </div>
  );
}
