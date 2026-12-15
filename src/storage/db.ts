import { openDB, type IDBPDatabase } from 'idb';

/**
 * Persistent storage in IndexedDB. Two stores:
 *  - `saves`: full serialised simulation states (typed arrays stored natively by structured clone)
 *  - `meta`:  lightweight save descriptors for listing without loading the full blob
 * An `autosave` slot per world keeps progress across refreshes.
 */
export interface SaveMeta {
  id: string;
  worldId: string;
  name: string;
  worldName: string;
  seed: string;
  scenario: string;
  year: number;
  createdAt: number;
  updatedAt: number;
  civCount: number;
  population: number;
  autosave: boolean;
  thumbnail?: string; // data URL
}

let dbp: Promise<IDBPDatabase> | null = null;
function db() {
  if (!dbp) {
    dbp = openDB('civilisation', 1, {
      upgrade(d) {
        d.createObjectStore('saves');
        const m = d.createObjectStore('meta', { keyPath: 'id' });
        m.createIndex('updatedAt', 'updatedAt');
      },
    });
  }
  return dbp;
}

export async function putSave(meta: SaveMeta, blob: unknown) {
  const d = await db();
  const tx = d.transaction(['saves', 'meta'], 'readwrite');
  await tx.objectStore('saves').put(blob, meta.id);
  await tx.objectStore('meta').put(meta);
  await tx.done;
}
export async function listSaves(): Promise<SaveMeta[]> {
  const d = await db();
  const all = (await d.getAll('meta')) as SaveMeta[];
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}
export async function getSave(id: string): Promise<unknown> {
  return (await db()).get('saves', id);
}
export async function deleteSave(id: string) {
  const d = await db();
  const tx = d.transaction(['saves', 'meta'], 'readwrite');
  await tx.objectStore('saves').delete(id);
  await tx.objectStore('meta').delete(id);
  await tx.done;
}
export async function getPref<T>(key: string, fallback: T): Promise<T> {
  try { const v = localStorage.getItem('civ:' + key); return v == null ? fallback : (JSON.parse(v) as T); } catch { return fallback; }
}
export function setPref(key: string, v: unknown) { try { localStorage.setItem('civ:' + key, JSON.stringify(v)); } catch { /* ignore */ } }
