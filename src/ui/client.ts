import type { FromWorker, ToWorker, ViewUpdate, Speed, Query, CivSummary } from '../sim/protocol';
import type { Epidemic, InterventionRecord, Religion, SimEvent, TradeLink, War } from '../sim/state';
import type { Intervention } from '../sim/interventions';
import type { InterveneResult, Snapshot } from '../sim/protocol';
import { SAVE_FORMAT_VERSION } from '../config';
import { migrateState } from '../sim/migrate';
import type { World, WorldSettings } from '../sim/types';
import { Store } from './store';
import { putSave, getSave, listSaves, type SaveMeta } from '../storage/db';
import { encodeJSON, decodeJSON, compress, decompress } from '../storage/serialize';

export type LayerId = 'political' | 'physical' | 'population' | 'resources' | 'economy' | 'technology' | 'religion' | 'trade' | 'military' | 'nuclear' | 'climate';

export interface AppState {
  status: 'idle' | 'generating' | 'ready';
  progress: string;
  error: string | null;
  world: World | null;
  terrain: { data: Uint8ClampedArray; width: number; height: number } | null;
  worldId: string | null;
  year: number;
  layer: LayerId;
  climateMode: 'temperature' | 'rainfall' | 'warming' | 'environment';
  cultureMode: 'culture' | 'religion';
  hoverTile: number;
  selectedProvince: number;
  theme: 'dark' | 'light';
  leftOpen: boolean;
  rightOpen: boolean;
  dialog: null | 'new' | 'saves' | 'settings';
  toast: string | null;
  startYear: number;
  view: ViewUpdate | null;
  civs: CivSummary[];
  cultures: { id: number; name: string; color: string; parent: number }[];
  religions: Religion[];
  wars: War[];
  tradeLinks: TradeLink[];
  epidemics: Epidemic[];
  interventions: InterventionRecord[];
  overseerOpen: boolean;
  /** Historical map playback: borders as they were in a past year (null = the present). */
  playback: Snapshot | null;
  statsOpen: boolean;
  historyPlaying: boolean;
  geoVersion: number;
  cityNames: string[];
  recentEvents: SimEvent[];
  notifications: SimEvent[];
  speed: Speed;
  autoPause: boolean;
  selectedCiv: number;
  focus: { x: number; y: number; zoom?: number; nonce: number } | null;
}

function checkVersion(state: any) {
  if ((state?.version ?? 0) < SAVE_FORMAT_VERSION)
    throw new Error(`This save was made by an older version of the simulation (format ${state?.version ?? 0}, current ${SAVE_FORMAT_VERSION}) and can't be resumed. Its world can be regenerated from seed "${state?.world?.settings?.seed}".`);
}

/** Bridge between the UI thread and the simulation worker. */
export class SimClient {
  worker: Worker;
  store = new Store<AppState>({
    status: 'idle', progress: '', error: null, world: null, terrain: null, worldId: null, year: 0,
    layer: 'political', climateMode: 'temperature', cultureMode: 'culture', hoverTile: -1, selectedProvince: -1,
    theme: (localStorage.getItem('civ:theme') as 'dark' | 'light') || 'dark', leftOpen: true, rightOpen: true, dialog: null, toast: null,
    startYear: 0, view: null, civs: [], cultures: [], cityNames: [], religions: [], wars: [], tradeLinks: [], epidemics: [], interventions: [], overseerOpen: false, playback: null, statsOpen: false, historyPlaying: false, geoVersion: 0, recentEvents: [], notifications: [], speed: 0,
    autoPause: localStorage.getItem('civ:autopause') === '1', selectedCiv: -1, focus: null,
  });
  private lastAutosave = Date.now();
  private reqId = 0;
  private pending = new Map<number, (m: any) => void>();
  currentSaveId: string | null = null;
  currentName = '';

  constructor() {
    this.worker = new Worker(new URL('../sim/worker.ts', import.meta.url), { type: 'module' });
    this.worker.onmessage = (ev: MessageEvent<FromWorker>) => this.onMessage(ev.data);
    this.send({ type: 'autopause', enabled: this.store.get().autoPause });
    // periodic autosave while the simulation is running
    setInterval(() => {
      const st = this.store.get();
      if (st.status === 'ready' && st.speed > 0 && Date.now() - this.lastAutosave > 60000) this.autosave();
    }, 5000);
    window.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') this.autosave(); });
  }
  private send(m: ToWorker) { this.worker.postMessage(m); }

  private onMessage(m: FromWorker) {
    switch (m.type) {
      case 'ready':
        if (m.fresh) setTimeout(() => this.autosave(), 50);
        this.store.set({ status: 'ready', world: m.world, terrain: m.terrain, worldId: m.worldId, year: m.year, startYear: m.startYear, progress: '',
          selectedProvince: -1, selectedCiv: -1, recentEvents: [], notifications: [], speed: 0, cityNames: [], cultures: [], religions: [], wars: [], tradeLinks: [], epidemics: [], interventions: [], playback: null, layer: 'political' });
        break;
      case 'view': {
        const v = m.view;
        const st = this.store.get();
        const patch: Partial<AppState> = { view: v, year: v.year, civs: v.civs, speed: v.speed };
        if (v.cultures) patch.cultures = v.cultures;
        if (v.cityNames) patch.cityNames = v.cityNames;
        if (v.religions) patch.religions = v.religions;
        if (v.wars) patch.wars = v.wars;
        if (v.tradeLinks) patch.tradeLinks = v.tradeLinks;
        if (v.epidemics) patch.epidemics = v.epidemics;
        if (v.interventions) patch.interventions = v.interventions;
        if (v.events.length) {
          patch.recentEvents = [...v.events.slice().reverse(), ...st.recentEvents].slice(0, 300);
          const major = v.events.filter((e) => e.importance >= 3);
          if (major.length) patch.notifications = [...major.slice(-3).reverse(), ...st.notifications].slice(0, 4);
        }
        if (v.autoPaused) this.autosave();
        this.store.set(patch);
        break;
      }
      case 'result': {
        const cb = this.pending.get(m.reqId);
        this.pending.delete(m.reqId);
        cb?.(m.data);
        break;
      }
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

  setSpeed(speed: Speed) { if (speed > 0 && this.store.get().playback) this.endPlayback(); this.send({ type: 'speed', speed }); this.store.set({ speed }); if (speed === 0) this.autosave(); }
  advance(years: number) { if (this.store.get().playback) this.endPlayback(); this.send({ type: 'advance', years }); }
  setAutoPause(enabled: boolean) { this.send({ type: 'autopause', enabled }); localStorage.setItem('civ:autopause', enabled ? '1' : '0'); this.store.set({ autoPause: enabled }); }
  query<T>(q: Query): Promise<T> {
    const id = ++this.reqId;
    return new Promise((res) => { this.pending.set(id, res as (m: any) => void); this.send({ type: 'query', reqId: id, q }); });
  }
  /** Apply an overseer intervention; geography changes are patched into the UI's copy of the world. */
  async intervene(action: Intervention): Promise<InterveneResult> {
    const id = ++this.reqId;
    const res = await new Promise<InterveneResult>((r) => { this.pending.set(id, r as (m: any) => void); this.send({ type: 'intervene', reqId: id, action }); });
    const w = this.store.get().world;
    if (res.geo && w) {
      for (const g of res.geo.provinces) { const p = w.provinces[g.id]; p.arable = g.arable; p.livestock = g.livestock; p.deposits = g.deposits; }
      if (res.geo.tiles.length) { for (const [i, r, a] of res.geo.tiles) { w.resource[i] = r; w.resourceAmt[i] = a; } }
      this.store.set((s) => ({ geoVersion: s.geoVersion + 1 }));
    }
    this.store.set({ toast: res.message });
    return res;
  }
  private snapCache = new Map<number, Snapshot>();
  private snapWorld: string | null = null;
  private playTimer: ReturnType<typeof setInterval> | null = null;
  /** Show the borders as they were in a given year (snapped to the decade snapshot at or before it). */
  async showYear(year: number) {
    const st = this.store.get();
    if (!st.world) return;
    if (this.snapWorld !== st.worldId) { this.snapCache.clear(); this.snapWorld = st.worldId; }
    if (year >= st.year) { this.endPlayback(); return; }
    if (st.speed > 0) this.setSpeed(0);
    const key = Math.floor(year / 10) * 10;
    let snap = this.snapCache.get(key);
    if (!snap) {
      const r = await this.query<Snapshot | null>({ kind: 'snapshot', year });
      if (!r) return;
      snap = r; this.snapCache.set(key, snap);
    }
    this.store.set({ playback: snap });
  }
  endPlayback() { this.stopHistory(); this.store.set({ playback: null }); }
  /** Animate the borders from the current playback year (or the start) to the present, a decade per frame. */
  playHistory(yearsPerSecond = 80) {
    this.stopHistory();
    const st = this.store.get();
    let y = st.playback ? st.playback.year : st.startYear;
    if (y >= st.year - 10) y = st.startYear;
    const step = Math.max(10, Math.round(yearsPerSecond / 8));
    void this.showYear(y);
    this.playTimer = setInterval(() => {
      y += step;
      if (y >= this.store.get().year) { this.endPlayback(); return; }
      void this.showYear(y);
    }, 125);
    this.store.set({ historyPlaying: true });
  }
  stopHistory() { if (this.playTimer) { clearInterval(this.playTimer); this.playTimer = null; } this.store.set({ historyPlaying: false }); }

  focusProvince(p: number, zoom?: number) {
    const w = this.store.get().world; if (!w || p < 0) return;
    const g = w.provinces[p];
    this.store.set({ focus: { x: g.cx, y: g.cy, zoom, nonce: Math.random() } });
  }
  dismissNotification(id: number) { this.store.set((s) => ({ notifications: s.notifications.filter((n) => n.id !== id) })); }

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
    this.lastAutosave = Date.now();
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
    migrateState(blob);
    checkVersion(blob);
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
    migrateState(state);
    checkVersion(state);
    this.store.set({ status: 'generating', progress: 'Importing world…' });
    this.currentSaveId = null;
    this.send({ type: 'load', state });
  }
}

export const client = new SimClient();
