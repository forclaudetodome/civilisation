import { useState } from 'react';
import { Modal, Slider, Segmented } from './components';
import { DEFAULT_SETTINGS } from '../sim/worldgen';
import type { WorldSettings, WorldSize } from '../sim/types';
import { randomSeedString } from '../sim/rng';
import { client } from './client';
import { SCENARIOS, ERA_START_YEAR } from '../sim/scenario';
import { ERAS } from '../sim/types';
import { fmtYear } from './components';
import { EARTH_STARTS } from '../sim/earth/data';

export function NewWorldDialog({ onClose }: { onClose: () => void }) {
  const [s, setS] = useState<WorldSettings>(() => ({ ...DEFAULT_SETTINGS, seed: randomSeedString() }));
  const set = (p: Partial<WorldSettings>) => setS((o) => ({ ...o, ...p }));
  const randomise = () => {
    const r = Math.random;
    set({
      seed: randomSeedString(), continents: 1 + Math.floor(r() * 7), oceanCoverage: 0.5 + r() * 0.25,
      temperature: (r() - 0.5) * 1.2, moisture: (r() - 0.5) * 1.2, resourceAbundance: 0.7 + r() * 0.8, fertility: 0.8 + r() * 0.4,
    });
  };
  const stateless = s.scenario === 'untouched' || s.scenario === 'dawn';
  const earth = s.scenario === 'earth';
  const earthYear = s.earthYear ?? 1492;
  const [lastProcedural, setLastProcedural] = useState<WorldSettings['scenario']>('dawn');
  const setMode = (m: 'procedural' | 'earth') => {
    if (m === 'earth' && !earth) { setLastProcedural(s.scenario); set({ scenario: 'earth', earthYear, name: s.name === DEFAULT_SETTINGS.name ? 'Earth' : s.name }); }
    if (m === 'procedural' && earth) set({ scenario: lastProcedural, name: s.name === 'Earth' ? DEFAULT_SETTINGS.name : s.name });
  };
  const create = () => { client.newWorld({ ...s, name: s.name.trim() || (earth ? 'Earth' : 'New World') }); onClose(); };
  return (
    <Modal title="Create a new world" onClose={onClose} width={680}>
      <div className="p-5 grid grid-cols-2 gap-x-8 gap-y-1">
        <div className="col-span-2 grid grid-cols-[1fr_1fr_auto] gap-3 items-end pb-3">
          <label className="block"><span className="label">World name</span>
            <input className="input mt-1" value={s.name} onChange={(e) => set({ name: e.target.value })} /></label>
          <label className="block"><span className="label">Seed</span>
            <input className="input mt-1 font-mono text-[12px]" value={s.seed} onChange={(e) => set({ seed: e.target.value })} /></label>
          <button className="btn" onClick={earth ? () => set({ seed: randomSeedString() }) : randomise} title={earth ? 'New random seed' : 'Randomise seed and geography'}>⟳ Random</button>
        </div>
        <div className="col-span-2 pb-3 flex items-center gap-3">
          <span className="label">Planet</span>
          <Segmented<'procedural' | 'earth'> value={earth ? 'earth' : 'procedural'} onChange={setMode} options={[
            { id: 'procedural', label: 'Generated planet' }, { id: 'earth', label: 'Real Earth' }]} />
        </div>
        <div className="col-span-2 pb-2 flex items-center gap-3">
          <span className="label">World size</span>
          <Segmented<WorldSize> value={s.size} onChange={(v) => set({ size: v })} options={[
            { id: 'small', label: 'Small' }, { id: 'medium', label: 'Medium' }, { id: 'large', label: 'Large' }, { id: 'huge', label: 'Huge' }]} />
        </div>
        {earth ? (
          <div className="col-span-2 pb-2">
            <div className="label pb-1.5">Start date</div>
            <div className="grid grid-cols-2 gap-2">
              {EARTH_STARTS.map((st) => (
                <button key={st.year} onClick={() => set({ earthYear: st.year })}
                  className={`text-left rounded-lg border px-3 py-2 transition-colors ${earthYear === st.year ? 'border-accent bg-panel-2' : 'border-line hover:bg-panel-2/60'}`}>
                  <div className="font-semibold">{st.label}</div>
                  <div className="text-[11.5px] text-ink-2 leading-snug">{st.blurb}</div>
                </button>
              ))}
            </div>
            <p className="text-[11.5px] text-ink-2 leading-snug pt-2">
              The real planet with the states, peoples, faiths and cities of the chosen date. From then on history runs freely:
              use the Overseer (O) to change things and see what happens. Larger map sizes show smaller states.
            </p>
            <p className="text-[10.5px] text-ink-3 leading-snug pt-1">
              Relief: ETOPO1 (NOAA NCEI) via Fatiando a Terra, CC BY 4.0. Countries: Natural Earth. Historical borders drawn
              by hand and approximate.
            </p>
          </div>
        ) : (
          <div className="col-span-2 pb-2">
            <div className="label pb-1.5">Starting point</div>
            <div className="grid grid-cols-2 gap-2">
              {SCENARIOS.filter((x) => x.available).map((sc) => (
                <button key={sc.id} onClick={() => set({ scenario: sc.id })}
                  className={`text-left rounded-lg border px-3 py-2 transition-colors ${s.scenario === sc.id ? 'border-accent bg-panel-2' : 'border-line hover:bg-panel-2/60'}`}>
                  <div className="font-semibold">{sc.name}</div>
                  <div className="text-[11.5px] text-ink-2 leading-snug">{sc.blurb}</div>
                </button>
              ))}
            </div>
          </div>
        )}
        {earth ? null : stateless ? (
          <div>
            <Slider label={s.scenario === 'untouched' ? 'Initial forager bands' : 'Farming heartlands'} value={s.initialPopulations} min={1} max={16} step={1} onChange={(v) => set({ initialPopulations: v })} />
          </div>
        ) : (
          <div>
            <Slider label="Starting civilisations" value={s.startingCivs} min={2} max={40} step={1} onChange={(v) => set({ startingCivs: v })}
              hint="More may emerge later from stateless peoples" />
          </div>
        )}
        {s.scenario === 'custom' && (
          <div className="col-span-2">
            <Slider label="Starting era" value={Math.max(1, s.startEra)} min={1} max={11} step={1} onChange={(v) => set({ startEra: v })}
              format={(v) => `${ERAS[v]} · ${fmtYear(ERA_START_YEAR[v])}`} />
          </div>
        )}
        <div>
          <Slider label="Initial population size" value={s.populationScale} min={0.3} max={3} onChange={(v) => set({ populationScale: v })} format={(v) => `×${v.toFixed(1)}`} />
        </div>
        <div>
          <div className="label pt-2 pb-1">{earth ? 'Resources' : 'Geography'}</div>
          {!earth && <Slider label="Continents" value={s.continents} min={1} max={8} step={1} onChange={(v) => set({ continents: v })} />}
          {!earth && <Slider label="Ocean coverage" value={s.oceanCoverage} min={0.35} max={0.85} onChange={(v) => set({ oceanCoverage: v })} format={(v) => `${Math.round(v * 100)}%`} />}
          <Slider label="Resource abundance" value={s.resourceAbundance} min={0.4} max={2} onChange={(v) => set({ resourceAbundance: v })} format={(v) => `×${v.toFixed(2)}`} />
        </div>
        <div>
          <div className="label pt-2 pb-1">Climate</div>
          <Slider label="Temperature" value={s.temperature} min={-1} max={1} onChange={(v) => set({ temperature: v })} format={(v) => v < -0.35 ? 'Cold' : v > 0.35 ? 'Hot' : 'Temperate'} />
          <Slider label="Moisture" value={s.moisture} min={-1} max={1} onChange={(v) => set({ moisture: v })} format={(v) => v < -0.35 ? 'Arid' : v > 0.35 ? 'Wet' : 'Moderate'} />
          <Slider label="Soil fertility" value={s.fertility} min={0.5} max={1.5} onChange={(v) => set({ fertility: v })} format={(v) => `×${v.toFixed(2)}`} />
        </div>
      </div>
      <div className="flex justify-end gap-2 px-5 py-3 border-t border-line">
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={create}>{earth ? 'Start history' : 'Generate world'}</button>
      </div>
    </Modal>
  );
}
