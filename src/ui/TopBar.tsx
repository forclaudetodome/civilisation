import { client } from './client';
import { useStore } from './store';
import { APP_NAME } from '../config';
import { fmtYear } from './components';
import { ERAS } from '../sim/types';
import type { Speed } from '../sim/protocol';

const SPEEDS: { s: Speed; label: string; title: string }[] = [
  { s: 1, label: '1×', title: 'Normal: 1 year per second' },
  { s: 2, label: '5×', title: 'Fast: 5 years per second' },
  { s: 3, label: '20×', title: 'Very fast: 20 years per second' },
  { s: 4, label: 'Max', title: 'Maximum: as fast as your computer allows' },
];

export function TopBar() {
  const theme = useStore(client.store, (s) => s.theme);
  const world = useStore(client.store, (s) => s.world);
  const year = useStore(client.store, (s) => s.year);
  const speed = useStore(client.store, (s) => s.speed);
  const autoPause = useStore(client.store, (s) => s.autoPause);
  const hasView = useStore(client.store, (s) => !!s.view);
  const overseer = useStore(client.store, (s) => s.overseerOpen);
  const stats = useStore(client.store, (s) => s.statsOpen);
  const lastSpeed = (window as any).__civLastSpeed ?? 1;
  const toggle = () => {
    if (speed > 0) { (window as any).__civLastSpeed = speed; client.setSpeed(0); } else client.setSpeed(lastSpeed);
  };
  return (
    <header className="h-12 shrink-0 flex items-center gap-3 px-4 border-b border-line bg-panel z-30">
      <div className="flex items-baseline gap-3 min-w-0">
        <span className="font-display text-[22px] font-bold tracking-[0.18em]">{APP_NAME}</span>
        {world && <span className="text-ink-3 text-[12px] truncate max-w-[180px]">{world.settings.name}</span>}
      </div>
      <div className="flex-1" />
      {hasView && (
        <div className="flex items-center gap-2">
          <div className="text-right mr-1 min-w-[112px]">
            <div className="font-display text-[19px] font-semibold leading-none tnum">{fmtYear(year)}</div>
          </div>
          <button className={`btn w-9 justify-center ${speed > 0 ? '' : 'btn-primary'}`} onClick={toggle} title={speed > 0 ? 'Pause (space)' : 'Resume (space)'}>{speed > 0 ? '❚❚' : '▶'}</button>
          <div className="inline-flex rounded-md border border-line overflow-hidden">
            {SPEEDS.map((x) => (
              <button key={x.s} title={x.title} onClick={() => client.setSpeed(x.s)}
                className={`px-2 py-1 text-[12px] tnum ${speed === x.s ? 'bg-accent text-[#17130c] font-semibold' : 'hover:bg-panel-2'}`}>{x.label}</button>
            ))}
          </div>
          <div className="inline-flex rounded-md border border-line overflow-hidden" title="Advance a fixed number of years, then pause">
            {[1, 5, 25, 100].map((n) => (
              <button key={n} className="px-2 py-1 text-[12px] tnum hover:bg-panel-2" onClick={() => { client.setSpeed(0); client.advance(n); }}>+{n}</button>
            ))}
          </div>
          <label className="flex items-center gap-1.5 text-[11.5px] text-ink-2 ml-1 cursor-pointer" title="Pause automatically when a major event happens">
            <input type="checkbox" checked={autoPause} onChange={(e) => client.setAutoPause(e.target.checked)} className="accent-[var(--c-accent)]" />
            Auto-pause
          </label>
        </div>
      )}
      <div className="flex-1" />
      {hasView && (
        <button className={`btn ${stats ? 'btn-primary' : ''}`} title="World statistics and comparison of civilisations (S)"
          onClick={() => client.store.set({ statsOpen: !stats })}>Statistics</button>
      )}
      {hasView && (
        <button className={`btn ${overseer ? 'btn-primary' : ''}`} title="Overseer: interventions and their history (O)"
          onClick={() => client.store.set({ overseerOpen: !overseer })}>Overseer</button>
      )}
      <button className="btn" onClick={() => client.store.set({ dialog: 'new' })}>New world</button>
      <button className="btn" onClick={() => client.store.set({ dialog: 'saves' })}>Save / Load</button>
      <button className="btn btn-ghost" title="Toggle theme" onClick={() => client.store.set({ theme: theme === 'dark' ? 'light' : 'dark' })}>{theme === 'dark' ? '☾' : '☀'}</button>
    </header>
  );
}

export const eraName = (i: number) => ERAS[Math.max(0, Math.min(ERAS.length - 1, i))];
