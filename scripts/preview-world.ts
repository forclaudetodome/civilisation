import { generateWorld, DEFAULT_SETTINGS } from '../src/sim/worldgen';
import { renderTerrain } from '../src/render/terrainImage';
import { writePng } from './png';
import { Biome } from '../src/sim/types';

const seed = process.argv[2] ?? 'amber-river-1024';
const t0 = performance.now();
const w = generateWorld({ ...DEFAULT_SETTINGS, seed, continents: Number(process.argv[3] ?? 4) });
const t1 = performance.now();
const img = renderTerrain(w, Number(process.argv[4] ?? 4));
const t2 = performance.now();
writePng(`/tmp/world-${seed}.png`, img.data, img.width, img.height);
const counts: Record<string, number> = {};
let land = 0;
for (let i = 0; i < w.W * w.H; i++) { if (w.elevation[i] >= 0) land++; counts[Biome[w.biome[i]]] = (counts[Biome[w.biome[i]]] ?? 0) + 1; }
console.log({ gen: Math.round(t1 - t0), render: Math.round(t2 - t1), provinces: w.provinces.length, continents: w.continents, landFrac: land / (w.W * w.H) });
console.log(counts);
const sizes = w.provinces.map((p) => p.tileCount).sort((a, b) => a - b);
console.log('province size min/med/max', sizes[0], sizes[sizes.length >> 1], sizes[sizes.length - 1]);
