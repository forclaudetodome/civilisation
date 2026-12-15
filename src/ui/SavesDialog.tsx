import { useEffect, useRef, useState } from 'react';
import { Modal, fmtYear, fmtBig } from './components';
import { listSaves, deleteSave, type SaveMeta } from '../storage/db';
import { client } from './client';

export function SavesDialog({ onClose }: { onClose: () => void }) {
  const [saves, setSaves] = useState<SaveMeta[]>([]);
  const [name, setName] = useState(client.currentName || 'My world');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const hasWorld = !!client.store.get().world;
  const refresh = () => listSaves().then(setSaves);
  useEffect(() => { refresh(); }, []);

  const doSave = async (asNew: boolean) => {
    setBusy(true);
    try { await client.save(name, { asNew }); client.currentName = name; await refresh(); setMsg('Saved.'); } catch (e) { setMsg(String(e)); }
    setBusy(false);
  };
  const doExport = async () => {
    setBusy(true);
    const { blob, filename } = await client.exportFile();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    setBusy(false);
  };
  const doImport = async (f: File) => {
    try { await client.importFile(f); onClose(); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <Modal title="Worlds & saves" onClose={onClose} width={720}>
      <div className="p-5 space-y-4">
        {hasWorld && (
          <div className="flex gap-2 items-end">
            <label className="flex-1"><span className="label">Save current world as</span>
              <input className="input mt-1" value={name} onChange={(e) => setName(e.target.value)} /></label>
            <button className="btn btn-primary" disabled={busy} onClick={() => doSave(false)}>Save</button>
            <button className="btn" disabled={busy} onClick={() => doSave(true)} title="Keep the existing save and create a new one">Save as new</button>
            <button className="btn" disabled={busy} onClick={doExport} title="Download a portable save file">Export file</button>
          </div>
        )}
        <div className="flex items-center justify-between">
          <span className="label">Saved worlds</span>
          <button className="btn" onClick={() => fileRef.current?.click()}>Import file…</button>
          <input ref={fileRef} type="file" accept=".gz,.json,.civ" className="hidden" onChange={(e) => e.target.files?.[0] && doImport(e.target.files[0])} />
        </div>
        {msg && <div className="text-[12px] text-accent">{msg}</div>}
        <div className="border border-line rounded-lg divide-y divide-[var(--c-line)] max-h-[50vh] overflow-y-auto">
          {saves.length === 0 && <div className="p-6 text-center text-ink-3">No saved worlds yet.</div>}
          {saves.map((s) => (
            <div key={s.id} className="flex items-center gap-3 px-3 py-2 hover:bg-panel-2/50">
              <div className="flex-1 min-w-0">
                <div className="font-medium truncate">{s.name}{s.autosave && <span className="ml-2 text-[10px] label text-accent-2">autosave</span>}</div>
                <div className="text-[11px] text-ink-3 truncate">{s.worldName} · seed <span className="font-mono">{s.seed}</span> · {fmtYear(s.year)}{s.population ? ` · ${fmtBig(s.population)} people · ${s.civCount} civilisations` : ''}</div>
              </div>
              <div className="text-[11px] text-ink-3 tnum">{new Date(s.updatedAt).toLocaleString()}</div>
              <button className="btn" onClick={async () => { try { await client.load(s.id); client.currentName = s.name; onClose(); } catch (e) { client.store.set({ error: e instanceof Error ? e.message : String(e) }); onClose(); } }}>Load</button>
              <button className="btn btn-ghost text-danger" onClick={async () => { if (confirmDelete(s.name)) { await deleteSave(s.id); refresh(); } }}>Delete</button>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

function confirmDelete(name: string) { return window.confirm(`Delete “${name}”? This cannot be undone.`); }
