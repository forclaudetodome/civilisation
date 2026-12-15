"""
Builds the compact real-Earth data used by the "Real Earth" scenario.

Inputs (download into a cache directory, then pass it as the first argument):
  earth-topography-10arcmin.nc   ETOPO1 ice-surface topography resampled to 10 arc-minutes by
                                 Fatiando a Terra (CC-BY 4.0; ETOPO1 itself is public domain, NOAA NCEI).
                                 https://github.com/fatiando-data/earth-topography-10arcmin/releases/download/v1/earth-topography-10arcmin.nc
  countries-50m.json             Natural Earth 1:50m admin-0 countries (public domain), as TopoJSON from the
                                 world-atlas npm package v2.0.2 (ISC): https://registry.npmjs.org/world-atlas/-/world-atlas-2.0.2.tgz

Outputs (TypeScript modules with base64 payloads) in src/sim/earth/data/.
Grid: 720 x 360 cells of 0.5 degrees, row 0 at 90N, column 0 at 180W.

Requires: python3, numpy, h5py, shapely>=2.
"""
import base64, json, os, sys
import numpy as np
import h5py
import shapely

CACHE = sys.argv[1]
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'src', 'sim', 'earth', 'data')
GW, GH = 720, 360

# --------------------------------------------------------------------------- terrain
def terrain():
    f = h5py.File(os.path.join(CACHE, 'earth-topography-10arcmin.nc'), 'r')
    topo = f['topography'][:].astype(np.float32)  # (1081, 2161), lat -90..90, lon -180..180
    topo = topo[::-1, :2160]                       # north first, drop duplicate 180E column
    topo = topo[:1080]                             # 1080 rows; 3x3 samples per 0.5 deg cell
    blk = topo.reshape(GH, 3, GW, 3).transpose(0, 2, 1, 3).reshape(GH, GW, 9)
    land = blk > 0
    land_frac = land.mean(axis=2)
    land_mean = np.where(land.any(axis=2), np.where(land, blk, 0).sum(axis=2) / np.maximum(1, land.sum(axis=2)), 0)
    water_mean = np.where((~land).any(axis=2), np.where(~land, blk, 0).sum(axis=2) / np.maximum(1, (~land).sum(axis=2)), 0)
    # land elevation code: 0..255 over sqrt(0..6500 m); water depth code 0..255 over sqrt(0..8000 m)
    lcode = np.clip(np.round(np.sqrt(np.clip(land_mean, 0, 6500) / 6500) * 255), 0, 255).astype(np.uint8)
    wcode = np.clip(np.round(np.sqrt(np.clip(-water_mean, 0, 8000) / 8000) * 255), 0, 255).astype(np.uint8)
    fcode = np.round(land_frac * 9).astype(np.uint8)  # ninths of the cell that are land
    return fcode, lcode, wcode, land_frac

# --------------------------------------------------------------------------- modern countries
def topo_geoms(path):
    """Decode a TopoJSON file (world-atlas) into (name, shapely geometry) pairs."""
    d = json.load(open(path))
    sx, sy = d['transform']['scale']
    tx, ty = d['transform']['translate']
    arcs = []
    for arc in d['arcs']:
        x = y = 0
        pts = []
        for dx, dy in arc:
            x += dx; y += dy
            pts.append((x * sx + tx, y * sy + ty))
        arcs.append(pts)
    def ring(idx):
        pts = []
        for a in idx:
            seg = arcs[a] if a >= 0 else arcs[~a][::-1]
            pts += seg if not pts else seg[1:]
        return pts
    out = []
    for g in d['objects']['countries']['geometries']:
        polys = []
        if g['type'] == 'Polygon':
            polys = [g['arcs']]
        elif g['type'] == 'MultiPolygon':
            polys = g['arcs']
        geoms = []
        for poly in polys:
            rings = [ring(r) for r in poly]
            if len(rings[0]) >= 4:
                geoms.append(shapely.Polygon(rings[0], [r for r in rings[1:] if len(r) >= 4]))
        if geoms:
            geom = shapely.make_valid(shapely.MultiPolygon(geoms) if len(geoms) > 1 else geoms[0])
            out.append((g['properties']['name'], geom))
    return out

def countries(land_frac):
    feats = topo_geoms(os.path.join(CACHE, 'countries-50m.json'))
    feats.sort(key=lambda f: -f[1].area)
    names = [n for n, _ in feats]
    grid = np.full((GH, GW), -1, np.int32)
    lons = -180 + 0.25 + 0.5 * np.arange(GW)
    lats = 90 - 0.25 - 0.5 * np.arange(GH)
    for k, (name, g) in enumerate(feats):
        minx, miny, maxx, maxy = g.bounds
        x0, x1 = max(0, int((minx + 180) / 0.5) - 1), min(GW, int((maxx + 180) / 0.5) + 2)
        y0, y1 = max(0, int((90 - maxy) / 0.5) - 1), min(GH, int((90 - miny) / 0.5) + 2)
        X, Y = np.meshgrid(lons[x0:x1], lats[y0:y1])
        inside = shapely.contains_xy(g, X, Y)
        if not inside.any():
            rp = g.representative_point()
            cx, cy = min(GW - 1, int((rp.x + 180) / 0.5)), min(GH - 1, int((90 - rp.y) / 0.5))
            grid[cy, cx] = k
            continue
        grid[y0:y1, x0:x1][inside] = k
    # land cells just outside the coastline take the nearest country
    landmask = land_frac > 0.2
    for _ in range(4):
        miss = landmask & (grid < 0)
        if not miss.any():
            break
        src = grid.copy()
        for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)):
            sh = np.roll(np.roll(src, dy, 0), dx, 1)
            take = miss & (grid < 0) & (sh >= 0)
            grid[take] = sh[take]
    runs = []
    flat = (grid + 1).ravel()
    i, n = 0, flat.size
    while i < n:
        j = i
        while j < n and flat[j] == flat[i] and j - i < 65535:
            j += 1
        runs += [int(flat[i]), j - i]
        i = j
    return names, np.array(runs, dtype=np.uint16)

def b64(a):
    return base64.b64encode(a.tobytes()).decode('ascii')

def main():
    os.makedirs(OUT, exist_ok=True)
    fcode, lcode, wcode, land_frac = terrain()
    with open(os.path.join(OUT, 'terrain.ts'), 'w') as f:
        f.write('// Generated by scripts/earth/prepare_earth_data.py. Do not edit.\n')
        f.write('// ETOPO1 (NOAA NCEI, public domain) via Fatiando a Terra earth-topography-10arcmin (CC-BY 4.0), resampled to 0.5 degrees.\n')
        f.write(f'export const GW = {GW}, GH = {GH};\n')
        f.write(f"export const LAND_NINTHS = '{b64(fcode)}';\n")
        f.write(f"export const LAND_ELEV = '{b64(lcode)}';\n")
        f.write(f"export const WATER_DEPTH = '{b64(wcode)}';\n")
    names, rle = countries(land_frac)
    with open(os.path.join(OUT, 'countries.ts'), 'w') as f:
        f.write('// Generated by scripts/earth/prepare_earth_data.py. Do not edit.\n')
        f.write('// Natural Earth 1:50m admin-0 countries (public domain) via the world-atlas package (ISC), rasterised to 0.5 degrees.\n')
        f.write(f'export const COUNTRIES: string[] = {json.dumps(names, ensure_ascii=False)};\n')
        f.write(f"export const RLE = '{b64(rle)}';\n")
    print('countries', len(names), 'runs', rle.size // 2)

main()
