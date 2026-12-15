import { useEffect, useMemo, useRef, useState } from 'react';
import { client } from './client';
import { useStore } from './store';
import { fmtYear } from './components';
import { CATEGORY_COLORS, EventLine, selectEvent } from './EventsBar';
import type { EventCategory, SimEvent } from '../sim/state';
import { parseYear } from '../sim/text';

const CATEGORY_LABELS: Record<EventCategory, string> = {
  civ: 'States', politics: 'Politics', war: 'War', diplomacy: 'Diplomacy', tech: 'Technology', economy: 'Economy',
  population: 'Population', culture: 'Culture & faith', disaster: 'Disasters', intervention: 'Overseer',
};
const ALL = Object.keys(CATEGORY_LABELS) as EventCategory[];

/**
 * The bottom timeline: an axis from the start of the record to the present with major events marked,
 * a scrubber for historical map playback, and an expandable, filterable list of the whole event history.
 */
export function Timeline() {
  const year = useStore(client.store, (s) => s.year);
  const startYear = useStore(client.store, (s) => s.startYear);
  const worldId = useStore(client.store, (s) => s.worldId);
  const playback = useStore(client.store, (s) => s.playback);
  const playing = useStore(client.store, (s) => s.historyPlaying);
  const recent = useStore(client.store, (s) => s.recentEvents);
  const [events, setEvents] = useState<SimEvent[]>([]);
  const [open, setOpen] = useState(false);
  const [cats, setCats] = useState<Set<EventCategory>>(() => new Set(ALL));
  const [major, setMajor] = useState(false);
  const [query, setQuery] = useState('');
  const [jump, setJump] = useState('');
  const [jumpErr, setJumpErr] = useState(false);
  const axisRef = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  // the full history lives in the worker; refresh it every couple of seconds while time moves
  useEffect(() => {
    let last = NaN, alive = true;
    const tick = async () => {
      const y = client.store.get().year;
      if (y === last) return;
      last = y;
      const ev = await client.query<SimEvent[]>({ kind: 'events' });
      if (alive && ev) setEvents(ev);
    };
    void tick();
    const t = setInterval(tick, 2000);
    return () => { alive = false; clearInterval(t); };
  }, [worldId]);

  const span = Math.max(1, year - startYear);
  const pos = (y: number) => Math.max(0, Math.min(1, (y - startYear) / span));
  const markers = useMemo(() => events.filter((e) => e.importance >= 3).slice(-500), [events]);
  const ticks = useMemo(() => {
    const raw = span / 6;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map((k) => k * mag).find((k) => k >= raw) ?? raw;
    const out: number[] = [];
    for (let y = Math.ceil(startYear / step) * step; y < year; y += step) if ((y - startYear) / span > 0.06 && (year - y) / span > 0.1) out.push(y);
    return out;
  }, [startYear, year, span]);

  const yearAt = (clientX: number) => {
    const r = axisRef.current!.getBoundingClientRect();
    return Math.round(startYear + Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * span);
  };
  const scrub = (clientX: number) => { client.stopHistory(); void client.showYear(yearAt(clientX)); };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out: SimEvent[] = [];
    for (let i = events.length - 1; i >= 0 && out.length < 600; i--) {
      const e = events[i];
      if (!cats.has(e.category) || (major && e.importance < 3)) continue;
      if (q && !e.title.toLowerCase().includes(q) && !e.text.toLowerCase().includes(q)) continue;
      out.push(e);
    }
    return out;
  }, [events, cats, major, query]);

  const doJump = () => {
    const y = parseYear(jump);
    if (y === null || y < startYear || y > year) { setJumpErr(true); return; }
    setJumpErr(false);
    client.stopHistory();
    void client.showYear(y);
  };
  const latest = recent[0];
  const shown = playback ? playback.year : year;

  return (
    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(820px,calc(100%-640px))] min-w-[460px]">
      <div className="panel rounded-xl overflow-hidden shadow-xl">
        {open && (
          <div className="border-b border-line fade-in">
            <div className="flex flex-wrap items-center gap-1.5 px-3 pt-2">
              {ALL.map((c) => {
                const on = cats.has(c);
                return (
                  <button key={c} aria-pressed={on} onClick={() => { const n = new Set(cats); if (on) n.delete(c); else n.add(c); setCats(n); }}
                    className={`flex items-center gap-1.5 px-2 py-0.5 rounded-full border text-[11px] ${on ? 'border-line text-ink' : 'border-transparent text-ink-3 line-through'}`}>
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: CATEGORY_COLORS[c], opacity: on ? 1 : 0.35 }} />{CATEGORY_LABELS[c]}
                  </button>
                );
              })}
              <button className="text-[11px] text-ink-3 hover:text-ink px-1" onClick={() => setCats(cats.size === ALL.length ? new Set() : new Set(ALL))}>{cats.size === ALL.length ? 'None' : 'All'}</button>
            </div>
            <div className="flex items-center gap-2 px-3 py-2">
              <input className="input text-[12px] flex-1" placeholder="Search events, places, states…" value={query} onChange={(e) => setQuery(e.target.value)} />
              <label className="flex items-center gap-1.5 text-[11.5px] text-ink-2 cursor-pointer whitespace-nowrap">
                <input type="checkbox" checked={major} onChange={(e) => setMajor(e.target.checked)} className="accent-[var(--c-accent)]" />Major only
              </label>
              <form className="flex items-center gap-1" onSubmit={(e) => { e.preventDefault(); doJump(); }}>
                <input className={`input text-[12px] w-[96px] ${jumpErr ? 'border-danger' : ''}`} placeholder="e.g. 500 BCE" value={jump}
                  onChange={(e) => { setJump(e.target.value); setJumpErr(false); }} title={`A year between ${fmtYear(startYear)} and ${fmtYear(year)}`} />
                <button className="btn" type="submit">Go to year</button>
              </form>
            </div>
            {jumpErr && <div className="px-3 -mt-1 mb-1 text-[11px] text-danger" role="alert">Enter a year between {fmtYear(startYear)} and {fmtYear(year)}, such as "1200" or "500 BCE".</div>}
            <div className="max-h-[230px] overflow-y-auto pb-1">
              {filtered.length === 0 && <div className="px-3 py-2 text-ink-3">{events.length ? 'No events match these filters.' : 'Nothing has happened yet. Press ▶ to start time.'}</div>}
              {filtered.map((e) => <EventLine key={e.id} e={e} onClick={() => { selectEvent(e); if (e.year < year) void client.showYear(e.year); }} />)}
            </div>
            <div className="px-3 pb-1.5 text-[10.5px] text-ink-3">{filtered.length >= 600 ? 'Showing the latest 600 matches. ' : ''}Clicking an event shows the map as it was then.</div>
          </div>
        )}
        <div className="flex items-center gap-2 px-3 pt-1.5">
          <button className="btn btn-ghost px-1.5" onClick={() => (playing ? client.stopHistory() : client.playHistory())}
            title={playing ? 'Stop the history playback' : 'Play the history of borders from the start of the record to now'}>{playing ? '❚❚' : '⏵'}</button>
          <span className={`tnum text-[12px] font-semibold ${playback ? 'text-accent' : ''}`}>{fmtYear(shown)}</span>
          {playback ? (
            <>
              <span className="text-[11.5px] text-ink-2 truncate">Historical borders. Simulation paused.</span>
              <span className="flex-1" />
              <button className="btn btn-primary py-0.5" onClick={() => client.endPlayback()}>Back to present</button>
            </>
          ) : (
            <span className="truncate text-[12px] text-ink-2 flex-1">{latest ? latest.title : 'Drag along the timeline to see the map in an earlier year.'}</span>
          )}
          <button className="flex items-center gap-1.5 px-1.5 py-0.5 rounded hover:bg-panel-2" onClick={() => setOpen(!open)} aria-expanded={open}>
            <span className="label">Events</span>
            <span className={`text-ink-3 text-[10px] transition-transform ${open ? 'rotate-90' : '-rotate-90'}`}>▶</span>
          </button>
        </div>
        <div className="px-4 pb-2 pt-1">
          <div ref={axisRef} className="relative h-6 cursor-ew-resize" title="Drag to see the borders in an earlier year"
            onPointerDown={(e) => { dragging.current = true; (e.target as HTMLElement).setPointerCapture(e.pointerId); scrub(e.clientX); }}
            onPointerMove={(e) => { if (dragging.current) scrub(e.clientX); }}
            onPointerUp={() => { dragging.current = false; }}>
            <div className="absolute left-0 right-0 top-[9px] h-[3px] rounded-full bg-panel-2" />
            {playback && <div className="absolute left-0 top-[9px] h-[3px] rounded-full bg-accent/60" style={{ width: `${pos(playback.year) * 100}%` }} />}
            {markers.map((e) => (
              <span key={e.id} className="absolute top-[5px] w-[2px] h-[11px] rounded-full pointer-events-none" style={{ left: `${pos(e.year) * 100}%`, background: CATEGORY_COLORS[e.category], opacity: 0.75 }} />
            ))}
            <span className="absolute top-[3px] w-[14px] h-[14px] -ml-[7px] rounded-full border-2 border-panel bg-accent shadow pointer-events-none" style={{ left: `${pos(shown) * 100}%` }} />
          </div>
          <div className="relative h-3 text-[9.5px] text-ink-3 tnum">
            <span className="absolute left-0">{fmtYear(startYear)}</span>
            {ticks.map((t) => <span key={t} className="absolute -translate-x-1/2" style={{ left: `${pos(t) * 100}%` }}>{fmtYear(t)}</span>)}
            <span className="absolute right-0">{fmtYear(year)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
