/**
 * Real-Earth data for the "Real Earth" scenario: relief and modern country outlines on a 0.5°
 * grid. The payloads are large, so they are loaded on demand with dynamic imports and never enter
 * the main bundle. See scripts/earth/prepare_earth_data.py and DATA_SOURCES.md for provenance and
 * licences. Historical borders are drawn by hand in borders.ts on top of the modern countries.
 */

/** Source grid: 720 × 360 cells of 0.5°, row 0 at 90°N, column 0 at 180°W. */
export const GW = 720, GH = 360;

export interface EarthTerrain {
  /** Ninths (0..9) of each cell that are land. */
  landNinths: Uint8Array;
  /** Mean land elevation code: metres = (code / 255)² × 6500. */
  landElev: Uint8Array;
  /** Mean water depth code: metres = (code / 255)² × 8000. */
  waterDepth: Uint8Array;
}

export interface EarthCountries {
  /** Natural Earth country names. */
  names: string[];
  /** Country index per grid cell, -1 for sea and unclaimed land. */
  cell: Int16Array;
}

export interface EarthData { terrain: EarthTerrain; countries: EarthCountries }

export interface EarthStart { year: number; key: string; label: string; blurb: string }

/** The start dates offered; borders for each are in borders.ts. */
export const EARTH_STARTS: EarthStart[] = [
  { year: 1, key: '1', label: '1 CE', blurb: 'Augustus rules Rome and the Han rule China; Parthia, the Xiongnu and the kingdoms of India lie between them.' },
  { year: 1000, key: '1000', label: '1000 CE', blurb: 'Song China, the Fatimid and Buyid Islamic world, Byzantium, the Holy Roman Empire, Kievan Rus and the Chola.' },
  { year: 1492, key: '1492', label: '1492', blurb: 'Ming China, the Ottomans and Mamluks, Aztecs and Incas, on the eve of European voyages to the Americas.' },
  { year: 1815, key: '1815', label: '1815', blurb: 'After Napoleon: Britain industrialising, Spanish America in revolt, the Qing and Ottomans at their limits.' },
  { year: 1914, key: '1914', label: '1914', blurb: 'The eve of the First World War, with Africa and much of Asia under colonial rule.' },
  { year: 1960, key: '1960', label: '1960', blurb: 'The Cold War, at the start of the year of African independence.' },
  { year: 2025, key: 'now', label: 'Present day', blurb: 'Today\'s map of nearly two hundred states.' },
];

export function earthStart(year: number | undefined): EarthStart {
  return EARTH_STARTS.find((s) => s.year === year) ?? EARTH_STARTS[EARTH_STARTS.length - 1];
}

function b64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function decodeTerrain(mod: { LAND_NINTHS: string; LAND_ELEV: string; WATER_DEPTH: string }): EarthTerrain {
  return { landNinths: b64(mod.LAND_NINTHS), landElev: b64(mod.LAND_ELEV), waterDepth: b64(mod.WATER_DEPTH) };
}

export function decodeCountries(mod: { COUNTRIES: string[]; RLE: string }): EarthCountries {
  const bytes = b64(mod.RLE);
  const rle = new Uint16Array(bytes.buffer, bytes.byteOffset, bytes.byteLength >> 1);
  const cell = new Int16Array(GW * GH);
  let i = 0;
  for (let k = 0; k < rle.length; k += 2) {
    cell.fill(rle[k] - 1, i, i + rle[k + 1]);
    i += rle[k + 1];
  }
  return { names: mod.COUNTRIES, cell };
}

/** Load the relief and the modern country map (about 1 MB, fetched only for Real Earth worlds). */
export async function loadEarthData(): Promise<EarthData> {
  const [t, c] = await Promise.all([import('./data/terrain'), import('./data/countries')]);
  return { terrain: decodeTerrain(t), countries: decodeCountries(c) };
}

/** Longitude and latitude (degrees) of the centre of tile (x, y) on a W × H map. */
export function tileLonLat(x: number, y: number, W: number, H: number): [number, number] {
  return [-180 + ((x + 0.5) * 360) / W, 90 - ((y + 0.5) * 180) / H];
}

/** Tile containing a longitude/latitude. */
export function lonLatTile(lon: number, lat: number, W: number, H: number): number {
  const x = Math.min(W - 1, Math.max(0, Math.floor(((lon + 180) / 360) * W)));
  const y = Math.min(H - 1, Math.max(0, Math.floor(((90 - lat) / 180) * H)));
  return y * W + x;
}

/** Source cells whose centres fall inside tile (x, y); at least the nearest one. */
export function cellsOfTile(x: number, y: number, W: number, H: number, out: number[]): number[] {
  out.length = 0;
  const x0 = (x * GW) / W, x1 = ((x + 1) * GW) / W, y0 = (y * GH) / H, y1 = ((y + 1) * GH) / H;
  for (let cy = Math.ceil(y0 - 0.5); cy + 0.5 <= y1 && cy < GH; cy++) {
    for (let cx = Math.ceil(x0 - 0.5); cx + 0.5 <= x1 && cx < GW; cx++) if (cy >= 0 && cx >= 0) out.push(cy * GW + cx);
  }
  if (!out.length) out.push(Math.min(GH - 1, Math.floor((y0 + y1) / 2)) * GW + Math.min(GW - 1, Math.floor((x0 + x1) / 2)));
  return out;
}
