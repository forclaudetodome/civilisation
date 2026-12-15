import { useEffect, useMemo, useState } from 'react';
import { client } from './client';
import { useStore } from './store';
import { LineChart, seriesColor, type Series } from './Chart';
import { Segmented, fmtBig, fmtPct, fmtYear } from './components';
import { Flag } from './Flag';
import { GOVS } from '../sim/government';
import { techLevel } from '../sim/techs';
import type { CivSeriesResult, CivSummary } from '../sim/protocol';
import type { WorldSeries } from '../sim/state';

const MAX_COMPARE = 8;
const money = (n: number) => '$' + fmtBig(n);

/** Fetch something from the worker now and again every 2 s while the year changes. */
function usePolled<T>(fetcher: () => Promise<T>, deps: unknown[]): T | null {
  const [data, setData] = useState<T | null>(null);
  useEffect(() => {
    let last = NaN, alive = true;
    const tick = async () => {
      const y = client.store.get().year;
      if (y === last) return;
      last = y;
      const d = await fetcher();
      if (alive) setData(d);
    };
    void tick();
    const t = setInterval(tick, 2000);
    return () => { alive = false; clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return data;
}

/** World statistics and comparison of civilisations, as a full-screen page over the map. */
export function Statistics() {
  const [tab, setTab] = useState<'world' | 'compare'>('world');
  const year = useStore(client.store, (s) => s.year);
  const close = () => client.store.set({ statsOpen: false });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="absolute inset-0 z-40 bg-bg/95 backdrop-blur-[2px] flex flex-col fade-in">
      <div className="flex items-center gap-4 px-6 py-3 border-b border-line">
        <h2 className="font-display text-[26px] font-semibold">World statistics</h2>
        <span className="text-ink-3 tnum">{fmtYear(year)}</span>
        <Segmented value={tab} onChange={setTab} options={[{ id: 'world', label: 'World' }, { id: 'compare', label: 'Compare civilisations' }]} />
        <span className="flex-1" />
        <button className="btn" onClick={close}>Back to the map</button>
      </div>
      <div className="flex-1 overflow-y-auto px-6 py-4">
        {tab === 'world' ? <WorldStats /> : <Compare />}
      </div>
    </div>
  );
}

function Card({ title, value, children }: { title: string; value?: string; children: React.ReactNode }) {
  return (
    <div className="panel rounded-xl px-4 py-3">
      <div className="flex items-baseline justify-between mb-1">
        <span className="label">{title}</span>
        {value && <span className="tnum font-semibold text-[15px]">{value}</span>}
      </div>
      {children}
    </div>
  );
}

function WorldStats() {
  const worldId = useStore(client.store, (s) => s.worldId);
  const S = usePolled(() => client.query<WorldSeries>({ kind: 'series' }), [worldId]);
  if (!S) return <div className="text-ink-3">Loading…</div>;
  if (S.year.length < 2) return <div className="text-ink-3">Statistics are recorded every five years. Let some time pass first.</div>;
  const last = (a: number[]) => a[a.length - 1] ?? 0;
  const one = (name: string, y: number[], i: number): Series[] => [{ name, x: S.year, y, color: seriesColor(i) }];
  const gdpPC = S.gdp.map((g, i) => (S.pop[i] > 0 ? g / S.pop[i] : 0));
  const charts: { title: string; value: string; series: Series[]; format: (v: number) => string; yMin?: number; log?: boolean }[] = [
    { title: 'Population', value: fmtBig(last(S.pop)), series: one('Population', S.pop, 0), format: fmtBig, yMin: 0 },
    { title: 'World output (GDP)', value: money(last(S.gdp)), series: one('GDP', S.gdp, 0), format: money, yMin: 0 },
    { title: 'Output per person', value: money(last(gdpPC)), series: one('Per person', gdpPC, 0), format: money, yMin: 0 },
    { title: 'Civilisations', value: String(last(S.civs)), series: one('States', S.civs, 0), format: (v) => String(Math.round(v)), yMin: 0 },
    { title: 'Average technology level (era)', value: last(S.tech).toFixed(1), series: one('Technology', S.tech, 0), format: (v) => v.toFixed(1), yMin: 0 },
    { title: 'Living in towns and cities', value: fmtPct(last(S.urban)), series: one('Urban', S.urban, 0), format: (v) => fmtPct(v), yMin: 0 },
    { title: 'Farming (vs foraging)', value: fmtPct(last(S.farming)), series: one('Farming', S.farming, 0), format: (v) => fmtPct(v), yMin: 0 },
    { title: 'Wars under way', value: String(last(S.wars)), series: one('Wars', S.wars, 0), format: (v) => String(Math.round(v)), yMin: 0 },
    { title: 'Trade links', value: String(last(S.tradeLinks)), series: one('Trade links', S.tradeLinks, 0), format: (v) => String(Math.round(v)), yMin: 0 },
    { title: 'Organised religions', value: String(last(S.religions)), series: one('Religions', S.religions, 0), format: (v) => String(Math.round(v)), yMin: 0 },
    { title: 'Global temperature change', value: `${last(S.temp) >= 0 ? '+' : '−'}${Math.abs(last(S.temp)).toFixed(2)} °C`, series: one('Temperature', S.temp, 0), format: (v) => `${v.toFixed(1)} °C` },
    { title: 'Atmospheric CO₂', value: `${Math.round(last(S.co2))} ppm`, series: one('CO₂', S.co2, 0), format: (v) => `${Math.round(v)}` },
  ];
  if (S.warheads?.some((v) => v > 0)) charts.push({ title: 'Nuclear warheads in the world', value: fmtBig(last(S.warheads)), series: one('Warheads', S.warheads, 0), format: fmtBig, yMin: 0 });
  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(360px,1fr))] gap-3">
      {charts.map((c) => (
        <Card key={c.title} title={c.title} value={c.value}>
          <LineChart series={c.series} responsive height={170} format={c.format} yMin={c.yMin} />
        </Card>
      ))}
    </div>
  );
}

type SortKey = 'name' | 'pop' | 'provinces' | 'gdp' | 'gdpPC' | 'tech' | 'stability' | 'military' | 'founded';
const COLS: { key: SortKey; label: string; num: boolean }[] = [
  { key: 'name', label: 'Civilisation', num: false },
  { key: 'pop', label: 'Population', num: true },
  { key: 'provinces', label: 'Regions', num: true },
  { key: 'gdp', label: 'GDP', num: true },
  { key: 'gdpPC', label: 'Per person', num: true },
  { key: 'tech', label: 'Technology', num: true },
  { key: 'stability', label: 'Stability', num: true },
  { key: 'military', label: 'Military', num: true },
  { key: 'founded', label: 'Founded', num: true },
];

function Compare() {
  const civs = useStore(client.store, (s) => s.civs);
  const religions = useStore(client.store, (s) => s.religions);
  const worldId = useStore(client.store, (s) => s.worldId);
  // selection slots keep their colour when other civilisations are removed (colour follows the entity)
  const [slots, setSlots] = useState<(number | null)[]>(() => {
    const top = civs.filter((c) => c.alive).sort((a, b) => b.pop - a.pop).slice(0, 4).map((c) => c.id);
    return Array.from({ length: MAX_COMPARE }, (_, i) => top[i] ?? null);
  });
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: 'pop', dir: -1 });
  const [showDead, setShowDead] = useState(false);
  const chosen = slots.map((id, slot) => ({ id, slot })).filter((x): x is { id: number; slot: number } => x.id !== null && !!civs[x.id]);
  const ids = chosen.map((c) => c.id);
  const data = usePolled(() => client.query<CivSeriesResult>({ kind: 'civSeries', ids }), [worldId, ids.join(',')]);

  const val = (c: CivSummary, k: SortKey): number | string => k === 'name' ? c.name : k === 'tech' ? techLevel(c.techs, c.era) : k === 'founded' ? c.founded : (c[k] as number);
  const rows = useMemo(() => {
    const list = civs.filter((c) => c.alive || (showDead && c.peakPop > 0));
    return list.sort((a, b) => {
      const x = val(a, sort.key), y = val(b, sort.key);
      return (typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number)) * sort.dir;
    });
  }, [civs, sort, showDead]);

  const toggle = (id: number) => {
    const at = slots.indexOf(id);
    const n = slots.slice();
    if (at >= 0) n[at] = null;
    else { const free = n.indexOf(null); if (free < 0) return; n[free] = id; }
    setSlots(n);
  };
  const full = !slots.includes(null);

  const metric = (pick: (s: CivSeriesResult[number]['series'], i: number) => number): Series[] =>
    (data ?? []).filter((d) => ids.includes(d.id)).map((d) => {
      const slot = chosen.find((c) => c.id === d.id)!.slot;
      return { name: civs[d.id].name, x: d.series.year, y: d.series.year.map((_, i) => pick(d.series, i)), color: seriesColor(slot) };
    });
  const charts: { title: string; series: Series[]; format: (v: number) => string; yMin?: number }[] = [
    { title: 'Population', series: metric((s, i) => s.pop[i]), format: fmtBig, yMin: 0 },
    { title: 'GDP', series: metric((s, i) => s.gdp[i]), format: money, yMin: 0 },
    { title: 'GDP per person', series: metric((s, i) => (s.pop[i] > 0 ? s.gdp[i] / s.pop[i] : 0)), format: money, yMin: 0 },
    { title: 'Technology level (era)', series: metric((s, i) => s.tech[i]), format: (v) => v.toFixed(1), yMin: 0 },
    { title: 'Stability', series: metric((s, i) => s.stability[i] * 100), format: (v) => `${Math.round(v)}%`, yMin: 0 },
    { title: 'Military strength', series: metric((s, i) => s.military[i]), format: fmtBig, yMin: 0 },
    { title: 'Nuclear warheads', series: metric((s, i) => s.warheads?.[i] ?? 0), format: fmtBig, yMin: 0 },
    { title: 'Regions held', series: metric((s, i) => s.territory[i]), format: (v) => String(Math.round(v)), yMin: 0 },
  ];

  return (
    <div className="flex gap-4 items-start">
      <div className="panel rounded-xl overflow-hidden w-[min(760px,52%)] shrink-0">
        <div className="flex items-center gap-3 px-3 py-2 border-b border-line">
          <span className="label">All civilisations · {rows.length}</span>
          <span className="flex-1" />
          <label className="flex items-center gap-1.5 text-[11.5px] text-ink-2 cursor-pointer">
            <input type="checkbox" checked={showDead} onChange={(e) => setShowDead(e.target.checked)} className="accent-[var(--c-accent)]" />Include fallen states
          </label>
        </div>
        <div className="max-h-[calc(100vh-190px)] overflow-y-auto">
          <table className="w-full text-[12px]">
            <thead className="sticky top-0 bg-panel z-10">
              <tr className="text-ink-3 text-[11px]">
                <th className="w-8" />
                {COLS.map((c) => (
                  <th key={c.key} className={`px-2 py-1.5 font-medium cursor-pointer select-none hover:text-ink ${c.num ? 'text-right' : 'text-left'}`}
                    onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? (s.dir === 1 ? -1 : 1) : c.num ? -1 : 1 }))}
                    aria-sort={sort.key === c.key ? (sort.dir === 1 ? 'ascending' : 'descending') : undefined}>
                    {c.label}{sort.key === c.key ? (sort.dir === 1 ? ' ▲' : ' ▼') : ''}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => {
                const slot = slots.indexOf(c.id);
                return (
                  <tr key={c.id} className={`border-t border-line/60 hover:bg-panel-2/60 ${c.alive ? '' : 'text-ink-3'}`}>
                    <td className="pl-3">
                      <input type="checkbox" checked={slot >= 0} disabled={slot < 0 && full} onChange={() => toggle(c.id)}
                        title={slot < 0 && full ? `Up to ${MAX_COMPARE} civilisations can be compared` : 'Compare'} className="accent-[var(--c-accent)]" />
                    </td>
                    <td className="px-2 py-1">
                      <button className="flex items-center gap-2 text-left hover:underline" onClick={() => { client.store.set({ statsOpen: false, selectedCiv: c.id, rightOpen: true, overseerOpen: false }); client.focusProvince(c.capital); }}>
                        <Flag flag={c.flag} size={20} />
                        <span className="truncate max-w-[150px]">{c.name}</span>
                      </button>
                      <div className="text-[10.5px] text-ink-3 pl-7">{GOVS[c.government].label}{c.religion >= 0 && religions[c.religion] ? ` · ${religions[c.religion].name}` : ''}{c.alive ? '' : ` · fell ${fmtYear(c.died ?? 0)}`}</div>
                    </td>
                    <td className="px-2 text-right tnum">{fmtBig(c.alive ? c.pop : c.peakPop)}</td>
                    <td className="px-2 text-right tnum">{c.alive ? c.provinces : c.peakProvinces}</td>
                    <td className="px-2 text-right tnum">{c.alive ? money(c.gdp) : '–'}</td>
                    <td className="px-2 text-right tnum">{c.alive ? money(c.gdpPC) : '–'}</td>
                    <td className="px-2 text-right tnum">{techLevel(c.techs, c.era).toFixed(1)}</td>
                    <td className="px-2 text-right tnum">{c.alive ? fmtPct(c.stability) : '–'}</td>
                    <td className="px-2 text-right tnum">{c.alive ? fmtBig(c.military) : '–'}</td>
                    <td className="px-2 pr-3 text-right tnum whitespace-nowrap">{fmtYear(c.founded)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
      <div className="flex-1 min-w-0">
        {chosen.length === 0 ? (
          <div className="panel rounded-xl p-6 text-ink-3">Tick up to {MAX_COMPARE} civilisations in the table to compare their histories.</div>
        ) : (
          <>
            <div className="flex flex-wrap gap-x-4 gap-y-1 mb-3" aria-label="Legend">
              {chosen.map(({ id, slot }) => (
                <button key={id} className="flex items-center gap-1.5 text-[12px] hover:line-through" title="Remove from comparison" onClick={() => toggle(id)}>
                  <span className="w-2.5 h-2.5 rounded-sm" style={{ background: seriesColor(slot) }} />
                  <span>{civs[id].name}</span>
                </button>
              ))}
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(340px,1fr))] gap-3">
              {charts.map((c) => (
                <Card key={c.title} title={c.title}>
                  <LineChart series={c.series} responsive height={170} format={c.format} yMin={c.yMin} />
                </Card>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
