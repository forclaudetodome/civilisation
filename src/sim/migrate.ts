import { SAVE_FORMAT_VERSION } from '../config';
import { TECH_COUNT } from './techs';
import { computeFx } from './systems/technology';
import { emptyNuclear, type SimState } from './state';

/**
 * Bring a saved world up to the current save format where that is possible.
 * Format 6 → 7 (future era, nuclear weapons, world shocks): technologies were appended, so technology
 * arrays are padded; new fields start empty.
 */
export function migrateState(st: any): any {
  if (!st || st.version !== 6) return st;
  const s = st as SimState;
  const pad = <T extends Uint8Array | Float32Array>(a: T, C: new (n: number) => T): T => { const b = new C(TECH_COUNT); b.set(a.subarray(0, TECH_COUNT)); return b; };
  for (const c of s.civs) {
    c.techs = pad(c.techs, Uint8Array); c.banned = pad(c.banned, Uint8Array); c.research = pad(c.research, Float32Array);
    c.warheads = 0; c.nuclearSince = null; c.xenoAccess = 0;
    c.series.warheads = c.series.year.map(() => 0);
    c.fx = computeFx(c);
  }
  s.prov.fallout = new Float32Array(s.prov.pop.length);
  s.climate.soot = 0; s.climate.winter = 0; s.climate.engineered = 0;
  s.series.warheads = s.series.year.map(() => 0);
  s.treaties = []; s.strikes = []; s.artefacts = []; s.nuclear = emptyNuclear();
  s.version = SAVE_FORMAT_VERSION;
  return s;
}
