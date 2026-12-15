import { useCallback, useEffect, useMemo, useState } from 'react';
import { client, type LayerId } from './client';
import { useStore } from './store';
import { MapView } from './MapView';
import { emptyScene, type MapScene } from '../render/MapRenderer';
import { climateOverlay } from '../render/overlays';
import { NewWorldDialog } from './NewWorldDialog';
import { SavesDialog } from './SavesDialog';
import { APP_NAME } from '../config';
import { Section, Row, Segmented, fmtInt } from './components';
import { BIOME_NAMES, RES_INFO } from '../render/palette';
import { Biome } from '../sim/types';
import { RIVER_THRESHOLD } from '../sim/worldgen/biomes';

const LAYERS: { id: LayerId; label: string; icon: string }[] = [
  { id: 'physical', label: 'Physical', icon: '⛰' },
  { id: 'climate', label: 'Climate', icon: '☀' },
  { id: 'resources', label: 'Resources', icon: '◆' },
];

export function App() {
  const st = useStore(client.store, (s) => s);
  const [hover, setHover] = useState<{ tile: number; x: number; y: number }>({ tile: -1, x: 0, y: 0 });

  useEffect(() => { document.documentElement.classList.toggle('dark', st.theme === 'dark'); localStorage.setItem('civ:theme', st.theme); }, [st.theme]);
  // resume the most recent world on startup; otherwise open the world creator
  useEffect(() => { client.resumeLatest().then((ok) => { if (!ok) client.store.set({ dialog: 'new' }); }); }, []);

  const scene: MapScene = useMemo(() => {
    const sc = emptyScene();
    if (!st.world) return sc;
    sc.showRivers = true;
    if (st.layer === 'climate') { sc.overlay = climateOverlay(st.world, st.climateMode); sc.overlayVersion = st.climateMode === 'temperature' ? 1 : 2; }
    sc.showResources = st.layer === 'resources';
    sc.showProvinceBorders = st.layer === 'resources';
    sc.selectedProvince = st.selectedProvince;
    sc.hoverProvince = hover.tile >= 0 ? st.world.provinceOf[hover.tile] : -1;
    return sc;
  }, [st.world, st.layer, st.climateMode, st.selectedProvince, hover.tile]);

  const onHover = useCallback((tile: number, x: number, y: number) => setHover({ tile, x, y }), []);
  const onClick = useCallback((tile: number) => {
    const w = client.store.get().world;
    if (!w || tile < 0) return;
    client.store.set({ selectedProvince: w.provinceOf[tile], rightOpen: true });
  }, []);

  return (
    <div className="h-full w-full flex flex-col select-none">
      <TopBar />
      <div className="flex-1 relative overflow-hidden">
        <MapView world={st.world} terrain={st.terrain} scene={scene} onHover={onHover} onClick={onClick} />
        {st.world && st.leftOpen && <LeftPanel />}
        {st.world && st.rightOpen && st.selectedProvince >= 0 && <RightPanel />}
        {st.world && <PanelToggles />}
        {hover.tile >= 0 && st.world && <Tooltip tile={hover.tile} x={hover.x} y={hover.y} />}
        {st.status === 'generating' && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40 z-40">
            <div className="panel rounded-xl px-6 py-4 text-center fade-in">
              <div className="font-display text-xl">{st.progress || 'Working…'}</div>
              <div className="mt-3 h-1 w-56 bg-panel-2 rounded overflow-hidden"><div className="h-full w-1/3 bg-accent animate-pulse" /></div>
            </div>
          </div>
        )}
        {st.error && (
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 panel rounded-lg px-4 py-2 text-danger z-50 max-w-xl">
            {st.error.split('\n')[0]} <button className="ml-3 btn btn-ghost" onClick={() => client.store.set({ error: null })}>Dismiss</button>
          </div>
        )}
      </div>
      {st.dialog === 'new' && <NewWorldDialog onClose={() => client.store.set({ dialog: null })} />}
      {st.dialog === 'saves' && <SavesDialog onClose={() => client.store.set({ dialog: null })} />}
    </div>
  );
}

function TopBar() {
  const theme = useStore(client.store, (s) => s.theme);
  const world = useStore(client.store, (s) => s.world);
  return (
    <header className="h-12 shrink-0 flex items-center gap-4 px-4 border-b border-line bg-panel z-30">
      <div className="flex items-baseline gap-3">
        <span className="font-display text-[22px] font-bold tracking-[0.18em]">{APP_NAME}</span>
        {world && <span className="text-ink-3 text-[12px] truncate max-w-[220px]">{world.settings.name}</span>}
      </div>
      <div className="flex-1" />
      <button className="btn" onClick={() => client.store.set({ dialog: 'new' })}>New world</button>
      <button className="btn" onClick={() => client.store.set({ dialog: 'saves' })}>Save / Load</button>
      <button className="btn btn-ghost" title="Toggle theme" onClick={() => client.store.set({ theme: theme === 'dark' ? 'light' : 'dark' })}>{theme === 'dark' ? '☾' : '☀'}</button>
    </header>
  );
}

function PanelToggles() {
  const left = useStore(client.store, (s) => s.leftOpen);
  return (
    <button className="absolute top-3 z-20 btn panel" style={{ left: left ? 292 : 12 }} title={left ? 'Hide sidebar' : 'Show sidebar'}
      onClick={() => client.store.set({ leftOpen: !left })}>{left ? '◀' : '▶'}</button>
  );
}

function LeftPanel() {
  const world = useStore(client.store, (s) => s.world)!;
  const layer = useStore(client.store, (s) => s.layer);
  const climateMode = useStore(client.store, (s) => s.climateMode);
  const stats = useMemo(() => {
    let land = 0, river = 0;
    for (let i = 0; i < world.W * world.H; i++) { if (world.elevation[i] >= 0) land++; if (world.flow[i] > RIVER_THRESHOLD) river++; }
    return { land: land / (world.W * world.H), river };
  }, [world]);
  return (
    <aside className="absolute left-3 top-3 bottom-3 w-[272px] panel rounded-xl z-20 flex flex-col overflow-hidden fade-in">
      <div className="overflow-y-auto">
        <Section title="World">
          <Row label="Seed" value={<span className="font-mono text-[11px]">{world.settings.seed}</span>} />
          <Row label="Map" value={`${world.W} × ${world.H} tiles`} />
          <Row label="Land surface" value={`${Math.round(stats.land * 100)}%`} />
          <Row label="Continents" value={world.continents} />
          <Row label="Regions" value={fmtInt(world.provinces.length)} />
        </Section>
        <Section title="Map layers">
          <div className="grid grid-cols-1 gap-1">
            {LAYERS.map((l) => (
              <button key={l.id} className={`btn justify-start ${layer === l.id ? 'btn-active' : 'btn-ghost'}`} onClick={() => client.store.set({ layer: l.id })}>
                <span className="w-4 text-center opacity-80">{l.icon}</span>{l.label}
              </button>
            ))}
          </div>
          {layer === 'climate' && (
            <div className="mt-2"><Segmented value={climateMode} onChange={(v) => client.store.set({ climateMode: v })}
              options={[{ id: 'temperature', label: 'Temperature' }, { id: 'rainfall', label: 'Rainfall' }]} /></div>
          )}
          {layer === 'resources' && (
            <div className="mt-2 grid grid-cols-2 gap-x-2 gap-y-1">
              {Object.entries(RES_INFO).map(([k, r]) => (
                <div key={k} className="flex items-center gap-1.5 text-[11.5px]"><span className="w-2.5 h-2.5 rounded-full border border-black/40" style={{ background: r.color }} />{r.name}</div>
              ))}
            </div>
          )}
        </Section>
      </div>
    </aside>
  );
}

function RightPanel() {
  const world = useStore(client.store, (s) => s.world)!;
  const p = useStore(client.store, (s) => s.selectedProvince);
  const g = world.provinces[p];
  if (!g) return null;
  const biomes = new Map<number, number>();
  for (let k = 0; k < g.tileCount; k++) { const b = world.biome[world.provinceTiles[g.tileStart + k]]; biomes.set(b, (biomes.get(b) ?? 0) + 1); }
  const top = [...biomes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);
  const deposits = g.deposits.map((v, k) => [k, v] as const).filter(([, v]) => v > 0);
  return (
    <aside className="absolute right-3 top-3 bottom-3 w-[320px] panel rounded-xl z-20 flex flex-col overflow-hidden fade-in">
      <div className="flex items-center justify-between px-4 py-3 border-b border-line">
        <div>
          <div className="label">Region {p}</div>
          <div className="font-display text-[20px] font-semibold">{BIOME_NAMES[top[0][0]]}</div>
        </div>
        <button className="btn btn-ghost" onClick={() => client.store.set({ selectedProvince: -1 })}>✕</button>
      </div>
      <div className="overflow-y-auto">
        <Section title="Geography">
          <Row label="Area" value={`${fmtInt(g.tileCount * 12000)} km²`} />
          <Row label="Terrain" value={top.map(([b]) => BIOME_NAMES[b]).join(', ')} />
          <Row label="Mean elevation" value={`${fmtInt(g.elev * 5000)} m`} />
          <Row label="Coastal" value={g.coastal ? 'Yes' : 'No'} />
          <Row label="Fresh water" value={g.freshWater >= 1 ? 'River or lake' : g.freshWater > 0 ? 'Limited' : 'Scarce'} />
        </Section>
        <Section title="Climate">
          <Row label="Mean temperature" value={`${g.temp.toFixed(1)} °C`} />
          <Row label="Rainfall" value={`${fmtInt(g.rain)} mm/yr`} />
          <Row label="Drought risk" value={`${Math.round(g.droughtRisk * 100)}%`} />
          <Row label="Flood risk" value={`${Math.round(g.floodRisk * 100)}%`} />
        </Section>
        <Section title="Resources">
          <Row label="Arable potential" value={g.arable.toFixed(1)} hint="Sum of tile fertility" />
          <Row label="Timber" value={g.timber.toFixed(1)} />
          <Row label="Livestock range" value={g.livestock.toFixed(1)} />
          <Row label="Fisheries" value={g.fish.toFixed(1)} />
          {deposits.length === 0 && <div className="text-ink-3 text-[12px] pt-1">No mineral deposits.</div>}
          {deposits.map(([k, v]) => <Row key={k} label={RES_INFO[k].name} value={fmtInt(v)} />)}
        </Section>
        <Section title="Natural hazards" defaultOpen={false}>
          <Row label="Earthquakes" value={`${Math.round(g.quakeRisk * 100)}%`} />
          <Row label="Volcanism" value={`${Math.round(g.volcanoRisk * 100)}%`} />
        </Section>
      </div>
    </aside>
  );
}

function Tooltip({ tile, x, y }: { tile: number; x: number; y: number }) {
  const world = useStore(client.store, (s) => s.world)!;
  const b = world.biome[tile];
  const water = world.elevation[tile] < 0 || b === Biome.Lake;
  const res = world.resource[tile];
  return (
    <div className="pointer-events-none absolute z-30 panel rounded-md px-2.5 py-1.5 text-[11.5px] shadow-lg" style={{ left: x + 14, top: y + 14 }}>
      <div className="font-semibold">{BIOME_NAMES[b]}</div>
      {!water && <div className="text-ink-2 tnum">{fmtInt(world.elevation[tile] * 5000)} m · {world.temperature[tile].toFixed(0)} °C · {fmtInt(world.rainfall[tile])} mm</div>}
      {!water && <div className="text-ink-2 tnum">Fertility {Math.round(world.fertility[tile] * 100)}%{world.flow[tile] > RIVER_THRESHOLD ? ' · River' : ''}</div>}
      {res > 0 && <div style={{ color: RES_INFO[res].color }}>{RES_INFO[res].name}</div>}
    </div>
  );
}
