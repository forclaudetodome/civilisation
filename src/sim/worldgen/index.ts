import { WORLD_DIMS, type World, type WorldSettings } from '../types';
import { hashString } from '../rng';
import { generateHeightmap } from './heightmap';
import { generateClimate } from './climate';
import { generateHydrology } from './hydrology';
import { computeBiomesAndFertility } from './biomes';
import { generateResources } from './resources';
import { generateProvinces } from './provinces';

export const DEFAULT_SETTINGS: WorldSettings = {
  name: 'New World',
  seed: 'amber-river-1024',
  size: 'medium',
  continents: 4,
  oceanCoverage: 0.64,
  temperature: 0,
  moisture: 0,
  resourceAbundance: 1,
  fertility: 1,
  scenario: 'dawn',
  initialPopulations: 6,
  startingCivs: 8,
  startEra: 4,
  populationScale: 1,
};

/** Full procedural world generation pipeline. Deterministic in (settings, seed). */
export function generateWorld(settings: WorldSettings): World {
  const [W, H] = WORLD_DIMS[settings.size];
  const seedNum = hashString(settings.seed);
  const { elevation, tectonic, volcanic } = generateHeightmap(W, H, seedNum, settings);
  const { temperature, rainfall } = generateClimate(W, H, seedNum, elevation, settings);
  const { flow, flowDir, lake } = generateHydrology(W, H, elevation, rainfall, temperature);
  const { biome, fertility } = computeBiomesAndFertility(W, H, seedNum, elevation, temperature, rainfall, flow, lake, settings.fertility);
  const { resource, resourceAmt } = generateResources(W, H, seedNum, elevation, biome, temperature, rainfall, tectonic, settings.resourceAbundance);
  const base = { settings, seedNum, W, H, elevation, temperature, rainfall, biome, flow, flowDir, fertility, resource, resourceAmt, tectonic, volcanic };
  const prov = generateProvinces(base);
  return { ...base, ...prov };
}
