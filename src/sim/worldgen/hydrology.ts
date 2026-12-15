import { MinHeap, neighbors8 } from '../grid';
import { hashFloat } from '../rng';

/**
 * Priority-flood drainage (Barnes et al. 2014): every land tile is given a downstream
 * neighbour so water always reaches the sea; closed depressions in wet climates become lakes.
 * Flow accumulation then gives river discharge.
 */
export function generateHydrology(W: number, H: number, elevation: Float32Array, rainfall: Float32Array, temperature: Float32Array) {
  const N = W * H;
  const filled = new Float32Array(N);
  const flowDir = new Int32Array(N).fill(-1);
  const visited = new Uint8Array(N);
  const order = new Int32Array(N);
  let on = 0;
  const heap = new MinHeap(N);
  const nb = new Int32Array(8);
  for (let i = 0; i < N; i++) {
    if (elevation[i] < 0) {
      visited[i] = 1; filled[i] = elevation[i];
      // seed with ocean tiles touching land
      const c = neighbors8(i, W, H, nb);
      for (let k = 0; k < c; k++) if (elevation[nb[k]] >= 0) { heap.push(i, elevation[i]); break; }
    }
  }
  const eps = 1e-5;
  while (heap.size > 0) {
    const c = heap.pop();
    if (elevation[c] >= 0) order[on++] = c;
    const n = neighbors8(c, W, H, nb);
    for (let k = 0; k < n; k++) {
      const j = nb[k];
      if (visited[j]) continue;
      visited[j] = 1;
      filled[j] = Math.max(elevation[j], filled[c] + eps);
      flowDir[j] = c;
      // jitter the queue order on flats so drainage paths meander instead of running dead straight
      heap.push(j, filled[j] + hashFloat(j, 991) * 0.004);
    }
  }
  // lakes: depressions deeper than a threshold in climates wet enough to fill them
  const lake = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    if (elevation[i] >= 0 && filled[i] - elevation[i] > 0.018 && rainfall[i] > 380 && temperature[i] > -8) lake[i] = 1;
  }
  // flow accumulation from high to low
  const flow = new Float32Array(N);
  for (let k = on - 1; k >= 0; k--) {
    const i = order[k];
    const evapLoss = Math.max(0, temperature[i]) * 12;
    flow[i] += Math.max(0, rainfall[i] - 150 - evapLoss) / 1000;
    const d = flowDir[i];
    if (d >= 0 && elevation[d] >= 0) flow[d] += flow[i];
  }
  return { flow, flowDir, lake };
}
