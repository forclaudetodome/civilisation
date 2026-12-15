import type { World, WorldSettings } from './types';
import { generateWorld } from './worldgen';
import { SAVE_FORMAT_VERSION } from '../config';

/** The complete, serialisable simulation state. */
export interface SimState {
  version: number;
  worldId: string;
  year: number;
  startYear: number;
  world: World;
}

export function createSimState(settings: WorldSettings): SimState {
  const world = generateWorld(settings);
  return { version: SAVE_FORMAT_VERSION, worldId: `${settings.seed}-${Date.now().toString(36)}`, year: 0, startYear: 0, world };
}
