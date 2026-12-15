import type { World, WorldSettings } from './types';

export type ToWorker =
  | { type: 'new'; settings: WorldSettings }
  | { type: 'load'; state: unknown }
  | { type: 'save'; reqId: number };

export type FromWorker =
  | { type: 'ready'; world: World; terrain: { data: Uint8ClampedArray; width: number; height: number }; worldId: string; year: number; fresh: boolean }
  | { type: 'saved'; reqId: number; state: unknown; meta: { year: number; population: number; civCount: number } }
  | { type: 'progress'; label: string }
  | { type: 'error'; message: string };
