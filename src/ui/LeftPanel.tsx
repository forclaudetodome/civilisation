import { useMemo, useState } from 'react';
import { client, type LayerId } from './client';
import { useStore } from './store';
import { Section, Row, Segmented, fmtBig, fmtPct, fmtYear } from './components';
import { Flag } from './Flag';
import { RES_INFO } from '../render/palette';
import { lerpRGB, rgbStr, SCALE_NUKE, SCALE_FALLOUT, SCALE_SEQ, SCALE_TEMP, SCALE_RAIN, SCALE_ECON, SCALE_TECH, SCALE_ANOM, SCALE_ENV } from '../render/colors';
import { ERAS } from '../sim/types';
import { econRange } from './scene';

export const LAYERS: { id: LayerId; label: string; needsSim: boolean }[] = [
  { id: 'political', label: 'Political', needsSim: true },
  { id: 'physical', label: 'Physical', needsSim: false },
  { id: 'population', label: 'Population density', needsSim: true },
  { id: 'resources', label: 'Resources', needsSim: false },
  { id: 'economy', label: 'Economy', needsSim: true },
  { id: 'technology', label: 'Technology', needsSim: true },
  { id: 'religion', label: 'Religion & culture', needsSim: true },
  { id: 'trade', label: 'Trade', needsSim: true },
  { id: 'military', label: 'Military & wars', needsSim: true },
  { id: 'nuclear', label: 'Nuclear & shocks', needsSim: true },
  { id: 'climate', label: 'Climate', needsSim: false },
];

function Legend({ stops, left, right }: { stops: [number, number, number][]; left: string; right: string }) {
  const grad = Array.from({ length: 8 }, (_, i) => rgbStr(lerpRGB(stops, i / 7))).join(',');
  return (
    <div className="mt-2">
      <div className="h-2 rounded" style={{ background: `linear-gradient(90deg, ${grad})` }} />
      <div className="flex justify-between text-[10.5px] text-ink-3 mt-0.5"><span>{left}</span><span>{right}</span></div>
    </div>
  );
}

/** War score bar: the left (attackers) side grows as the score favours them. */
export function WarScore({ score }: { score: number }) {
  const f = Math.max(0, Math.min(1, (score + 1) / 2));
  return (
    <span className="flex-1 h-1.5 rounded-full overflow-hidden flex bg-panel-2" title={`War score ${score >= 0 ? '+' : ''}${Math.round(score * 100)}`}>
      <span style={{ width: `${f * 100}%`, background: 'var(--c-accent)' }} />
      <span className="w-[2px] bg-[var(--c-panel)]" />
      <span className="flex-1" style={{ background: 'var(--c-ink-3)' }} />
    </span>
  );
}

export function LeftPanel() {
  const world = useStore(client.store, (s) => s.world)!;
  const view = useStore(client.store, (s) => s.view);
  const civs = useStore(client.store, (s) => s.civs);
  const layer = useStore(client.store, (s) => s.layer);
  const climateMode = useStore(client.store, (s) => s.climateMode);
  const cultureMode = useStore(client.store, (s) => s.cultureMode);
  const religions = useStore(client.store, (s) => s.religions);
  const cultures = useStore(client.store, (s) => s.cultures);
  const wars = useStore(client.store, (s) => s.wars);
  const tradeLinks = useStore(client.store, (s) => s.tradeLinks);
  const epidemics = useStore(client.store, (s) => s.epidemics);
  const activeWars = useMemo(() => wars.filter((w) => w.end === null), [wars]);
  const selectedCiv = useStore(client.store, (s) => s.selectedCiv);
  const [q, setQ] = useState('');
  const [showDead, setShowDead] = useState(false);

  const totals = useMemo(() => {
    if (!view) return null;
    let pop = 0, urban = 0, farm = 0, inhabited = 0, gdp = 0;
    const faith = new Map<number, number>(), cult = new Map<number, number>();
    for (let p = 0; p < view.pop.length; p++) {
      const n = view.pop[p];
      pop += n; urban += n * view.urban[p]; farm += n * view.farming[p]; gdp += view.gdp[p]; if (n > 0) inhabited++;
      if (n > 0) { faith.set(view.religion[p], (faith.get(view.religion[p]) ?? 0) + n); cult.set(view.culture[p], (cult.get(view.culture[p]) ?? 0) + n); }
    }
    const top = (m: Map<number, number>) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, n]) => ({ id, share: pop ? n / pop : 0 }));
    return { pop, urban: pop ? urban / pop : 0, farm: pop ? farm / pop : 0, inhabited, gdp, faiths: top(faith), cults: top(cult), faithCount: [...faith.keys()].filter((k) => k >= 0).length };
  }, [view]);

  const list = useMemo(() => civs.filter((c) => (showDead || c.alive) && c.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => Number(b.alive) - Number(a.alive) || b.pop - a.pop), [civs, q, showDead]);
  const alive = civs.filter((c) => c.alive).length;

  return (
    <aside className="absolute left-3 top-3 bottom-3 w-[272px] panel rounded-xl z-20 flex flex-col overflow-hidden fade-in">
      <div className="overflow-y-auto flex-1">
        <Section title="World">
          {totals && <>
            <Row label="Population" value={fmtBig(totals.pop)} />
            <Row label="Civilisations" value={alive} />
            <Row label="Farming (vs foraging)" value={fmtPct(totals.farm)} />
            <Row label="Urban" value={fmtPct(totals.urban, 1)} />
            <Row label="World output" value={'$' + fmtBig(totals.gdp)} />
            <Row label="Living religions" value={totals.faithCount} />
            <Row label="Global temperature" value={`${view!.climate.anomaly >= 0 ? '+' : '−'}${Math.abs(view!.climate.anomaly).toFixed(2)} °C`} hint="Change from the world's original climate" />
            <Row label="Atmospheric CO₂" value={`${Math.round(view!.climate.co2)} ppm`} />
            {view!.climate.seaLevel > 0.01 && <Row label="Sea-level rise" value={`${view!.climate.seaLevel.toFixed(2)} m`} />}
            {view!.climate.winter < -0.1 && <Row label={view!.nuclear.lastUse !== null && view!.year - view!.nuclear.lastUse < 15 ? 'Nuclear winter' : 'Dust veil'} value={<span className="text-danger">{`−${Math.abs(view!.climate.winter).toFixed(1)} °C`}</span>} hint="Cooling from soot and dust in the stratosphere; harvests fail until it settles" />}
            {view!.climate.engineered < -0.05 && <Row label="Climate engineering" value={`−${Math.abs(view!.climate.engineered).toFixed(2)} °C`} />}
            <Row label="Wars under way" value={activeWars.length} />
            <Row label="Trade links" value={tradeLinks.length} />
            <Row label="Inhabited regions" value={`${totals.inhabited} / ${world.provinces.length}`} />
          </>}
          <Row label="Seed" value={<span className="font-mono text-[11px]">{world.settings.seed}</span>} />
        </Section>
        <Section title="Map layers">
          <div className="grid grid-cols-2 gap-1">
            {LAYERS.map((l) => (
              <button key={l.id} disabled={l.needsSim && !view}
                className={`btn justify-start text-[12px] px-2 ${layer === l.id ? 'btn-active' : 'btn-ghost'}`} onClick={() => client.store.set({ layer: l.id })}>{l.label}</button>
            ))}
          </div>
          {layer === 'climate' && (
            <div className="mt-2">
              <Segmented value={climateMode} onChange={(v) => client.store.set({ climateMode: v })} options={[{ id: 'temperature', label: 'Temp.' }, { id: 'rainfall', label: 'Rain' }, { id: 'warming', label: 'Change' }, { id: 'environment', label: 'Land' }]} />
              {climateMode === 'temperature' && <Legend stops={SCALE_TEMP} left="−25 °C" right="32 °C" />}
              {climateMode === 'rainfall' && <Legend stops={SCALE_RAIN} left="Arid" right="3,000 mm" />}
              {climateMode === 'warming' && <><Legend stops={SCALE_ANOM} left="−4 °C" right="+4 °C" /><div className="text-[11px] text-ink-3 mt-1">Local temperature change; the poles warm and cool faster than the tropics.</div></>}
              {climateMode === 'environment' && <><Legend stops={SCALE_ENV} left="Healthy" right="Degraded or polluted" /><div className="text-[11px] text-ink-3 mt-1">Soil degradation from overuse and industrial pollution.</div></>}
              <div className="text-[11px] text-ink-3 mt-2">Markers show recent droughts (D), floods (F), earthquakes (Q), eruptions (V), storms (S) and epidemics (+).</div>
            </div>
          )}
          {layer === 'economy' && view && (() => { const [lo, hi] = econRange(view.pop, view.gdp); return <>
            <Legend stops={SCALE_ECON} left={`$${fmtBig(lo)} / person`} right={`$${fmtBig(hi)}`} />
            <div className="text-[11px] text-ink-3 mt-1">Output per person. The range adapts to the current world (5th to 95th percentile).</div>
          </>; })()}
          {layer === 'technology' && <Legend stops={SCALE_TECH} left={ERAS[0]} right={ERAS[11]} />}
          {layer === 'religion' && (
            <div className="mt-2">
              <Segmented value={cultureMode} onChange={(v) => client.store.set({ cultureMode: v })} options={[{ id: 'culture', label: 'Culture' }, { id: 'religion', label: 'Religion' }]} />
              <div className="mt-2 space-y-0.5">
                {(cultureMode === 'religion' ? totals?.faiths : totals?.cults)?.map(({ id, share }) => {
                  const item = cultureMode === 'religion' ? (id >= 0 ? religions[id] : null) : cultures[id];
                  const name = item ? item.name : cultureMode === 'religion' ? 'Folk traditions' : 'Unknown';
                  return (
                    <div key={id} className="flex items-center gap-1.5 text-[11.5px]">
                      <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: item ? item.color : 'rgb(150,140,125)' }} />
                      <span className="truncate flex-1">{name}</span><span className="tnum text-ink-3">{fmtPct(share)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {layer === 'trade' && (
            <div className="mt-2 text-[11.5px] text-ink-2 space-y-1">
              <div className="flex items-center gap-2"><span className="w-6 h-[3px] rounded" style={{ background: 'rgba(255,214,120,0.9)' }} />Overland and coastal trade</div>
              <div className="flex items-center gap-2"><span className="w-6 border-t-2 border-dashed" style={{ borderColor: 'rgba(120,200,255,0.9)' }} />Ocean trade</div>
              <div className="text-ink-3">Lines join capitals; thicker lines carry more trade.</div>
            </div>
          )}
          {layer === 'military' && <>
            <Legend stops={SCALE_SEQ} left="Weak" right="Strongest army" />
            <div className="text-[11px] text-ink-3 mt-1">Red dashed lines are front lines, hatching is occupied land, crosses are recent battles.</div>
          </>}
          {layer === 'nuclear' && view && <NuclearLegend />}
          {layer === 'population' && <Legend stops={SCALE_SEQ} left="0.01 / km²" right="1,000 / km²" />}
          {layer === 'resources' && (
            <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1">
              {Object.entries(RES_INFO).map(([k, r]) => (
                <div key={k} className="flex items-center gap-1.5 text-[11.5px]"><span className="w-2.5 h-2.5 rounded-full border border-black/40" style={{ background: r.color }} />{r.name}</div>
              ))}
            </div>
          )}
        </Section>
        {epidemics.some((e) => e.end === null) && (
          <Section title="Epidemics">
            {epidemics.filter((e) => e.end === null).map((e) => (
              <button key={e.id} className="w-full text-left rounded-md px-1.5 py-1 hover:bg-panel-2" onClick={() => client.focusProvince(e.origin)}>
                <div className="text-[12px] font-semibold">{e.name}</div>
                <div className="text-[10.5px] text-ink-3">Since {fmtYear(e.start)} · {e.regions} regions · about {fmtBig(e.deaths)} dead</div>
              </button>
            ))}
          </Section>
        )}
        {activeWars.length > 0 && (
          <Section title={`Wars · ${activeWars.length}`}>
            <div className="space-y-2">
              {activeWars.map((w) => {
                const a = civs[w.attackers[0]], d = civs[w.defenders[0]];
                return (
                  <button key={w.id} className="w-full text-left rounded-md px-1.5 py-1 hover:bg-panel-2" onClick={() => { client.store.set({ selectedCiv: d.id, rightOpen: true }); client.focusProvince(d.capital); }}>
                    <div className="text-[12px] font-semibold leading-tight">{w.name}</div>
                    <div className="flex items-center gap-1.5 mt-1 text-[11px]">
                      <Flag flag={a.flag} size={16} /><span className="truncate max-w-[70px]">{a.name}</span>
                      <WarScore score={w.score} />
                      <span className="truncate max-w-[70px] text-right">{d.name}</span><Flag flag={d.flag} size={16} />
                    </div>
                    <div className="text-[10.5px] text-ink-3 mt-0.5">Since {fmtYear(w.start)} · {w.battles} battle{w.battles === 1 ? "" : "s"}{w.attackers.length + w.defenders.length > 2 ? ` · ${w.attackers.length + w.defenders.length} states` : ''}</div>
                  </button>
                );
              })}
            </div>
          </Section>
        )}
        {civs.some((c) => c.alive && c.warheads >= 1) && <NuclearPowers />}
        <Section title={`Civilisations · ${alive}`}>
          <input className="input mb-2" placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
          {list.length === 0 && <div className="text-ink-3 text-[12px] py-2">{civs.length ? 'No matches.' : 'No civilisations yet. They will emerge from settled farming peoples.'}</div>}
          <div className="-mx-1">
            {list.slice(0, 200).map((c) => (
              <button key={c.id} onClick={() => { client.store.set({ selectedCiv: c.id, selectedProvince: c.alive ? c.capital : -1, rightOpen: true }); if (c.alive) client.focusProvince(c.capital); }}
                className={`w-full flex items-center gap-2 px-1 py-1 rounded hover:bg-panel-2 ${selectedCiv === c.id ? 'bg-panel-2' : ''} ${c.alive ? '' : 'opacity-50'}`}>
                <Flag flag={c.flag} size={22} />
                <span className="truncate flex-1 text-left">{c.name}</span>
                <span className="tnum text-ink-3 text-[11px]">{c.alive ? fmtBig(c.pop) : `†${c.died}`}</span>
              </button>
            ))}
          </div>
          {civs.some((c) => !c.alive) && (
            <label className="flex items-center gap-1.5 text-[11.5px] text-ink-3 mt-2 cursor-pointer">
              <input type="checkbox" checked={showDead} onChange={(e) => setShowDead(e.target.checked)} /> Show fallen civilisations
            </label>
          )}
        </Section>
      </div>
    </aside>
  );
}

function NuclearLegend() {
  const view = useStore(client.store, (s) => s.view)!;
  const n = view.nuclear;
  return (
    <div className="mt-2 text-[11.5px] text-ink-2">
      <Legend stops={SCALE_NUKE} left="Few warheads" right="Largest arsenal" />
      <div className="flex items-center gap-2 mt-1.5"><span className="w-3 h-3 rounded-sm" style={{ background: rgbStr(lerpRGB(SCALE_FALLOUT, 0.6)) }} />Radioactive fallout</div>
      <div className="text-ink-3 mt-1.5">Yellow trefoils mark nuclear detonations, craters meteorite impacts and cyan diamonds alien artefacts.</div>
      <div className="mt-2 space-y-0.5">
        <Row label="Warheads detonated" value={fmtBig(n.detonations)} />
        <Row label="Nuclear crises" value={n.crises} />
        <Row label="Taboo against use" value={fmtPct(n.taboo)} hint="Grows with every year of non-use; limited use halves it, a catastrophe makes it near-absolute" />
        {view.climate.soot > 0.5 && <Row label="Soot and dust aloft" value={`${view.climate.soot.toFixed(0)} Tg`} />}
      </div>
    </div>
  );
}

function NuclearPowers() {
  const civs = useStore(client.store, (s) => s.civs);
  const view = useStore(client.store, (s) => s.view);
  const powers = civs.filter((c) => c.alive && c.warheads >= 1).sort((a, b) => b.warheads - a.warheads);
  const treaties = (view?.treaties ?? []).filter((t) => t.end === null);
  return (
    <Section title={`Nuclear powers · ${powers.length}`}>
      <div className="-mx-1">
        {powers.slice(0, 10).map((c) => (
          <button key={c.id} className="w-full flex items-center gap-2 px-1 py-0.5 rounded hover:bg-panel-2" onClick={() => { client.store.set({ selectedCiv: c.id, rightOpen: true }); client.focusProvince(c.capital); }}>
            <Flag flag={c.flag} size={18} /><span className="truncate flex-1 text-left text-[12px]">{c.name}</span>
            <span className="tnum text-ink-3 text-[11px]">{fmtBig(c.warheads)}</span>
          </button>
        ))}
      </div>
      {treaties.length > 0 && <div className="mt-2 space-y-1">
        {treaties.map((t) => (
          <div key={t.id} className="text-[11px] leading-tight">
            <div className="font-semibold">{t.name}</div>
            <div className="text-ink-3">Since {fmtYear(t.start)} · {t.members.length} members{t.kind === 'limitation' ? ` · cap ${t.cap}` : ''}</div>
          </div>
        ))}
      </div>}
    </Section>
  );
}
