import type { World } from '../sim/types';
import { buildBorders, buildRivers, type BorderEdge, type RiverLine } from './geometry';
import { RES_INFO } from './palette';

export interface Camera { x: number; y: number; zoom: number; } // centre in tile coords, zoom = px per tile

export interface CityMarker { province: number; tile: number; name: string; pop: number; capital: boolean; civ: number; }
export interface MapLabel { x: number; y: number; text: string; size: number; color: string; }
export interface RouteLine { pts: Float32Array; width: number; color: string; dash?: number[]; }
export interface BattleMarker { x: number; y: number; age: number; size: number; }
export interface HazardMarker { x: number; y: number; age: number; kind: string; }
/** A nuclear detonation or meteorite impact; `size` 0..1 scales the marker. */
export interface StrikeMarker { x: number; y: number; age: number; kind: 'nuclear' | 'impact'; size: number; }
export interface ArtefactMarker { x: number; y: number; name: string; }

export interface MapScene {
  /** Per-tile RGBA overlay (W*H*4), or null for none. */
  overlay: Uint8ClampedArray | null;
  overlayVersion: number;
  /** Owner civ per province (-1 none) for country borders; null hides them. */
  owners: Int16Array | null;
  ownerColors: string[];
  /** Occupier per province (-1 none) for hatching. */
  occupied: Int16Array | null;
  showProvinceBorders: boolean;
  showRivers: boolean;
  showResources: boolean;
  cities: CityMarker[];
  labels: MapLabel[];
  routes: RouteLine[];
  fronts: { a: number; b: number }[];
  battles: BattleMarker[];
  hazards: HazardMarker[];
  strikes: StrikeMarker[];
  artefacts: ArtefactMarker[];
  selectedProvince: number;
  selectedCiv: number;
  hoverProvince: number;
  dimTerrain: number; // 0..1 desaturation for thematic layers
}

export const emptyScene = (): MapScene => ({
  overlay: null, overlayVersion: 0, owners: null, ownerColors: [], occupied: null, showProvinceBorders: false, showRivers: true,
  showResources: false, cities: [], labels: [], routes: [], fronts: [], battles: [], hazards: [], strikes: [], artefacts: [], selectedProvince: -1, selectedCiv: -1,
  hoverProvince: -1, dimTerrain: 0,
});

/**
 * Canvas 2D world map renderer. The terrain is a pre-rendered high resolution bitmap; overlays are
 * tile-resolution images drawn with bilinear smoothing; borders, rivers, routes and fronts are
 * pre-smoothed vector polylines. The map wraps east–west by drawing the world at horizontal offsets.
 */
export class MapRenderer {
  ctx: CanvasRenderingContext2D;
  world: World | null = null;
  terrain: HTMLCanvasElement | null = null;
  terrainGrey: HTMLCanvasElement | null = null;
  rivers: RiverLine[] = [];
  riverPaths: { path: Path2D; width: number }[] = [];
  borders: BorderEdge[] = [];
  borderPaths: Path2D[] = [];
  provinceBorderPath: Path2D | null = null;
  overlayCanvas: HTMLCanvasElement | null = null;
  private overlayVersion = -1;
  private hatch: CanvasPattern | null = null;
  cam: Camera = { x: 0, y: 0, zoom: 4 };
  scene: MapScene = emptyScene();
  dpr = 1;

  constructor(public canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  setWorld(w: World, terrain: { data: Uint8ClampedArray; width: number; height: number }) {
    this.world = w;
    const c = document.createElement('canvas');
    c.width = terrain.width; c.height = terrain.height;
    c.getContext('2d')!.putImageData(new ImageData(terrain.data as unknown as Uint8ClampedArray<ArrayBuffer>, terrain.width, terrain.height), 0, 0);
    this.terrain = c;
    // desaturated, lightened copy for thematic layers
    const g = document.createElement('canvas');
    g.width = c.width; g.height = c.height;
    const gx = g.getContext('2d')!;
    gx.filter = 'grayscale(0.85) brightness(1.08) contrast(0.85)';
    gx.drawImage(c, 0, 0);
    this.terrainGrey = g;
    this.rivers = buildRivers(w);
    const buckets = new Map<number, Path2D>();
    for (const r of this.rivers) {
      const cls = Math.min(5, Math.floor(Math.log2(r.flow / 12) + 1));
      let p = buckets.get(cls); if (!p) buckets.set(cls, (p = new Path2D()));
      p.moveTo(r.pts[0], r.pts[1]);
      for (let k = 2; k < r.pts.length; k += 2) p.lineTo(r.pts[k], r.pts[k + 1]);
    }
    this.riverPaths = [...buckets.entries()].sort((a, b) => a[0] - b[0]).map(([cls, path]) => ({ path, width: 0.09 + cls * 0.06 }));
    this.borders = buildBorders(w);
    this.borderPaths = this.borders.map((e) => {
      const p = new Path2D();
      p.moveTo(e.pts[0], e.pts[1]);
      for (let k = 2; k < e.pts.length; k += 2) p.lineTo(e.pts[k], e.pts[k + 1]);
      return p;
    });
    const all = new Path2D();
    for (const p of this.borderPaths) all.addPath(p);
    this.provinceBorderPath = all;
    this.overlayCanvas = document.createElement('canvas');
    this.overlayCanvas.width = w.W; this.overlayCanvas.height = w.H;
    this.overlayVersion = -1;
    const hc = document.createElement('canvas');
    hc.width = 8; hc.height = 8;
    const hx = hc.getContext('2d')!;
    hx.strokeStyle = 'rgba(20,10,10,0.55)'; hx.lineWidth = 1.6;
    hx.beginPath(); hx.moveTo(0, 8); hx.lineTo(8, 0); hx.moveTo(-2, 2); hx.lineTo(2, -2); hx.moveTo(6, 10); hx.lineTo(10, 6); hx.stroke();
    this.hatch = this.ctx.createPattern(hc, 'repeat');
  }

  fitWorld() {
    if (!this.world) return;
    const { W, H } = this.world;
    this.cam = { x: W / 2, y: H / 2, zoom: Math.max(this.minZoom(), Math.min(this.canvas.width / this.dpr / W, this.canvas.height / this.dpr / H) * 1.0) };
  }
  minZoom() { return this.world ? Math.max(1, (this.canvas.height / this.dpr) / this.world.H * 0.9) : 1; }
  clampCam() {
    if (!this.world) return;
    const { W, H } = this.world;
    this.cam.zoom = Math.max(this.minZoom(), Math.min(28, this.cam.zoom));
    const halfH = this.canvas.height / this.dpr / 2 / this.cam.zoom;
    if (halfH * 2 >= H) this.cam.y = H / 2;
    else this.cam.y = Math.max(halfH, Math.min(H - halfH, this.cam.y));
    this.cam.x = ((this.cam.x % W) + W) % W;
  }
  screenToTile(sx: number, sy: number): { x: number; y: number } {
    const cw = this.canvas.width / this.dpr, ch = this.canvas.height / this.dpr;
    return { x: this.cam.x + (sx - cw / 2) / this.cam.zoom, y: this.cam.y + (sy - ch / 2) / this.cam.zoom };
  }
  tileAt(sx: number, sy: number): number {
    if (!this.world) return -1;
    const { W, H } = this.world;
    const t = this.screenToTile(sx, sy);
    const x = ((Math.floor(t.x) % W) + W) % W, y = Math.floor(t.y);
    if (y < 0 || y >= H) return -1;
    return y * W + x;
  }

  private updateOverlay() {
    const s = this.scene;
    if (!this.overlayCanvas || !this.world || s.overlayVersion === this.overlayVersion) return;
    this.overlayVersion = s.overlayVersion;
    const ctx = this.overlayCanvas.getContext('2d')!;
    ctx.clearRect(0, 0, this.world.W, this.world.H);
    if (s.overlay) ctx.putImageData(new ImageData(s.overlay as unknown as Uint8ClampedArray<ArrayBuffer>, this.world.W, this.world.H), 0, 0);
  }

  draw() {
    const { ctx, canvas, world } = this;
    const dpr = this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0f1d2e';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (!world || !this.terrain) return;
    this.updateOverlay();
    const { W, H } = world;
    const z = this.cam.zoom * dpr;
    const cw = canvas.width, ch = canvas.height;
    const ox = cw / 2 - this.cam.x * z, oy = ch / 2 - this.cam.y * z;
    const s = this.scene;
    // which wrapped copies are visible
    const kMin = Math.floor((-ox) / (W * z)) - 0, kMax = Math.floor((cw - ox) / (W * z));
    const lw = 1 / z; // one device pixel in tile units
    for (let k = kMin; k <= kMax; k++) {
      const bx = ox + k * W * z;
      ctx.setTransform(z, 0, 0, z, bx, oy);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(s.dimTerrain > 0 && this.terrainGrey ? this.terrainGrey : this.terrain, 0, 0, W, H);
      if (s.overlay && this.overlayCanvas) {
        ctx.imageSmoothingEnabled = true;
        ctx.drawImage(this.overlayCanvas, 0, 0, W, H);
      }
      if (s.occupied && this.hatch && s.owners) {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        const path = new Path2D();
        const t = new DOMMatrix([z, 0, 0, z, bx, oy]);
        for (let p = 0; p < s.occupied.length; p++) if (s.occupied[p] >= 0) this.addProvincePolys(path, p);
        ctx.fillStyle = this.hatch;
        const scaled = new Path2D(); scaled.addPath(path, t);
        ctx.fill(scaled);
        ctx.restore();
      }
      if (s.showRivers) {
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.strokeStyle = 'rgba(64,120,170,0.9)';
        for (const r of this.riverPaths) {
          ctx.lineWidth = Math.max(r.width, (0.6 + r.width * 6) * lw);
          ctx.stroke(r.path);
        }
      }
      if (s.showProvinceBorders && this.provinceBorderPath && this.cam.zoom > 5) {
        ctx.strokeStyle = 'rgba(30,30,30,0.22)';
        ctx.lineWidth = 0.8 * lw;
        ctx.stroke(this.provinceBorderPath);
      }
      if (s.owners) this.drawCountryBorders(lw);
      if (s.fronts.length) this.drawFronts(lw);
      if (s.selectedProvince >= 0) this.drawProvinceOutline(s.selectedProvince, 'rgba(255,255,255,0.95)', 2.2 * lw);
      if (s.hoverProvince >= 0 && s.hoverProvince !== s.selectedProvince) this.drawProvinceOutline(s.hoverProvince, 'rgba(255,255,255,0.5)', 1.4 * lw);
      for (const r of s.routes) {
        ctx.strokeStyle = r.color; ctx.lineWidth = r.width * lw;
        ctx.setLineDash(r.dash ? r.dash.map((d) => d * lw) : []);
        ctx.beginPath(); ctx.moveTo(r.pts[0], r.pts[1]);
        for (let q = 2; q < r.pts.length; q += 2) ctx.lineTo(r.pts[q], r.pts[q + 1]);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      this.drawMarkers(bx, oy, z);
    }
  }

  /** Cache of per-province border edge indices. */
  private provEdges: number[][] | null = null;
  private edgesOf(p: number): number[] {
    if (!this.provEdges && this.world) {
      this.provEdges = this.world.provinces.map(() => []);
      this.borders.forEach((e, i) => { this.provEdges![e.a].push(i); this.provEdges![e.b]?.push(i); });
    }
    return this.provEdges ? this.provEdges[p] : [];
  }
  private addProvincePolys(path: Path2D, p: number) {
    // approximate province polygon by its tiles (rectangles merged by rows)
    const w = this.world!;
    const g = w.provinces[p];
    for (let k = 0; k < g.tileCount; k++) {
      const i = w.provinceTiles[g.tileStart + k];
      const x = i % w.W, y = (i - x) / w.W;
      path.rect(x, y, 1, 1);
    }
  }
  private drawProvinceOutline(p: number, color: string, width: number) {
    const ctx = this.ctx;
    ctx.strokeStyle = color; ctx.lineWidth = width;
    for (const e of this.edgesOf(p)) ctx.stroke(this.borderPaths[e]);
  }
  private drawCountryBorders(lw: number) {
    const s = this.scene, ctx = this.ctx;
    const owners = s.owners!;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const inner = new Path2D();
    for (let i = 0; i < this.borders.length; i++) {
      const e = this.borders[i];
      const oa = owners[e.a], ob = owners[e.b];
      if (oa === ob) continue;
      if (oa < 0 && ob < 0) continue;
      inner.addPath(this.borderPaths[i]);
    }
    ctx.strokeStyle = 'rgba(20,16,12,0.55)';
    ctx.lineWidth = Math.max(1.6 * lw, Math.min(0.14, 2.6 * lw));
    ctx.stroke(inner);
    ctx.strokeStyle = 'rgba(255,248,235,0.35)';
    ctx.lineWidth = 0.6 * lw;
    ctx.stroke(inner);
    if (s.selectedCiv >= 0) {
      const sel = new Path2D();
      for (let i = 0; i < this.borders.length; i++) {
        const e = this.borders[i];
        if ((owners[e.a] === s.selectedCiv) !== (owners[e.b] === s.selectedCiv)) sel.addPath(this.borderPaths[i]);
      }
      ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2.2 * lw; ctx.stroke(sel);
    }
  }
  private drawFronts(lw: number) {
    const ctx = this.ctx;
    const set = new Set(this.scene.fronts.map((f) => Math.min(f.a, f.b) * 100000 + Math.max(f.a, f.b)));
    const path = new Path2D();
    for (let i = 0; i < this.borders.length; i++) {
      const e = this.borders[i];
      if (set.has(Math.min(e.a, e.b) * 100000 + Math.max(e.a, e.b))) path.addPath(this.borderPaths[i]);
    }
    ctx.strokeStyle = 'rgba(120,0,0,0.6)'; ctx.lineWidth = 5 * lw; ctx.stroke(path);
    ctx.strokeStyle = 'rgba(255,70,50,0.95)'; ctx.lineWidth = 2.2 * lw;
    ctx.setLineDash([3 * lw, 2 * lw]); ctx.stroke(path); ctx.setLineDash([]);
  }
  private drawMarkers(bx: number, oy: number, z: number) {
    const ctx = this.ctx, s = this.scene, w = this.world!;
    const dpr = this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const cw = this.canvas.width, ch = this.canvas.height;
    const toScreen = (tx: number, ty: number) => [bx + tx * z, oy + ty * z];
    const zoom = this.cam.zoom;
    if (s.showResources) {
      ctx.font = `600 ${Math.round(Math.max(7, Math.min(11, zoom * 0.9)) * dpr)}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const r = Math.max(2.2, Math.min(7, zoom * 0.45)) * dpr;
      for (let i = 0; i < w.W * w.H; i++) {
        const res = w.resource[i];
        if (!res) continue;
        const x = i % w.W, y = (i - x) / w.W;
        const [sx, sy] = toScreen(x + 0.5, y + 0.5);
        if (sx < -10 || sy < -10 || sx > cw + 10 || sy > ch + 10) continue;
        const info = RES_INFO[res];
        const depleted = w.resourceAmt[i] <= 0;
        ctx.globalAlpha = depleted ? 0.35 : 1;
        ctx.fillStyle = info.color; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = dpr;
        ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (zoom > 12) { ctx.fillStyle = res === 4 || res === 5 ? '#eee' : '#111'; ctx.fillText(info.glyph, sx, sy + 0.5); }
      }
      ctx.globalAlpha = 1;
    }
    const HZ: Record<string, [string, string]> = {
      drought: ['#e0a030', 'D'], flood: ['#3a8fe0', 'F'], earthquake: ['#b07040', 'Q'], volcano: ['#e04020', 'V'], storm: ['#40b0c0', 'S'], epidemic: ['#a050d0', '+'],
    };
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const h of s.hazards) {
      const [sx, sy] = toScreen(h.x, h.y);
      if (sx < -20 || sy < -20 || sx > cw + 20 || sy > ch + 20) continue;
      const [col, glyph] = HZ[h.kind] ?? ['#ccc', '?'];
      const a = Math.max(0.3, 1 - h.age / 6);
      const r = 6.5 * dpr;
      ctx.globalAlpha = a;
      ctx.fillStyle = 'rgba(15,12,8,0.75)'; ctx.strokeStyle = col; ctx.lineWidth = 2 * dpr;
      ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = col; ctx.font = `700 ${Math.round(8.5 * dpr)}px Inter, system-ui, sans-serif`;
      ctx.fillText(glyph, sx, sy + 0.5 * dpr);
    }
    ctx.globalAlpha = 1;
    for (const b of s.battles) {
      const [sx, sy] = toScreen(b.x, b.y);
      if (sx < -20 || sy < -20 || sx > cw + 20 || sy > ch + 20) continue;
      const a = Math.max(0, 1 - b.age / 6);
      const r = (5 + b.size * 4) * dpr;
      ctx.globalAlpha = 0.35 + a * 0.65;
      ctx.strokeStyle = '#ffdd99'; ctx.lineWidth = 2 * dpr;
      ctx.beginPath(); ctx.moveTo(sx - r, sy - r); ctx.lineTo(sx + r, sy + r); ctx.moveTo(sx + r, sy - r); ctx.lineTo(sx - r, sy + r); ctx.stroke();
      ctx.strokeStyle = '#a0201a'; ctx.lineWidth = 1 * dpr; ctx.stroke();
    }
    ctx.globalAlpha = 1;
    for (const m of s.strikes) {
      const [sx, sy] = toScreen(m.x, m.y);
      if (sx < -30 || sy < -30 || sx > cw + 30 || sy > ch + 30) continue;
      if (m.kind === 'nuclear') {
        ctx.globalAlpha = Math.max(0.35, 1 - m.age / 20);
        drawTrefoil(ctx, sx, sy, (6 + 5 * m.size) * dpr);
      } else {
        // a crater stays on the map; the glow fades
        ctx.globalAlpha = Math.max(0.55, 1 - m.age / 40);
        drawImpact(ctx, sx, sy, (7 + 7 * m.size) * dpr, Math.max(0, 1 - m.age / 15));
      }
    }
    ctx.globalAlpha = 1;
    for (const a of s.artefacts) {
      const [sx, sy] = toScreen(a.x, a.y);
      if (sx < -30 || sy < -30 || sx > cw + 30 || sy > ch + 30) continue;
      drawArtefact(ctx, sx, sy, 6.5 * dpr);
      if (zoom >= 6) {
        ctx.font = `600 ${Math.round(10 * dpr)}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        ctx.lineWidth = 3 * dpr; ctx.strokeStyle = 'rgba(8,20,30,0.8)'; ctx.strokeText(a.name, sx, sy + 9 * dpr);
        ctx.fillStyle = '#9ff3ff'; ctx.fillText(a.name, sx, sy + 9 * dpr);
      }
    }
    // cities
    const showNames = zoom >= 7;
    ctx.textAlign = 'center'; ctx.textBaseline = 'top';
    const nameBoxes: number[][] = []; // city names skip when they would overlap a more important one
    for (const c of s.cities) {
      const x = c.tile % w.W, y = Math.floor(c.tile / w.W);
      const [sx, sy] = toScreen(x + 0.5, y + 0.5);
      if (sx < -40 || sy < -40 || sx > cw + 40 || sy > ch + 40) continue;
      const big = c.pop > 200000;
      if (!c.capital && !big && zoom < 5) continue;
      const r = (c.capital ? 3.6 : 1.8 + Math.min(2.4, Math.log10(1 + c.pop / 5000))) * dpr * Math.min(1.4, Math.max(0.7, zoom / 8));
      ctx.fillStyle = c.capital ? '#fff4d6' : '#f2efe8';
      ctx.strokeStyle = '#1b1712'; ctx.lineWidth = 1.2 * dpr;
      ctx.beginPath();
      if (c.capital) { ctx.rect(sx - r, sy - r, r * 2, r * 2); } else ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
      if (c.capital) { ctx.fillStyle = '#1b1712'; ctx.beginPath(); ctx.arc(sx, sy, r * 0.4, 0, Math.PI * 2); ctx.fill(); }
      if (showNames && (c.capital || zoom >= 11 || big)) {
        const fs = Math.round((c.capital ? 12 : 10.5) * dpr);
        ctx.font = `${c.capital ? 600 : 500} ${fs}px Inter, system-ui, sans-serif`;
        const tw = ctx.measureText(c.name).width + 4 * dpr, ty = sy + r + 2 * dpr;
        const box = [sx - tw / 2, ty, sx + tw / 2, ty + fs * 1.15];
        if (nameBoxes.some((b) => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1])) continue;
        nameBoxes.push(box);
        ctx.lineWidth = 3 * dpr; ctx.strokeStyle = 'rgba(15,12,8,0.75)';
        ctx.strokeText(c.name, sx, sy + r + 2 * dpr);
        ctx.fillStyle = '#f7f1e3';
        ctx.fillText(c.name, sx, sy + r + 2 * dpr);
      }
    }
    // country labels
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const placed: number[][] = [];
    const sorted = [...s.labels].sort((a, b) => b.size - a.size);
    for (const l of sorted) {
      const [sx, sy] = toScreen(l.x, l.y);
      let px = l.size * zoom * dpr;
      if (px < 9 * dpr) continue;
      px = Math.min(px, 34 * dpr);
      if (sx < -200 || sy < -50 || sx > cw + 200 || sy > ch + 50) continue;
      ctx.font = `600 ${Math.round(px)}px "Cormorant Garamond", Georgia, serif`;
      const tw = ctx.measureText(l.text.toUpperCase()).width * 1.12 + 4 * dpr;
      const box = [sx - tw / 2, sy - px * 0.6, sx + tw / 2, sy + px * 0.6];
      if (placed.some((b) => b[0] < box[2] && b[2] > box[0] && b[1] < box[3] && b[3] > box[1])) continue;
      placed.push(box);
      ctx.save();
      (ctx as any).letterSpacing = `${Math.round(px * 0.12)}px`;
      ctx.lineWidth = Math.max(2, px * 0.12); ctx.strokeStyle = 'rgba(12,10,8,0.45)';
      ctx.strokeText(l.text.toUpperCase(), sx, sy);
      ctx.fillStyle = l.color;
      ctx.fillText(l.text.toUpperCase(), sx, sy);
      ctx.restore();
    }
  }
}

/** Radiation trefoil: yellow disc, three black blades and a hub. */
function drawTrefoil(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.fillStyle = '#ffd400'; ctx.strokeStyle = '#1a1300'; ctx.lineWidth = Math.max(1, r * 0.12);
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#1a1300';
  for (let k = 0; k < 3; k++) {
    const a0 = -Math.PI / 2 + k * (2 * Math.PI / 3) - Math.PI / 6, a1 = a0 + Math.PI / 3;
    ctx.beginPath(); ctx.moveTo(x + Math.cos(a0) * r * 0.28, y + Math.sin(a0) * r * 0.28);
    ctx.arc(x, y, r * 0.86, a0, a1); ctx.arc(x, y, r * 0.28, a1, a0, true); ctx.closePath(); ctx.fill();
  }
  ctx.beginPath(); ctx.arc(x, y, r * 0.16, 0, Math.PI * 2); ctx.fill();
}
/** Meteorite crater: a dark pit with a ring and, while fresh, a fiery starburst. */
function drawImpact(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, glow: number) {
  if (glow > 0) {
    ctx.save(); ctx.globalAlpha *= glow;
    ctx.strokeStyle = '#ff8a2a'; ctx.lineWidth = Math.max(1, r * 0.16); ctx.lineCap = 'round';
    ctx.beginPath();
    for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5; ctx.moveTo(x + Math.cos(a) * r * 0.9, y + Math.sin(a) * r * 0.9); ctx.lineTo(x + Math.cos(a) * r * 1.6, y + Math.sin(a) * r * 1.6); }
    ctx.stroke(); ctx.restore();
  }
  ctx.fillStyle = '#2a1a12'; ctx.strokeStyle = '#e0a060'; ctx.lineWidth = Math.max(1, r * 0.18);
  ctx.beginPath(); ctx.arc(x, y, r * 0.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#5a3a22'; ctx.beginPath(); ctx.arc(x - r * 0.15, y - r * 0.15, r * 0.35, 0, Math.PI * 2); ctx.fill();
}
/** Alien artefact: a glowing cyan diamond. */
function drawArtefact(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) {
  ctx.save();
  ctx.shadowColor = '#5ff0ff'; ctx.shadowBlur = r * 1.4;
  ctx.fillStyle = '#7ff6ff'; ctx.strokeStyle = '#08323a'; ctx.lineWidth = Math.max(1, r * 0.2);
  ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r * 0.7, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r * 0.7, y); ctx.closePath();
  ctx.fill(); ctx.shadowBlur = 0; ctx.stroke();
  ctx.restore();
}
