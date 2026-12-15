import { useMemo, useState } from 'react';
import { client, type LayerId } from './client';
import { useStore } from './store';
import { Section, Row, Segmented, fmtBig, fmtPct } from './components';
import { Flag } from './Flag';
import { RES_INFO } from '../render/palette';
import { lerpRGB, rgbStr, SCALE_SEQ, SCALE_TEMP, SCALE_RAIN } from '../render/colors';

export const LAYERS: { id: LayerId; label: string; needsSim: boolean }[] = [
  { id: 'political', label: 'Political', needsSim: true },
  { id: 'physical', label: 'Physical', needsSim: false },
  { id: 'population', label: 'Population density', needsSim: true },
  { id: 'resources', label: 'Resources', needsSim: false },
  { id: 'religion', label: 'Culture', needsSim: true },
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

export function LeftPanel() {
  const world = useStore(client.store, (s) => s.world)!;
  const view = useStore(client.store, (s) => s.view);
  const civs = useStore(client.store, (s) => s.civs);
  const layer = useStore(client.store, (s) => s.layer);
  const climateMode = useStore(client.store, (s) => s.climateMode);
  const selectedCiv = useStore(client.store, (s) => s.selectedCiv);
  const [q, setQ] = useState('');
  const [showDead, setShowDead] = useState(false);

  const totals = useMemo(() => {
    if (!view) return null;
    let pop = 0, urban = 0, farm = 0, inhabited = 0;
    for (let p = 0; p < view.pop.length; p++) { pop += view.pop[p]; urban += view.pop[p] * view.urban[p]; farm += view.pop[p] * view.farming[p]; if (view.pop[p] > 0) inhabited++; }
    return { pop, urban: pop ? urban / pop : 0, farm: pop ? farm / pop : 0, inhabited };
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
            <Row label="Living by farming" value={fmtPct(totals.farm)} />
            <Row label="Urban" value={fmtPct(totals.urban, 1)} />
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
              <Segmented value={climateMode} onChange={(v) => client.store.set({ climateMode: v })} options={[{ id: 'temperature', label: 'Temperature' }, { id: 'rainfall', label: 'Rainfall' }]} />
              {climateMode === 'temperature' ? <Legend stops={SCALE_TEMP} left="−25 °C" right="32 °C" /> : <Legend stops={SCALE_RAIN} left="Arid" right="3,000 mm" />}
            </div>
          )}
          {layer === 'population' && <Legend stops={SCALE_SEQ} left="0.01 / km²" right="1,000 / km²" />}
          {layer === 'resources' && (
            <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1">
              {Object.entries(RES_INFO).map(([k, r]) => (
                <div key={k} className="flex items-center gap-1.5 text-[11.5px]"><span className="w-2.5 h-2.5 rounded-full border border-black/40" style={{ background: r.color }} />{r.name}</div>
              ))}
            </div>
          )}
        </Section>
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
