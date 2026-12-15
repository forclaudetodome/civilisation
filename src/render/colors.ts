/** Colour scales for thematic map layers. */
export type RGB = [number, number, number];
export function lerpRGB(stops: RGB[], t: number): RGB {
  t = Math.max(0, Math.min(1, t));
  const f = t * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(f));
  const u = f - i;
  const a = stops[i], b = stops[i + 1];
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u];
}
export const SCALE_TEMP: RGB[] = [[49, 54, 149], [69, 117, 180], [145, 191, 219], [235, 235, 220], [254, 200, 120], [244, 109, 67], [165, 0, 38]];
export const SCALE_RAIN: RGB[] = [[196, 160, 110], [230, 214, 160], [160, 200, 140], [70, 160, 150], [40, 100, 170], [30, 50, 120]];
/** Sequential scale for densities & development (light→dark warm). */
export const SCALE_SEQ: RGB[] = [[252, 244, 216], [250, 210, 140], [240, 150, 80], [210, 80, 60], [140, 30, 70], [70, 10, 70]];
export const SCALE_ECON: RGB[] = [[240, 236, 214], [190, 220, 170], [110, 190, 140], [40, 150, 130], [20, 100, 120], [15, 55, 95]];
export const SCALE_TECH: RGB[] = [[235, 230, 245], [190, 180, 230], [140, 130, 210], [100, 90, 190], [70, 50, 160], [40, 20, 110]];
/** Diverging scale for temperature change: blue (cooling) – neutral grey – red (warming). */
export const SCALE_ANOM: RGB[] = [[37, 99, 178], [130, 170, 215], [226, 226, 222], [240, 160, 110], [190, 40, 40]];
/** Environmental damage: pale – olive – brown. */
export const SCALE_ENV: RGB[] = [[236, 232, 210], [205, 190, 120], [165, 120, 60], [110, 60, 35]];
/** Nuclear arsenals: pale – amber – deep red. */
export const SCALE_NUKE: RGB[] = [[245, 225, 190], [240, 170, 90], [215, 90, 50], [150, 25, 35]];
/** Radioactive fallout: sickly yellow-green. */
export const SCALE_FALLOUT: RGB[] = [[225, 235, 140], [180, 220, 60], [110, 170, 30]];
export const rgbStr = (c: RGB, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
export function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
