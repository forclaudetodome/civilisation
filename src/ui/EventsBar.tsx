import { useState } from 'react';
import { client } from './client';
import { useStore } from './store';
import { fmtYear } from './components';
import type { SimEvent } from '../sim/state';

export const CATEGORY_COLORS: Record<string, string> = {
  civ: '#d8b46a', population: '#79c08a', politics: '#c58fd6', war: '#e0705f', diplomacy: '#6fb2d6', tech: '#8ab4f8',
  economy: '#e6c34a', culture: '#d68fb0', disaster: '#e09a5f', intervention: '#f2f2ee',
};

export function EventLine({ e, onClick, wrap }: { e: SimEvent; onClick?: () => void; wrap?: boolean }) {
  if (wrap) return (
    <button className="w-full text-left flex gap-2 items-start px-3 py-1.5 hover:bg-panel-2/60" onClick={onClick}>
      <span className="w-1.5 h-1.5 rounded-full shrink-0 mt-[6px]" style={{ background: CATEGORY_COLORS[e.category] }} />
      <span className="min-w-0">
        <span className="tnum text-ink-3 text-[11px] mr-1.5">{fmtYear(e.year)}</span>
        <span className={e.importance >= 3 ? 'font-semibold' : ''}>{e.title}</span>
        <span className="block text-ink-2 text-[11.5px] leading-snug">{e.text}</span>
      </span>
    </button>
  );
  return (
    <button className="w-full text-left flex gap-2 items-baseline px-3 py-1 hover:bg-panel-2/60" onClick={onClick}>
      <span className="tnum text-ink-3 text-[11px] w-[78px] shrink-0 text-right">{fmtYear(e.year)}</span>
      <span className="w-1.5 h-1.5 rounded-full shrink-0 translate-y-[-1px]" style={{ background: CATEGORY_COLORS[e.category] }} />
      <span className={`truncate ${e.importance >= 3 ? 'font-semibold' : e.importance === 1 ? 'text-ink-2' : ''}`}>{e.title}</span>
      <span className="text-ink-3 truncate hidden xl:inline">{e.text}</span>
    </button>
  );
}

export function selectEvent(e: SimEvent) {
  if (e.province >= 0) { client.focusProvince(e.province, 9); client.store.set({ selectedProvince: e.province, rightOpen: true }); }
  if (e.civs.length) client.store.set({ selectedCiv: e.civs[0], rightOpen: true });
}

export function EventsBar() {
  const events = useStore(client.store, (s) => s.recentEvents);
  const [open, setOpen] = useState(false);
  const latest = events[0];
  return (
    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-[min(760px,calc(100%-640px))] min-w-[420px]">
      <div className="panel rounded-xl overflow-hidden shadow-xl">
        <button className="w-full flex items-center gap-2 px-3 py-1.5 border-b border-line" onClick={() => setOpen(!open)}>
          <span className="label">Recent events</span>
          {!open && latest && <span className="truncate text-[12px] text-ink-2">{fmtYear(latest.year)} · {latest.title}</span>}
          <span className="flex-1" />
          <span className={`text-ink-3 text-[10px] transition-transform ${open ? 'rotate-90' : '-rotate-90'}`}>▶</span>
        </button>
        {open && (
          <div className="max-h-[220px] overflow-y-auto py-1 fade-in">
            {events.length === 0 && <div className="px-3 py-2 text-ink-3">Nothing has happened yet. Press ▶ to start time.</div>}
            {events.map((e) => <EventLine key={e.id} e={e} onClick={() => selectEvent(e)} />)}
          </div>
        )}
      </div>
    </div>
  );
}

export function Notifications() {
  const notes = useStore(client.store, (s) => s.notifications);
  if (!notes.length) return null;
  return (
    <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex flex-col gap-1.5 w-[400px]">
      {notes.slice(0, 2).map((n) => (
        <div key={n.id} className="panel rounded-lg px-3 py-2 shadow-xl fade-in flex gap-3 items-start">
          <span className="w-1 self-stretch rounded" style={{ background: CATEGORY_COLORS[n.category] }} />
          <button className="flex-1 text-left" onClick={() => { selectEvent(n); client.dismissNotification(n.id); }}>
            <div className="text-[11px] text-ink-3 tnum">{fmtYear(n.year)}</div>
            <div className="font-semibold">{n.title}</div>
            <div className="text-[12px] text-ink-2 line-clamp-2">{n.text}</div>
          </button>
          <button className="text-ink-3 hover:text-ink" onClick={() => client.dismissNotification(n.id)}>✕</button>
        </div>
      ))}
    </div>
  );
}
