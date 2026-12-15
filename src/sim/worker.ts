/// <reference lib="webworker" />
import { SPEED_YEARS_PER_SEC, type FromWorker, type Speed, type ToWorker, type ViewUpdate } from './protocol';
import type { SimEvent, SimState } from './state';
import { createScenario } from './scenario';
import { stepYear } from './engine';
import { renderTerrain } from '../render/terrainImage';

let state: SimState | null = null;
let speed: Speed = 0;
let advanceLeft = 0;
let pending: SimEvent[] = [];
let lastCultureCount = -1;
let lastReligionCount = -1;
let lastNamesKey = '';
let yearAcc = 0;
let lastTick = 0;
let lastPost = 0;
let dirty = true;
let autoPause = false;
let autoPausedOn: SimEvent | undefined;
const post = (m: FromWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

function sendReady(fresh: boolean) {
  if (!state) return;
  const terrain = renderTerrain(state.world);
  post({ type: 'ready', world: state.world, terrain, worldId: state.worldId, year: state.year, startYear: state.startYear, fresh }, [terrain.data.buffer]);
  lastCultureCount = -1; lastReligionCount = -1; lastNamesKey = ''; pending = [];
  postView();
}

function postView() {
  if (!state) return;
  const s = state, pr = s.prov;
  const view: ViewUpdate = {
    year: s.year,
    owner: pr.owner.slice(),
    pop: Float32Array.from(pr.pop),
    farming: pr.farming.slice(), urban: pr.urban.slice(), culture: pr.culture.slice(), foodPC: pr.foodPC.slice(),
    religion: pr.religion.slice(), gdp: pr.gdp.slice(),
    civs: s.civs.map(({ series: _s, events: _e, ...rest }) => rest),
    events: pending,
    speed,
    autoPaused: autoPausedOn,
  };
  autoPausedOn = undefined;
  if (s.cultures.length !== lastCultureCount) {
    lastCultureCount = s.cultures.length;
    view.cultures = s.cultures.map((c) => ({ id: c.id, name: c.name, color: c.color, parent: c.parent }));
  }
  if (s.religions.length !== lastReligionCount) {
    lastReligionCount = s.religions.length;
    view.religions = s.religions.map((r) => ({ ...r }));
  }
  const key = s.cityNames.filter(Boolean).length + ':' + s.year;
  if (key.split(':')[0] !== lastNamesKey.split(':')[0]) { view.cityNames = s.cityNames.slice(); }
  lastNamesKey = key;
  pending = [];
  post({ type: 'view', view }, [view.owner.buffer, view.pop.buffer, view.farming.buffer, view.urban.buffer, view.culture.buffer, view.foodPC.buffer, view.religion.buffer, view.gdp.buffer]);
  lastPost = performance.now();
  dirty = false;
}

function runYears(n: number, budgetMs: number): number {
  const t0 = performance.now();
  let done = 0;
  while (done < n && state) {
    const ev = stepYear(state);
    if (ev.length) pending.push(...ev);
    done++; dirty = true;
    const major = autoPause ? ev.find((e) => e.importance >= 3) : undefined;
    if (major) { speed = 0; advanceLeft = 0; autoPausedOn = major; return 1e9; }
    if (performance.now() - t0 > budgetMs) break;
  }
  return done;
}

function tick() {
  const now = performance.now();
  const dt = Math.min(0.25, (now - lastTick) / 1000);
  lastTick = now;
  if (state) {
    if (advanceLeft > 0) {
      advanceLeft = Math.max(0, advanceLeft - runYears(advanceLeft, 40));
    } else if (speed > 0) {
      const ys = SPEED_YEARS_PER_SEC[speed];
      if (ys === Infinity) runYears(1e9, 45);
      else {
        yearAcc += ys * dt;
        const whole = Math.floor(yearAcc);
        if (whole > 0) { const d = runYears(whole, 45); yearAcc = d >= 1e9 ? 0 : yearAcc - d; if (yearAcc > ys) yearAcc = 0; }
      }
    }
    if (dirty && now - lastPost > (speed === 4 || advanceLeft > 0 ? 90 : 40)) postView();
  }
  setTimeout(tick, 16);
}
lastTick = performance.now();
tick();

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const msg = ev.data;
  try {
    switch (msg.type) {
      case 'new':
        post({ type: 'progress', label: 'Shaping continents…' });
        speed = 0; advanceLeft = 0;
        state = createScenario(msg.settings);
        sendReady(true);
        break;
      case 'load':
        speed = 0; advanceLeft = 0;
        state = msg.state as SimState;
        sendReady(false);
        break;
      case 'save': {
        if (!state) return;
        const pop = state.prov.pop.reduce((a, b) => a + b, 0);
        post({ type: 'saved', reqId: msg.reqId, state, meta: { year: state.year, population: pop, civCount: state.civs.filter((c) => c.alive).length } });
        break;
      }
      case 'speed':
        speed = msg.speed; yearAcc = 0; dirty = true;
        break;
      case 'autopause':
        autoPause = msg.enabled;
        break;
      case 'advance':
        advanceLeft += msg.years; dirty = true;
        break;
      case 'query': {
        if (!state) return;
        const q = msg.q;
        let data: unknown = null;
        if (q.kind === 'civ') data = state.civs[q.id] ? { ...state.civs[q.id], eventList: state.civs[q.id].events.map((id) => state!.events.find((e) => e.id === id)).filter(Boolean) } : null;
        else if (q.kind === 'events') data = state.events;
        else if (q.kind === 'series') data = state.series;
        else if (q.kind === 'snapshot') {
          let best = state.ownerSnapshots[0];
          for (const sn of state.ownerSnapshots) if (sn.year <= q.year) best = sn;
          data = best ? { year: best.year, owner: best.owner.slice() } : null;
        }
        post({ type: 'result', reqId: msg.reqId, data });
        break;
      }
    }
  } catch (e) {
    post({ type: 'error', message: e instanceof Error ? e.stack ?? e.message : String(e) });
  }
};
