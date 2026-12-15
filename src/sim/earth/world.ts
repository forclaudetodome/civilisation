import { WORLD_DIMS, Res, Biome, type World, type WorldSettings, type ProvinceGeo } from '../types';
import type { Civ } from '../state';
import { TECHS } from '../techs';
import { computeFx } from '../systems/technology';
import { farmCapacity } from '../systems/demography';
import { POPULATION_2023 } from './population';
import { hashString, hash2, hashFloat } from '../rng';
import { clamp, neighbors8 } from '../grid';
import { generateClimate } from '../worldgen/climate';
import { generateHydrology } from '../worldgen/hydrology';
import { computeBiomesAndFertility } from '../worldgen/biomes';
import { generateResources } from '../worldgen/resources';
import { generateProvinces } from '../worldgen/provinces';
import { cellsOfTile, lonLatTile, tileLonLat, type EarthData } from './data';
import { countriesOfTiles, paintStates, zonesOf, type Painted } from './paint';
import type { StateSpec } from './borders';

/**
 * The real planet on an equirectangular tile grid: relief and coastlines from ETOPO1, then the
 * same climate, rivers, biomes, soils and regions models as procedural worlds. Mineral deposits
 * are procedural but boosted in the world's best-known real basins. Regions are drawn so that
 * none crosses the border of a state at the start date.
 */
export function generateEarthWorld(settings: WorldSettings, data: EarthData, states: StateSpec[]): { world: World; painted: Painted; countryOfTile: Int16Array } {
  const terrain = data.terrain;
  const [W, H] = WORLD_DIMS[settings.size];
  const N = W * H;
  const seedNum = hashString(settings.seed);
  const elevation = new Float32Array(N);
  const cells: number[] = [];
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      cellsOfTile(x, y, W, H, cells);
      let landW = 0, landM = 0, waterW = 0, waterM = 0;
      for (const c of cells) {
        const f = terrain.landNinths[c] / 9;
        const le = (terrain.landElev[c] / 255) ** 2 * 6500;
        const wd = (terrain.waterDepth[c] / 255) ** 2 * 8000;
        landW += f; landM += f * le;
        waterW += 1 - f; waterM += (1 - f) * wd;
      }
      const frac = landW / cells.length;
      const i = y * W + x;
      if (frac >= 0.45) elevation[i] = clamp(Math.max(0.004, landM / Math.max(1e-6, landW) / 6000), 0, 1);
      else elevation[i] = -clamp(Math.pow(Math.max(10, waterM / Math.max(1e-6, waterW)) / 8000, 0.7), 0.01, 1);
    }
  }
  // tectonic activity: local relief, strongest where high land meets deep water (subduction margins)
  const tectonic = new Float32Array(N);
  const volcanic = new Uint8Array(N);
  const nb = new Int32Array(8);
  for (let i = 0; i < N; i++) {
    const c = neighbors8(i, W, H, nb);
    let lo = elevation[i], hi = elevation[i];
    for (let k = 0; k < c; k++) { lo = Math.min(lo, elevation[nb[k]]); hi = Math.max(hi, elevation[nb[k]]); }
    tectonic[i] = clamp((hi - Math.max(lo, -0.4)) * 1.6);
  }
  for (let i = 0; i < N; i++) {
    if (elevation[i] >= 0 && tectonic[i] > 0.45 && (hash2(seedNum ^ 0x55, i) & 1023) < 70) volcanic[i] = 1;
  }
  for (const [lon, lat] of VOLCANOES) volcanic[lonLatTile(lon, lat, W, H)] = 1;

  const { temperature, rainfall } = generateClimate(W, H, seedNum, elevation, settings);
  adjustClimate(W, H, temperature, rainfall, elevation);
  const { flow, flowDir, lake } = generateHydrology(W, H, elevation, rainfall, temperature);
  const { biome, fertility } = computeBiomesAndFertility(W, H, seedNum, elevation, temperature, rainfall, flow, lake, settings.fertility);
  const { resource, resourceAmt } = generateResources(W, H, seedNum, elevation, biome, temperature, rainfall, tectonic, settings.resourceAbundance);
  placeKnownDeposits(W, H, seedNum, elevation, biome, resource, resourceAmt, settings.resourceAbundance);
  const base = { settings, seedNum, W, H, elevation, temperature, rainfall, biome, flow, flowDir, fertility, resource, resourceAmt, tectonic, volcanic };
  const countryOfTile = countriesOfTiles(data, W, H, elevation);
  const painted = paintStates(states, countryOfTile, data.countries.names, W, H);
  const prov = generateProvinces(base, { zone: zonesOf(painted), cell: 3.9 * (W / 256 > 1.2 ? 1.1 : 1) });
  calibrateCapacity(prov.provinces, prov.provinceTiles, countryOfTile, data.countries.names);
  return { world: { ...base, ...prov }, painted, countryOfTile };
}

/**
 * Real Earth carries far more people per region than the procedural worlds were tuned for, and the
 * simple soil model misses things like monsoon rice and the Nile. So each country's regions get a
 * capacity multiplier that lets a fully modern society there support about 1.2 times its real
 * present-day population (at Modern-era farm yields). Regions of countries without a figure use EARTH_CAPACITY.
 */
export const EARTH_CAPACITY = 7;
/** Technology effects of a society that knows everything up to an era (for capacity estimates). */
export function eraFx(era: number) {
  return computeFx({ techs: Uint8Array.from(TECHS, (t) => (t.era <= era ? 1 : 0)), health: 0 } as unknown as Civ);
}
const MODERN_FX = eraFx(9);

function calibrateCapacity(provinces: ProvinceGeo[], provinceTiles: Int32Array, countryOfTile: Int16Array, names: string[]) {
  const countryOf = provinces.map((g) => {
    const votes = new Map<number, number>();
    for (let t = 0; t < g.tileCount; t++) { const c = countryOfTile[provinceTiles[g.tileStart + t]]; if (c >= 0) votes.set(c, (votes.get(c) ?? 0) + 1); }
    let best = -1, bn = 0;
    for (const [c, n] of votes) if (n > bn) { bn = n; best = c; }
    return best;
  });
  const capSum = new Map<number, number>();
  provinces.forEach((g, p) => { g.capMul = 1; const c = countryOf[p]; if (c >= 0) capSum.set(c, (capSum.get(c) ?? 0) + farmCapacity(g, MODERN_FX)); });
  provinces.forEach((g, p) => {
    const c = countryOf[p];
    const real = c >= 0 ? POPULATION_2023[names[c]] : undefined;
    const sum = c >= 0 ? capSum.get(c) ?? 0 : 0;
    g.capMul = real !== undefined && sum > 0 ? clamp((real * 1.2) / sum, 0.5, 150) : EARTH_CAPACITY;
  });
}

/** Box in degrees: [lonMin, lonMax, latMin, latMax]. */
type Box = [number, number, number, number];
const inBox = (lon: number, lat: number, b: Box) => lon >= b[0] && lon <= b[1] && lat >= b[2] && lat <= b[3];

/**
 * The procedural wind model knows nothing of monsoons, cold currents or the Saharan high, so a
 * few broad corrections bring the big climate regions of the real planet closer to life.
 * Multipliers on rainfall and offsets on temperature, applied over land.
 */
const CLIMATE_FIXES: { box: Box; rain?: number; temp?: number }[] = [
  { box: [-17, 35, 16, 31], rain: 0.25 },          // Sahara
  { box: [35, 60, 15, 31], rain: 0.3 },            // Arabia
  { box: [44, 70, 25, 38], rain: 0.5 },            // Iran, Afghanistan, Pakistan
  { box: [66, 76, 23, 30], rain: 0.45 },           // Thar
  { box: [52, 66, 36, 46], rain: 0.5 },            // Karakum, Kyzylkum
  { box: [75, 120, 37, 46], rain: 0.5 },           // Taklamakan, Gobi
  { box: [113, 141, -32, -20], rain: 0.45 },       // Australian interior
  { box: [-118, -104, 27, 38], rain: 0.5 },        // Sonoran, Mojave, Chihuahuan
  { box: [-75, -68, -28, -14], rain: 0.2 },        // Atacama, coastal Peru
  { box: [11, 21, -29, -17], rain: 0.4 },          // Namib, Kalahari
  { box: [68, 92, 8, 27], rain: 1.6 },             // Indian monsoon
  { box: [92, 125, 8, 30], rain: 1.35 },           // South-east Asian and south Chinese monsoon
  { box: [-80, -44, -12, 6], rain: 1.4 },          // Amazon
  { box: [8, 30, -6, 5], rain: 1.35 },             // Congo basin
  { box: [-11, 30, 35, 60], temp: 2.5 },           // Gulf Stream mildness in Europe
  { box: [-11, 10, 48, 62], rain: 1.2 },           // Atlantic Europe
];

function adjustClimate(W: number, H: number, temperature: Float32Array, rainfall: Float32Array, elevation: Float32Array) {
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (elevation[i] < 0) continue;
      const [lon, lat] = tileLonLat(x, y, W, H);
      for (const f of CLIMATE_FIXES) {
        if (!inBox(lon, lat, f.box)) continue;
        if (f.rain) rainfall[i] = Math.max(20, rainfall[i] * f.rain);
        if (f.temp) temperature[i] += f.temp;
      }
    }
  }
}

/** Well-known deposits: [resource, lonMin, lonMax, latMin, latMax, share of land tiles given the deposit]. */
const KNOWN_DEPOSITS: [Res, ...Box, number][] = [
  [Res.Oil, 44, 56, 23, 32, 0.45],     // Persian Gulf
  [Res.Oil, 46, 52, 37, 42, 0.3],      // Caspian
  [Res.Oil, 60, 85, 55, 66, 0.15],     // West Siberia
  [Res.Oil, -103, -94, 27, 35, 0.25],  // Texas, Gulf coast
  [Res.Oil, -72, -62, 6, 11, 0.3],     // Venezuela
  [Res.Oil, 4, 9, 4, 7, 0.3],          // Niger delta
  [Res.Oil, 10, 25, 26, 32, 0.12],     // Libya
  [Res.Oil, -120, -110, 52, 58, 0.15], // Alberta
  [Res.Gas, 64, 80, 62, 72, 0.15],     // Yamal, Urengoy
  [Res.Gas, 50, 56, 25, 28, 0.3],      // Qatar, South Pars
  [Res.Coal, -3, 0, 51, 56, 0.5],      // British coalfields
  [Res.Coal, 6, 9, 50, 52, 0.5],       // Ruhr
  [Res.Coal, 17, 20, 49, 51, 0.4],     // Silesia
  [Res.Coal, 36, 40, 47, 49, 0.4],     // Donbas
  [Res.Coal, -84, -77, 36, 41, 0.3],   // Appalachia
  [Res.Coal, 108, 116, 34, 41, 0.3],   // Shanxi, Shaanxi
  [Res.Coal, 84, 90, 52, 56, 0.3],     // Kuzbass
  [Res.Coal, 145, 152, -34, -31, 0.4], // New South Wales
  [Res.Iron, 116, 120, -24, -21, 0.4], // Pilbara
  [Res.Iron, -50, -42, -21, -5, 0.08], // Minas Gerais, Carajás
  [Res.Iron, 18, 23, 66, 69, 0.4],     // Kiruna
  [Res.Iron, -93, -90, 46, 48, 0.4],   // Mesabi
  [Res.Copper, -71, -68, -27, -18, 0.3], // Atacama copper
  [Res.Copper, 25, 29, -13, -10, 0.4], // Copperbelt
  [Res.Tin, 99, 104, 1, 7, 0.3],       // Malay tin belt
  [Res.Tin, -6, -4, 50, 51, 0.5],      // Cornwall
  [Res.Precious, 26, 29, -27, -25, 0.5], // Witwatersrand gold
  [Res.Precious, -66, -65, -20, -19, 0.6], // Potosí silver
  [Res.Precious, -103, -100, 20, 24, 0.3], // Zacatecas, Guanajuato silver
  [Res.Uranium, -108, -102, 56, 60, 0.3], // Athabasca
  [Res.Uranium, 64, 70, 43, 47, 0.2],  // Kazakhstan
  [Res.RareMinerals, 109, 111, 41, 42, 0.6], // Bayan Obo
];

function placeKnownDeposits(W: number, H: number, seed: number, elevation: Float32Array, biome: Uint8Array,
  resource: Uint8Array, resourceAmt: Float32Array, abundance: number) {
  for (const [res, lo0, lo1, la0, la1, share] of KNOWN_DEPOSITS) {
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (elevation[i] < 0 || biome[i] === Biome.Lake) continue;
        const [lon, lat] = tileLonLat(x, y, W, H);
        if (!inBox(lon, lat, [lo0, lo1, la0, la1])) continue;
        if (hashFloat(seed, i, 900 + res) < Math.min(0.9, share * abundance)) {
          resource[i] = res;
          resourceAmt[i] = 120 + 120 * hashFloat(seed, i, 901);
        }
      }
    }
  }
}

/** Some of the volcanoes that matter to people: [lon, lat]. */
const VOLCANOES: [number, number][] = [
  [14.43, 40.82], [15.0, 37.75], [-19.6, 63.6], [-18.0, 64.4], [138.73, 35.36], [130.66, 31.59], [120.35, 15.13], [123.68, 13.26],
  [110.44, -7.54], [105.42, -6.1], [118.0, -8.25], [-155.29, 19.41], [-122.19, 46.2], [-98.62, 19.02], [-90.88, 14.47],
  [-78.44, -0.68], [-71.4, -16.35], [37.35, -3.07], [29.25, -1.52], [25.4, 36.4], [44.3, 39.7], [160.6, 56.06], [-61.18, 16.04],
];
