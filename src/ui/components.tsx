import { useState, type ReactNode } from 'react';

export function Section({ title, children, defaultOpen = true, right }: { title: string; children: ReactNode; defaultOpen?: boolean; right?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-line">
      <button className="w-full flex items-center justify-between px-3 py-2 hover:bg-panel-2/60" onClick={() => setOpen(!open)}>
        <span className="label">{title}</span>
        <span className="flex items-center gap-2">{right}<span className={`text-ink-3 text-[10px] transition-transform ${open ? 'rotate-90' : ''}`}>▶</span></span>
      </button>
      {open && <div className="px-3 pb-3 fade-in">{children}</div>}
    </div>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'good' | 'bad' | 'neutral' }) {
  const color = tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-danger' : 'text-ink';
  return (
    <div className="min-w-0">
      <div className="text-[10.5px] text-ink-3 truncate">{label}</div>
      <div className={`tnum font-semibold text-[13.5px] ${color} truncate`}>{value}</div>
      {sub != null && <div className="text-[10.5px] text-ink-3 tnum truncate">{sub}</div>}
    </div>
  );
}

export function Row({ label, value, hint }: { label: ReactNode; value: ReactNode; hint?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-[3px]" title={hint}>
      <span className="text-ink-2 truncate">{label}</span>
      <span className="tnum font-medium text-right">{value}</span>
    </div>
  );
}

export function Bar({ value, color = 'var(--c-accent)', height = 5 }: { value: number; color?: string; height?: number }) {
  return (
    <div className="w-full rounded-full bg-panel-2 overflow-hidden" style={{ height }}>
      <div className="h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: color }} />
    </div>
  );
}

export function Slider({ label, value, min, max, step = 0.01, onChange, format, hint }: {
  label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; format?: (v: number) => string; hint?: string;
}) {
  return (
    <label className="block py-1" title={hint}>
      <div className="flex justify-between text-[12px]"><span className="text-ink-2">{label}</span><span className="tnum text-ink">{format ? format(value) : value}</span></div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export function Modal({ title, onClose, children, width = 640 }: { title: string; onClose: () => void; children: ReactNode; width?: number }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px]" onMouseDown={onClose}>
      <div className="panel rounded-xl shadow-2xl fade-in max-h-[90vh] flex flex-col" style={{ width }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3 border-b border-line">
          <h2 className="font-display text-[22px] font-semibold tracking-wide">{title}</h2>
          <button className="btn btn-ghost text-ink-3" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex rounded-md border border-line overflow-hidden">
      {options.map((o) => (
        <button key={o.id} className={`px-2.5 py-1 text-[12px] ${o.id === value ? 'bg-accent text-[#17130c] font-semibold' : 'hover:bg-panel-2'}`} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}

export const fmtInt = (n: number) => Math.round(n).toLocaleString('en-GB');
export function fmtBig(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e12) return (n / 1e12).toFixed(2) + 'T';
  if (a >= 1e9) return (n / 1e9).toFixed(a >= 1e10 ? 1 : 2) + 'B';
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M';
  if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'k';
  return Math.round(n).toString();
}
export const fmtPct = (n: number, d = 0) => `${(n * 100).toFixed(d)}%`;
export function fmtYear(y: number): string {
  const r = Math.round(y);
  return r < 0 ? `${(-r).toLocaleString('en-GB')} BCE` : `${r} CE`;
}
