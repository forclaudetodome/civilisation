/// <reference lib="webworker" />
import type { ToWorker, FromWorker } from './protocol';
import { createSimState, type SimState } from './state';
import { renderTerrain } from '../render/terrainImage';

let state: SimState | null = null;
const post = (m: FromWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

function sendReady(fresh: boolean) {
  if (!state) return;
  const terrain = renderTerrain(state.world);
  post({ type: 'ready', world: state.world, terrain, worldId: state.worldId, year: state.year, fresh }, [terrain.data.buffer]);
}

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const msg = ev.data;
  try {
    switch (msg.type) {
      case 'new':
        post({ type: 'progress', label: 'Shaping continents…' });
        state = createSimState(msg.settings);
        sendReady(true);
        break;
      case 'load':
        state = msg.state as SimState;
        sendReady(false);
        break;
      case 'save':
        if (!state) return;
        post({ type: 'saved', reqId: msg.reqId, state, meta: { year: state.year, population: 0, civCount: 0 } });
        break;
    }
  } catch (e) {
    post({ type: 'error', message: e instanceof Error ? e.stack ?? e.message : String(e) });
  }
};
