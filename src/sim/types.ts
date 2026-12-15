/** Core data structures shared by the simulation engine, the worker and the UI. */

export type WorldSize = 'small' | 'medium' | 'large' | 'huge';
export const WORLD_DIMS: Record<WorldSize, [number, number]> = {
  small: [192, 96],
  medium: [256, 128],
  large: [352, 176],
  huge: [448, 224],
};

export type ScenarioId = 'untouched' | 'dawn' | 'ancient' | 'medieval' | 'industrial' | 'modern' | 'custom' | 'earth';

export interface WorldSettings {
  name: string;
  seed: string;
  size: WorldSize;
  continents: number;      // 1..8
  oceanCoverage: number;   // 0.3..0.85
  temperature: number;     // -1 (ice age) .. +1 (hothouse)
  moisture: number;        // -1 (arid) .. +1 (wet)
  resourceAbundance: number; // 0.4..2
  fertility: number;       // 0.5..1.5
  scenario: ScenarioId;
  /** Number of initial population groups (bands or farming cores). */
  initialPopulations: number;
  /** Number of starting civilisations (scenarios C-G). */
  startingCivs: number;
  /** Starting era index for custom scenario (0..11). */
  startEra: number;
  /** Multiplier on initial population sizes. */
  populationScale: number;
  /** Real Earth scenario: the historical start date (a year from EARTH_STARTS). */
  earthYear?: number;
}

export enum Biome {
  DeepOcean, Ocean, Coast, Lake, Ice, Tundra, Taiga, ColdDesert, Steppe, Grassland,
  TemperateForest, TemperateRainforest, Mediterranean, Desert, Savanna, TropicalForest,
  Rainforest, Wetland, Mountain, SnowPeak,
}
export const BIOME_COUNT = 20;

export enum Res {
  None = 0, Iron, Copper, Tin, Coal, Oil, Gas, Uranium, RareMinerals, Stone, Precious,
}
export const MINERALS: Res[] = [Res.Iron, Res.Copper, Res.Tin, Res.Coal, Res.Oil, Res.Gas, Res.Uranium, Res.RareMinerals, Res.Stone, Res.Precious];
export const RES_COUNT = 11;

/** Static-ish per-province geography (derived from tiles; refreshed if terrain is altered). */
export interface ProvinceGeo {
  id: number;
  tileStart: number;   // index into World.provinceTiles
  tileCount: number;
  cx: number; cy: number;      // centroid in tile coords (wrap-aware, x in [0,W))
  cityTile: number;            // best tile for the main settlement
  neighbors: number[];         // land-adjacent provinces
  borderLen: number[];         // shared edge length with each neighbor
  seaLinks: number[];          // provinces reachable by a short sea crossing
  seaDist: number[];           // crossing length (tiles of water)
  coastal: boolean;
  continent: number;
  lat: number;                 // -1 (north pole) .. 1 (south pole)
  arable: number;              // sum of tile fertility
  freshWater: number;          // 0..1 river/lake access
  riverFlow: number;           // max river flow
  temp: number;                // mean °C
  rain: number;                // mean mm/yr
  elev: number;                // mean land elevation 0..1
  rough: number;               // fraction hills/mountains
  forest: number;              // fraction forested
  desert: number;              // fraction desert/ice
  timber: number; livestock: number; fish: number;
  deposits: number[];          // RES_COUNT entries, deposit amounts
  quakeRisk: number; volcanoRisk: number; floodRisk: number; droughtRisk: number;
  /** Multiplier on carrying capacity (Real Earth worlds; absent = 1). */
  capMul?: number;
}

export interface World {
  settings: WorldSettings;
  seedNum: number;
  W: number; H: number;
  elevation: Float32Array;   // <0 water depth, >=0 land height (0..1)
  temperature: Float32Array; // °C, baseline climate
  rainfall: Float32Array;    // mm/yr
  biome: Uint8Array;
  flow: Float32Array;        // river discharge (accumulated rainfall)
  flowDir: Int32Array;       // downstream tile or -1
  fertility: Float32Array;   // 0..1
  resource: Uint8Array;      // Res
  resourceAmt: Float32Array; // remaining reserves
  tectonic: Float32Array;    // 0..1 plate boundary stress
  volcanic: Uint8Array;      // 1 if volcanic tile
  provinceOf: Int32Array;    // -1 for water
  provinceTiles: Int32Array;
  provinces: ProvinceGeo[];
  continents: number;
}

export const ERAS = [
  'Prehistoric', 'Neolithic', 'Bronze Age', 'Iron Age', 'Classical', 'Medieval',
  'Renaissance', 'Early Modern', 'Industrial', 'Modern', 'Contemporary', 'Future',
] as const;
export type EraIndex = number;
