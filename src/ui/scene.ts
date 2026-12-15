import { emptyScene, type CityMarker, type MapLabel, type MapScene } from '../render/MapRenderer';
import { climateOverlay, provinceOverlay } from '../render/overlays';
import { hexToRgb, lerpRGB, SCALE_SEQ } from '../render/colors';
import type { AppState } from './client';
import { wrapDx } from '../sim/grid';

let overlayVersion = 1;
const cache = new Map<string, { key: string; overlay: Uint8ClampedArray | null; version: number }>();
function cached(slot: string, key: string, make: () => Uint8ClampedArray | null) {
  const c = cache.get(slot);
  if (c && c.key === key) return c;
  const n = { key, overlay: make(), version: ++overlayVersion };
  cache.set(slot, n);
  return n;
}

export const TILE_KM2 = 12000;

/** Build the map scene for the current layer from the latest simulation view. */
export function buildScene(st: AppState, hoverTile: number): MapScene {
  const sc = emptyScene();
  const w = st.world, v = st.view;
  if (!w) return sc;
  sc.selectedProvince = st.selectedProvince;
  sc.selectedCiv = st.selectedCiv;
  sc.hoverProvince = hoverTile >= 0 ? w.provinceOf[hoverTile] : -1;
  sc.showRivers = true;
  const layer = st.layer;
  const P = w.provinces.length;

  if (layer === 'climate') {
    const c = cached('climate', st.climateMode + st.worldId, () => climateOverlay(w, st.climateMode));
    sc.overlay = c.overlay; sc.overlayVersion = c.version;
  }
  if (layer === 'resources') { sc.showResources = true; sc.showProvinceBorders = true; }

  if (v) {
    const civColors = st.civs.map((c) => hexToRgb(c.color));
    if (layer === 'political') {
      const c = cached('political', `${v.year}:${st.worldId}`, () => provinceOverlay(w, (p) => (v.owner[p] >= 0 ? civColors[v.owner[p]] : null), 0.55));
      sc.overlay = c.overlay; sc.overlayVersion = c.version;
    } else if (layer === 'population') {
      const c = cached('population', `${v.year}:${st.worldId}`, () => provinceOverlay(w, (p) => {
        const d = v.pop[p] / (w.provinces[p].tileCount * TILE_KM2);
        if (v.pop[p] <= 0) return null;
        return lerpRGB(SCALE_SEQ, (Math.log10(d) + 2) / 5);
      }, 0.8));
      sc.overlay = c.overlay; sc.overlayVersion = c.version; sc.dimTerrain = 1;
    } else if (layer === 'religion') {
      const cul = st.cultures.map((c) => hexToRgb(c.color));
      const c = cached('culture', `${v.year}:${st.worldId}`, () => provinceOverlay(w, (p) => (v.culture[p] >= 0 && v.pop[p] > 0 ? cul[v.culture[p]] : null), 0.7));
      sc.overlay = c.overlay; sc.overlayVersion = c.version; sc.dimTerrain = 1;
    }
    if (layer !== 'physical' && layer !== 'climate' && layer !== 'resources') sc.owners = v.owner;
    if (layer === 'political') sc.owners = v.owner;
    sc.ownerColors = st.civs.map((c) => c.color);

    // settlements
    const cities: CityMarker[] = [];
    const capitals = new Set(st.civs.filter((c) => c.alive).map((c) => c.capital));
    for (let p = 0; p < P; p++) {
      const name = st.cityNames[p];
      if (!name || v.pop[p] <= 0) continue;
      const urbanPop = v.pop[p] * Math.max(0.01, v.urban[p]);
      const cap = capitals.has(p) && v.owner[p] >= 0;
      if (!cap && urbanPop < 1500) continue;
      cities.push({ province: p, tile: w.provinces[p].cityTile, name, pop: urbanPop, capital: cap, civ: v.owner[p] });
    }
    cities.sort((a, b) => Number(b.capital) - Number(a.capital) || b.pop - a.pop);
    sc.cities = cities.slice(0, 400);

    if (layer === 'political') {
      const labels: MapLabel[] = [];
      const acc = new Map<number, { x: number; y: number; n: number; ax: number }>();
      for (let p = 0; p < P; p++) {
        const o = v.owner[p]; if (o < 0) continue;
        const g = w.provinces[p];
        let a = acc.get(o);
        if (!a) acc.set(o, (a = { x: 0, y: 0, n: 0, ax: g.cx }));
        a.x += (a.ax + wrapDx(a.ax, g.cx, w.W)) * g.tileCount; a.y += g.cy * g.tileCount; a.n += g.tileCount;
      }
      for (const [o, a] of acc) {
        const civ = st.civs[o];
        labels.push({ x: a.x / a.n + 0.5, y: a.y / a.n + 0.5, text: civ.name, size: Math.max(0.9, Math.min(7, Math.sqrt(a.n) * 0.26)), color: 'rgba(255,250,238,0.92)' });
      }
      sc.labels = labels;
    }
  }
  return sc;
}
