import type { FromWorker, ToWorker } from '../sim/protocol';
import type { World, WorldSettings } from '../sim/types';
import { Store } from './store';
import { putSave, getSave, listSaves, type SaveMeta } from '../storage/db';
import { encodeJSON, decodeJSON, compress, decompress } from '../storage/serialize';

export type LayerId = 'political' | 'physical' | 'population' | 'resources' | 'economy' | 'technology' | 'religion' | 'trade' | 'military' | 'climate';

export interface AppState {
  status: 'idle' | 'generating' | 'ready';
  progress: string;
  error: string | null;
  world: World | null;
  terrain: { data: Uint8ClampedArray; width: number; height: number } | null;
  worldId: string | null;
  year: number;
  layer: LayerId;
  climateMode: 'temperature' | 'rainfall';
  hoverTile: number;
  selectedProvince: number;
  theme: 'dark' | 'light';
  leftOpen: boolean;
  rightOpen: boolean;
  dialog: null | 'new' | 'saves' | 'settings';
  toast: string | null;
}

/** Bridge between the UI thread and the simulation worker. */
export class SimClient {
  worker: Worker;
  store = new Store<AppState>({
    status: 'idle', progress: '', error: null, world: null, terrain: null, worldId: null, year: 0,
    layer: 'physical', climateMode: 'temperature', hoverTile: -1, selectedProvince: -1,
    theme: (localStorage.getItem('civ:theme') as 'dark' | 'light') || 'dark', leftOpen: true, rightOpen: true, dialog: null, toast: null,
  });
  private reqId = 0;
  private pending = new Map<number, (m: any) => void>();
  currentSaveId: string | null = null;
  currentName = '';

  constructor() {
    this.worker = new Worker(new URL('../sim/worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (ev: MessageEvent<FromWorker>) => this.onMessage(ev.data);
  }
  private send(m: ToWorker) { this.worker.postMessage(m); }

  private onMessage(m: FromWorker) {
    switch (m.type) {
      case 'ready':
        if (m.fresh) setTimeout(() => this.autosave(), 50);
        this.store.set({ status: 'ready', world: m.world, terrain: m.terrain, worldId: m.worldId, year: m.year, progress: '', selectedProvince: -1 });
        break;
      case 'progress':
        this.store.set({ progress: m.label });
        break;
      case 'error':
        console.error(m.message);
        this.store.set({ error: m.message, status: this.store.get().world ? 'ready' : 'idle' });
        break;
      case 'saved': {
        const cb = this.pending.get(m.reqId);
        this.pending.delete(m.reqId);
        cb?.(m);
        break;
      }
    }
  }

  newWorld(settings: WorldSettings) {
    this.store.set({ status: 'generating', progress: 'Generating world…', error: null });
    this.currentSaveId = null;
    this.currentName = settings.name;
    this.send({ type: 'new', settings });
  }

  private requestState(): Promise<{ state: any; meta: { year: number; population: number; civCount: number } }> {
    const id = ++this.reqId;
    return new Promise((res) => { this.pending.set(id, res); this.send({ type: 'save', reqId: id }); });
  }

  async save(name: string, opts: { autosave?: boolean; asNew?: boolean } = {}): Promise<SaveMeta> {
    const { state, meta } = await this.requestState();
    const now = Date.now();
    const id = opts.autosave ? `auto:${state.worldId}` : (!opts.asNew && this.currentSaveId && !this.currentSaveId.startsWith('auto:') ? this.currentSaveId : `save:${now.toString(36)}`);
    const sm: SaveMeta = {
      id, worldId: state.worldId, name, worldName: state.world.settings.name, seed: state.world.settings.seed, scenario: state.world.settings.scenario,
      year: meta.year, createdAt: now, updatedAt: now, civCount: meta.civCount, population: meta.population, autosave: !!opts.autosave,
    };
    await putSave(sm, state);
    if (!opts.autosave) this.currentSaveId = id;
    return sm;
  }

  /** Autosave slot (one per world) so progress survives refreshes. */
  async autosave() {
    if (!this.store.get().world) return;
    try { await this.save(this.currentName || this.store.get().world!.settings.name, { autosave: true }); } catch (e) { console.warn('autosave failed', e); }
  }

  async resumeLatest(): Promise<boolean> {
    try {
      const saves = await listSaves();
      if (!saves.length) return false;
      const latest = saves[0];
      this.currentName = latest.name;
      await this.load(latest.id);
      if (latest.autosave) this.currentSaveId = null;
      return true;
    } catch { return false; }
  }

  async load(id: string) {
    const blob = await getSave(id);
    if (!blob) throw new Error('Save not found');
    this.store.set({ status: 'generating', progress: 'Loading world…' });
    this.currentSaveId = id;
    this.send({ type: 'load', state: blob });
  }

  async exportFile(): Promise<{ blob: Blob; filename: string }> {
    const { state } = await this.requestState();
    const blob = await compress(encodeJSON(state));
    const safe = (state.world.settings.name || 'world').replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    return { blob, filename: `${safe}-y${state.year}.civ.gz` };
  }

  async importFile(file: File) {
    const text = await decompress(file);
    const state = decodeJSON<any>(text);
    if (!state?.world?.elevation) throw new Error('Not a CIVILISATION save file');
    this.store.set({ status: 'generating', progress: 'Importing world…' });
    this.currentSaveId = null;
    this.send({ type: 'load', state });
  }
}

export const client = new SimClient();
