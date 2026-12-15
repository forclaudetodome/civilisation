import { emptyScene, type CityMarker, type MapLabel, type MapScene, type RouteLine } from '../render/MapRenderer';
import { climateOverlay, provinceOverlay } from '../render/overlays';
import { SCALE_ENV, SCALE_FALLOUT, SCALE_NUKE } from '../render/colors';
import { hexToRgb, lerpRGB, SCALE_ECON, SCALE_SEQ, SCALE_TECH } from '../render/colors';
import type { AppState } from './client';
import { wrapDx } from '../sim/grid';
import { techLevel } from '../sim/techs';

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

/**
 * Colour range for the economy layer: output per person, on a log scale between the 5th and 95th
 * percentile of inhabited regions (at least a 4x span), so differences show in every era.
 */
export function econRange(pop: ArrayLike<number>, gdp: ArrayLike<number>): [number, number] {
  const vals: number[] = [];
  for (let p = 0; p < pop.length; p++) if (pop[p] > 0) vals.push(Math.max(50, gdp[p] / pop[p]));
  if (!vals.length) return [100, 1000];
  vals.sort((a, b) => a - b);
  let lo = vals[Math.floor(vals.length * 0.05)], hi = vals[Math.floor(vals.length * 0.95)];
  const mid = Math.sqrt(lo * hi);
  if (hi / lo < 4) { lo = mid / 2; hi = mid * 2; }
  return [lo, hi];
}

/** Pairs of adjacent regions held by civilisations at war with each other. */
function warFronts(st: AppState): { a: number; b: number }[] {
  const v = st.view!, w = st.world!;
  const active = st.wars.filter((x) => x.end === null);
  if (!active.length) return [];
  const enemies = new Set<number>();
  for (const x of active) for (const a of x.attackers) for (const d of x.defenders) { enemies.add(a * 4096 + d); enemies.add(d * 4096 + a); }
  const ctl = (p: number) => (v.controller[p] >= 0 ? v.controller[p] : v.owner[p]);
  const out: { a: number; b: number }[] = [];
  for (let p = 0; p < w.provinces.length; p++) {
    const cp = ctl(p); if (cp < 0) continue;
    for (const n of w.provinces[p].neighbors) {
      if (n < p) continue;
      const cn = ctl(n);
      if (cn >= 0 && enemies.has(cp * 4096 + cn)) out.push({ a: p, b: n });
    }
  }
  return out;
}

/** Trade links drawn as gentle arcs between capitals; width grows with volume. */
function tradeRoutes(st: AppState): RouteLine[] {
  const w = st.world!;
  const out: RouteLine[] = [];
  const maxV = Math.max(1, ...st.tradeLinks.map((t) => t.volume));
  for (const t of st.tradeLinks) {
    const a = w.provinces[st.civs[t.a].capital], b = w.provinces[st.civs[t.b].capital];
    if (!a || !b) continue;
    const x0 = a.cx + 0.5, y0 = a.cy + 0.5;
    const x1 = x0 + wrapDx(a.cx, b.cx, w.W), y1 = b.cy + 0.5;
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, dx = x1 - x0, dy = y1 - y0;
    const bend = t.sea ? 0.18 : 0.08;
    const cx = mx - dy * bend, cy = my + dx * bend;
    const pts = new Float32Array(34);
    for (let i = 0; i <= 16; i++) {
      const u = i / 16, q = 1 - u;
      pts[i * 2] = q * q * x0 + 2 * q * u * cx + u * u * x1;
      pts[i * 2 + 1] = q * q * y0 + 2 * q * u * cy + u * u * y1;
    }
    out.push({ pts, width: 0.5 + 3 * Math.sqrt(t.volume / maxV), color: t.sea ? 'rgba(120,200,255,0.8)' : 'rgba(255,214,120,0.75)', dash: t.sea ? [6, 4] : undefined });
  }
  return out;
}

/**
 * Civilisation names placed at the area-weighted centre of their territory. A state split into
 * separate pieces (an overseas empire, say) is labelled on the piece holding its capital, in type
 * sized partly by the whole empire.
 */
function stateLabels(st: AppState, owner: Int16Array): MapLabel[] {
  const w = st.world!;
  const labels: MapLabel[] = [];
  const P = owner.length;
  const comp = new Int32Array(P).fill(-1);
  const stack: number[] = [];
  const pieces = new Map<number, { x: number; y: number; n: number; ax: number; capital: boolean }[]>();
  for (let p0 = 0; p0 < P; p0++) {
    const o = owner[p0];
    if (o < 0 || comp[p0] >= 0) continue;
    const civ = st.civs[o]; if (!civ) continue;
    const a = { x: 0, y: 0, n: 0, ax: w.provinces[p0].cx, capital: false };
    comp[p0] = p0; stack.push(p0);
    while (stack.length) {
      const p = stack.pop()!;
      const g = w.provinces[p];
      a.x += (a.ax + wrapDx(a.ax, g.cx, w.W)) * g.tileCount; a.y += g.cy * g.tileCount; a.n += g.tileCount;
      if (p === civ.capital) a.capital = true;
      for (const q of g.neighbors) if (owner[q] === o && comp[q] < 0) { comp[q] = p0; stack.push(q); }
    }
    if (!pieces.has(o)) pieces.set(o, []);
    pieces.get(o)!.push(a);
  }
  for (const [o, list] of pieces) {
    const civ = st.civs[o];
    const main = list.find((a) => a.capital) ?? list.reduce((m, a) => (a.n > m.n ? a : m), list[0]);
    const total = list.reduce((t, a) => t + a.n, 0);
    const size = Math.max(Math.sqrt(main.n) * 0.26, Math.sqrt(total) * 0.13);
    labels.push({ x: main.x / main.n + 0.5, y: main.y / main.n + 0.5, text: civ.name, size: Math.max(0.9, Math.min(7, size)), color: 'rgba(255,250,238,0.92)' });
  }
  return labels;
}

/** Historical playback: the political map as it was at a past snapshot (borders and names only). */
function playbackScene(st: AppState, sc: MapScene): MapScene {
  const w = st.world!, snap = st.playback!;
  const civColors = st.civs.map((c) => hexToRgb(c.color));
  const c = cached('playback', `${snap.year}:${st.worldId}`, () => provinceOverlay(w, (p) => (snap.owner[p] >= 0 && civColors[snap.owner[p]] ? civColors[snap.owner[p]] : null), 0.55));
  sc.overlay = c.overlay; sc.overlayVersion = c.version;
  sc.owners = snap.owner;
  sc.ownerColors = st.civs.map((x) => x.color);
  sc.labels = stateLabels(st, snap.owner);
  return sc;
}

/** Build the map scene for the current layer from the latest simulation view. */
export function buildScene(st: AppState, hoverTile: number): MapScene {
  const sc = emptyScene();
  const w = st.world, v = st.view;
  if (!w) return sc;
  sc.selectedProvince = st.selectedProvince;
  sc.selectedCiv = st.selectedCiv;
  sc.hoverProvince = hoverTile >= 0 ? w.provinceOf[hoverTile] : -1;
  sc.showRivers = true;
  if (st.playback) return playbackScene(st, sc);
  const layer = st.layer;
  const P = w.provinces.length;

  if (layer === 'climate' && st.climateMode !== 'environment') {
    const anom = v ? Math.round(v.climate.anomaly * 10) / 10 : 0;
    const c = cached('climate', `${st.climateMode}:${anom}:${st.worldId}`, () => climateOverlay(w, st.climateMode as 'temperature' | 'rainfall' | 'warming', anom));
    sc.overlay = c.overlay; sc.overlayVersion = c.version;
  }
  if (layer === 'climate' && st.climateMode === 'environment' && v) {
    const c = cached('environment', `${v.year}:${st.worldId}`, () => provinceOverlay(w, (p) => {
      if (v.fallout[p] > 0.03) return lerpRGB(SCALE_FALLOUT, Math.min(1, v.fallout[p] * 1.5));
      const d = Math.max(v.degradation[p] * 1.6, v.pollution[p]);
      return d < 0.02 ? null : lerpRGB(SCALE_ENV, Math.min(1, d));
    }, 0.8));
    sc.overlay = c.overlay; sc.overlayVersion = c.version; sc.dimTerrain = 1;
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
    } else if (layer === 'religion' && st.cultureMode === 'culture') {
      const cul = st.cultures.map((c) => hexToRgb(c.color));
      const c = cached('culture', `${v.year}:${st.worldId}`, () => provinceOverlay(w, (p) => (v.culture[p] >= 0 && v.pop[p] > 0 ? cul[v.culture[p]] : null), 0.7));
      sc.overlay = c.overlay; sc.overlayVersion = c.version; sc.dimTerrain = 1;
    } else if (layer === 'religion') {
      const rel = st.religions.map((r) => hexToRgb(r.color));
      const folk: [number, number, number] = [150, 140, 125];
      const c = cached('faith', `${v.year}:${st.worldId}`, () => provinceOverlay(w, (p) => (v.pop[p] <= 0 ? null : v.religion[p] >= 0 ? rel[v.religion[p]] : folk), (p) => (v.religion[p] >= 0 ? 0.75 : 0.35)));
      sc.overlay = c.overlay; sc.overlayVersion = c.version; sc.dimTerrain = 1;
    } else if (layer === 'economy') {
      const c = cached('economy', `${v.year}:${st.worldId}`, () => {
        const [lo, hi] = econRange(v.pop, v.gdp);
        const a = Math.log(lo), span = Math.log(hi) - a;
        return provinceOverlay(w, (p) => (v.pop[p] <= 0 ? null : lerpRGB(SCALE_ECON, (Math.log(Math.max(1, v.gdp[p] / v.pop[p])) - a) / span)), 0.8);
      });
      sc.overlay = c.overlay; sc.overlayVersion = c.version; sc.dimTerrain = 1;
    } else if (layer === 'technology') {
      const lv = st.civs.map((c) => techLevel(c.techs, c.era));
      const c = cached('technology', `${v.year}:${st.worldId}`, () => provinceOverlay(w, (p) => {
        if (v.pop[p] <= 0) return null;
        const o = v.owner[p];
        const era = o >= 0 ? lv[o] : v.farming[p] > 0.5 ? 1 : 0;
        return lerpRGB(SCALE_TECH, era / 11);
      }, (p) => (v.owner[p] >= 0 ? 0.82 : 0.45)));
      sc.overlay = c.overlay; sc.overlayVersion = c.version; sc.dimTerrain = 1;
    } else if (layer === 'military') {
      const mil = st.civs.map((c) => c.military);
      const max = Math.max(1, ...mil);
      const c = cached('military', `${v.year}:${st.worldId}`, () => provinceOverlay(w, (p) => {
        const o = v.owner[p]; if (o < 0) return null;
        return lerpRGB(SCALE_SEQ, Math.log(1 + mil[o]) / Math.log(1 + max));
      }, 0.75));
      sc.overlay = c.overlay; sc.overlayVersion = c.version; sc.dimTerrain = 1;
    } else if (layer === 'trade') {
      const civColors2 = st.civs.map((c) => hexToRgb(c.color));
      const c = cached('tradebase', `${v.year}:${st.worldId}`, () => provinceOverlay(w, (p) => (v.owner[p] >= 0 ? civColors2[v.owner[p]] : null), 0.3));
      sc.overlay = c.overlay; sc.overlayVersion = c.version; sc.dimTerrain = 1;
      sc.routes = tradeRoutes(st);
    }
    if (layer === 'nuclear') {
      const wh = st.civs.map((c) => (c.alive ? c.warheads : 0));
      const max = Math.max(10, ...wh);
      const c = cached('nuclear', `${v.year}:${st.worldId}`, () => provinceOverlay(w, (p) => {
        if (v.fallout[p] > 0.03) return lerpRGB(SCALE_FALLOUT, Math.min(1, v.fallout[p] * 1.5));
        const o = v.owner[p]; if (o < 0 || wh[o] < 1) return null;
        return lerpRGB(SCALE_NUKE, 0.15 + 0.85 * Math.log(1 + wh[o]) / Math.log(1 + max));
      }, (p) => (v.fallout[p] > 0.03 ? 0.85 : 0.75)));
      sc.overlay = c.overlay; sc.overlayVersion = c.version; sc.dimTerrain = 1;
      sc.occupied = v.controller;
      sc.fronts = warFronts(st);
    }
    if (layer === 'political' || layer === 'military') {
      sc.occupied = v.controller;
      sc.fronts = warFronts(st);
      sc.battles = v.battles.map((b) => ({ x: w.provinces[b.province].cx + 0.5, y: w.provinces[b.province].cy + 0.5, age: v.year - b.year, size: Math.min(1, Math.log10(1 + b.size) / 5) }));
    }
    if (layer === 'political' || layer === 'climate' || layer === 'population') {
      const hz = v.disasters.filter((d) => v.year - d.year < 6).map((d) => ({ x: w.provinces[d.province].cx + 0.5, y: w.provinces[d.province].cy + 0.5, age: v.year - d.year, kind: d.kind as string }));
      for (let p = 0; p < P; p++) if (v.infected[p] >= 0) hz.push({ x: w.provinces[p].cx + 0.5, y: w.provinces[p].cy + 0.5, age: 0, kind: 'epidemic' });
      sc.hazards = hz;
    }
    if (layer !== 'physical' && layer !== 'resources') {
      // nuclear detonations, meteorite craters and alien artefacts
      // one marker per region: the latest blast, sized by all warheads it has taken
      const byProv = new Map<string, { year: number; kind: 'nuclear' | 'impact'; n: number; size: number; p: number }>();
      for (const x of v.strikes) {
        if (x.kind === 'nuclear' && v.year - x.year >= (layer === 'nuclear' ? 20 : 12)) continue;
        const k = `${x.kind}:${x.province}`, m = byProv.get(k);
        if (m) { m.year = Math.max(m.year, x.year); m.n += x.warheads; m.size = Math.max(m.size, x.size ?? 1); }
        else byProv.set(k, { year: x.year, kind: x.kind, n: x.warheads, size: x.size ?? 1, p: x.province });
      }
      sc.strikes = [...byProv.values()].map((m) => ({
        x: w.provinces[m.p].cx + 0.5, y: w.provinces[m.p].cy + 0.5, age: v.year - m.year, kind: m.kind,
        size: m.kind === 'impact' ? (m.size - 1) / 2 : Math.min(1, Math.log10(1 + m.n) / 2),
      }));
      sc.artefacts = v.artefacts.map((a) => ({ x: w.provinces[a.province].cx + 0.5, y: w.provinces[a.province].cy + 0.5, name: a.name }));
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

    if (layer === 'political') sc.labels = stateLabels(st, v.owner);
  }
  return sc;
}
