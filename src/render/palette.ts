import { Biome, Res } from '../sim/types';

/** Terrain palette: muted, atlas-like colours that sit well under political overlays. */
export const BIOME_COLORS: Record<number, [number, number, number]> = {
  [Biome.DeepOcean]: [22, 44, 72],
  [Biome.Ocean]: [32, 66, 102],
  [Biome.Coast]: [52, 98, 132],
  [Biome.Lake]: [58, 110, 146],
  [Biome.Ice]: [232, 238, 242],
  [Biome.Tundra]: [158, 162, 146],
  [Biome.Taiga]: [72, 98, 78],
  [Biome.ColdDesert]: [176, 168, 146],
  [Biome.Steppe]: [176, 170, 116],
  [Biome.Grassland]: [128, 150, 88],
  [Biome.TemperateForest]: [78, 116, 70],
  [Biome.TemperateRainforest]: [56, 100, 72],
  [Biome.Mediterranean]: [150, 148, 96],
  [Biome.Desert]: [214, 192, 140],
  [Biome.Savanna]: [170, 162, 96],
  [Biome.TropicalForest]: [86, 124, 66],
  [Biome.Rainforest]: [48, 98, 56],
  [Biome.Wetland]: [92, 120, 96],
  [Biome.Mountain]: [128, 118, 104],
  [Biome.SnowPeak]: [236, 236, 238],
};
export const BIOME_NAMES: Record<number, string> = {
  [Biome.DeepOcean]: 'Deep ocean', [Biome.Ocean]: 'Ocean', [Biome.Coast]: 'Coastal sea', [Biome.Lake]: 'Lake',
  [Biome.Ice]: 'Ice sheet', [Biome.Tundra]: 'Tundra', [Biome.Taiga]: 'Boreal forest', [Biome.ColdDesert]: 'Cold desert',
  [Biome.Steppe]: 'Steppe', [Biome.Grassland]: 'Grassland', [Biome.TemperateForest]: 'Temperate forest',
  [Biome.TemperateRainforest]: 'Temperate rainforest', [Biome.Mediterranean]: 'Mediterranean scrub', [Biome.Desert]: 'Desert',
  [Biome.Savanna]: 'Savanna', [Biome.TropicalForest]: 'Tropical forest', [Biome.Rainforest]: 'Rainforest',
  [Biome.Wetland]: 'Wetland', [Biome.Mountain]: 'Mountains', [Biome.SnowPeak]: 'Snow-capped peaks',
};
export const RES_INFO: Record<number, { name: string; color: string; glyph: string }> = {
  [Res.Iron]: { name: 'Iron', color: '#9aa3ad', glyph: 'Fe' },
  [Res.Copper]: { name: 'Copper', color: '#d08a52', glyph: 'Cu' },
  [Res.Tin]: { name: 'Tin', color: '#b9c4c9', glyph: 'Sn' },
  [Res.Coal]: { name: 'Coal', color: '#3b3b3b', glyph: 'C' },
  [Res.Oil]: { name: 'Oil', color: '#1f1f2e', glyph: 'O' },
  [Res.Gas]: { name: 'Natural gas', color: '#7fb0d6', glyph: 'G' },
  [Res.Uranium]: { name: 'Uranium', color: '#8fd14f', glyph: 'U' },
  [Res.RareMinerals]: { name: 'Rare minerals', color: '#b07ad6', glyph: 'R' },
  [Res.Stone]: { name: 'Stone', color: '#c8bfae', glyph: 'St' },
  [Res.Precious]: { name: 'Precious metals', color: '#e6c34a', glyph: 'Au' },
};
