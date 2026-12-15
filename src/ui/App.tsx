import { Overseer } from './Overseer';
import { Timeline } from './Timeline';
import { Statistics } from './Statistics';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { client } from './client';
import { useStore } from './store';
import { MapView } from './MapView';
import { NewWorldDialog } from './NewWorldDialog';
import { SavesDialog } from './SavesDialog';
import { TopBar } from './TopBar';
import { LeftPanel } from './LeftPanel';
import { RightPanel } from './RightPanel';
import { Notifications } from './EventsBar';
import { buildScene } from './scene';
import { fmtInt } from './components';
import { BIOME_NAMES, RES_INFO } from '../render/palette';
import { Biome } from '../sim/types';
import { RIVER_THRESHOLD } from '../sim/worldgen/biomes';

export function App() {
  const st = useStore(client.store, (s) => s);
  const [hover, setHover] = useState<{ tile: number; x: number; y: number }>({ tile: -1, x: 0, y: 0 });

  useEffect(() => { document.documentElement.classList.toggle('dark', st.theme === 'dark'); localStorage.setItem('civ:theme', st.theme); }, [st.theme]);
  useEffect(() => { client.resumeLatest().then((ok) => { if (!ok) client.store.set({ dialog: 'new' }); }); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || client.store.get().dialog) return;
      if (e.code === 'KeyO' && client.store.get().view) client.store.set((s) => ({ overseerOpen: !s.overseerOpen }));
      if (e.code === 'KeyS' && !e.ctrlKey && !e.metaKey && client.store.get().view) client.store.set((s) => ({ statsOpen: !s.statsOpen }));
      if (e.code === 'Escape' && client.store.get().playback) client.endPlayback();
      if (e.code === 'Space') { e.preventDefault(); const sp = client.store.get().speed; client.setSpeed(sp > 0 ? 0 : 1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // notifications fade after a while
  useEffect(() => {
    if (!st.notifications.length) return;
    const t = setTimeout(() => client.store.set((s) => ({ notifications: s.notifications.slice(0, -1) })), 9000);
    return () => clearTimeout(t);
  }, [st.notifications]);

  const scene = useMemo(() => buildScene(st, hover.tile), [st.world, st.view, st.layer, st.climateMode, st.cultureMode, st.religions, st.wars, st.tradeLinks, st.epidemics, st.selectedProvince, st.selectedCiv, st.civs, st.cityNames, st.cultures, st.geoVersion, st.playback, hover.tile]);

  const onHover = useCallback((tile: number, x: number, y: number) => setHover({ tile, x, y }), []);
  const onClick = useCallback((tile: number) => {
    const s = client.store.get();
    const w = s.world;
    if (!w || tile < 0) return;
    const p = w.provinceOf[tile];
    const owner = p < 0 ? -1 : s.playback ? s.playback.owner[p] : s.view ? s.view.owner[p] : -1;
    client.store.set({ selectedProvince: p, selectedCiv: owner, rightOpen: true });
  }, []);

  return (
    <div className="h-full w-full flex flex-col select-none">
      <TopBar />
      <div className="flex-1 relative overflow-hidden">
        <MapView world={st.world} terrain={st.terrain} scene={scene} onHover={onHover} onClick={onClick} focus={st.focus} />
        {st.world && st.leftOpen && <LeftPanel />}
        {st.world && !st.overseerOpen && <RightPanel />}
        {st.world && st.overseerOpen && <Overseer />}
        <Toast />
        {st.world && <PanelToggle />}
        {st.world && st.view && <Timeline />}
        {st.world && st.view && st.statsOpen && <Statistics />}
        <Notifications />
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
          <div className="absolute bottom-16 left-1/2 -translate-x-1/2 panel rounded-lg px-4 py-2 text-danger z-50 max-w-xl">
            {st.error.split('\n')[0]} <button className="ml-3 btn btn-ghost" onClick={() => client.store.set({ error: null })}>Dismiss</button>
          </div>
        )}
      </div>
      {st.dialog === 'new' && <NewWorldDialog onClose={() => client.store.set({ dialog: null })} />}
      {st.dialog === 'saves' && <SavesDialog onClose={() => client.store.set({ dialog: null })} />}
    </div>
  );
}

function Toast() {
  const toast = useStore(client.store, (s) => s.toast);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => client.store.set({ toast: null }), 4500);
    return () => clearTimeout(t);
  }, [toast]);
  if (!toast) return null;
  return (
    <div role="status" className="absolute top-3 left-1/2 -translate-x-1/2 panel rounded-lg px-4 py-2 text-[12.5px] z-40 max-w-lg fade-in">
      {toast} <button className="ml-2 btn btn-ghost" onClick={() => client.store.set({ toast: null })} aria-label="Dismiss">✕</button>
    </div>
  );
}

function PanelToggle() {
  const left = useStore(client.store, (s) => s.leftOpen);
  return (
    <button className="absolute top-3 z-20 btn panel" style={{ left: left ? 292 : 12 }} title={left ? 'Hide sidebar' : 'Show sidebar'}
      onClick={() => client.store.set({ leftOpen: !left })}>{left ? '◀' : '▶'}</button>
  );
}

function Tooltip({ tile, x, y }: { tile: number; x: number; y: number }) {
  const world = useStore(client.store, (s) => s.world)!;
  const view = useStore(client.store, (s) => s.view);
  const civs = useStore(client.store, (s) => s.civs);
  const names = useStore(client.store, (s) => s.cityNames);
  const b = world.biome[tile];
  const water = world.elevation[tile] < 0 || b === Biome.Lake;
  const res = world.resource[tile];
  const p = world.provinceOf[tile];
  const playback = useStore(client.store, (s) => s.playback);
  const owner = p < 0 ? -1 : playback ? playback.owner[p] : view ? view.owner[p] : -1;
  return (
    <div className="pointer-events-none absolute z-30 panel rounded-md px-2.5 py-1.5 text-[11.5px] shadow-lg max-w-[260px]" style={{ left: x + 14, top: y + 14 }}>
      {owner >= 0 && civs[owner] && <div className="font-semibold" style={{ color: civs[owner].color }}>{civs[owner].name}</div>}
      {p >= 0 && names[p] && <div className="font-medium">{names[p]}</div>}
      <div className={owner >= 0 || (p >= 0 && names[p]) ? 'text-ink-2' : 'font-semibold'}>{BIOME_NAMES[b]}</div>
      {p >= 0 && view && !playback && view.pop[p] > 0 && <div className="text-ink-2 tnum">{fmtInt(view.pop[p])} people</div>}
      {!water && <div className="text-ink-3 tnum">{fmtInt(world.elevation[tile] * 5000)} m · {world.temperature[tile].toFixed(0)} °C · {fmtInt(world.rainfall[tile])} mm{world.flow[tile] > RIVER_THRESHOLD ? ' · river' : ''}</div>}
      {res > 0 && <div style={{ color: RES_INFO[res].color }}>{RES_INFO[res].name}</div>}
    </div>
  );
}
