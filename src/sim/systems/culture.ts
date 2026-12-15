import type { Ctx } from '../context';
import type { Culture } from '../state';
import { makeLanguage, mutateLanguage, placeName } from '../names';
import { civColor } from '../identity';
import type { Rng } from '../rng';
import { dist } from '../grid';

export function newCulture(ctx: Ctx, origin: number, parent: number): Culture {
  const s = ctx.s, rng = ctx.rng;
  const par = parent >= 0 ? s.cultures[parent] : null;
  const language = par ? mutateLanguage(par.language, rng) : makeLanguage(rng);
  const traits = (par ? par.traits.map((t) => clampT(t + rng.normal() * 0.25)) : [0, 0, 0, 0, 0].map(() => clampT(rng.normal() * 0.45))) as Culture['traits'];
  const c: Culture = {
    id: s.cultures.length, name: placeName(language, rng).name.replace(/(ia|land|stan|heim)$/, '') + '', language,
    color: civColor(s.cultures.length * 3 + 1, rng), parent, origin, founded: s.year, traits,
  };
  c.name = cultureName(c, rng);
  s.cultures.push(c);
  return c;
}
const clampT = (v: number) => Math.max(-1, Math.min(1, v));
function cultureName(c: Culture, rng: Rng) {
  const base = placeName(c.language, rng).root;
  return base.charAt(0).toUpperCase() + base.slice(1) + rng.pick(['ic', 'an', 'ish', 'ese', 'i', 'ar']);
}

/**
 * CULTURAL DIVERGENCE. Populations far from their culture's homeland, and not ruled by a state
 * of that culture, drift apart: every decade such regions may found a daughter culture with a
 * mutated language and shifted values, which then spreads to nearby regions of the parent culture.
 */
export function cultureDivergence(ctx: Ctx) {
  const s = ctx.s, pr = s.prov, geo = s.world.provinces, W = s.world.W;
  const P = geo.length;
  for (let p = 0; p < P; p++) {
    const c = pr.culture[p];
    if (c < 0 || pr.pop[p] < 500) continue;
    const cul = s.cultures[c];
    const o = geo[cul.origin];
    const d = dist(geo[p].cx, geo[p].cy, o.cx, o.cy, W);
    const own = pr.owner[p];
    const ruledByKin = own >= 0 && s.civs[own].culture === c;
    const age = s.year - cul.founded;
    if (d < 22 || ruledByKin || age < 300) continue;
    if (!ctx.rng.chance(0.012 * Math.min(2, d / 30))) continue;
    const nc = newCulture(ctx, p, c);
    // spread to connected regions of the parent culture that are nearer to p than to the old origin
    const q = [p];
    pr.culture[p] = nc.id;
    for (let h = 0; h < q.length && q.length < 25; h++) {
      for (const n of geo[q[h]].neighbors) {
        if (pr.culture[n] !== c) continue;
        const dn = dist(geo[n].cx, geo[n].cy, geo[p].cx, geo[p].cy, W);
        const dold = dist(geo[n].cx, geo[n].cy, o.cx, o.cy, W);
        if (dn < dold * 0.8 && dn < 14) { pr.culture[n] = nc.id; q.push(n); }
      }
    }
  }
}

/** Slow assimilation of minority regions to the ruling culture of their state. */
export function assimilation(ctx: Ctx) {
  const s = ctx.s, pr = s.prov;
  for (let p = 0; p < pr.pop.length; p++) {
    const own = pr.owner[p];
    if (own < 0 || pr.pop[p] <= 0) continue;
    const civ = s.civs[own];
    if (pr.culture[p] === civ.culture || pr.culture[p] < 0) { if (pr.culture[p] < 0) pr.culture[p] = civ.culture; continue; }
    // larger, urbanised, connected states assimilate faster; per decade chance
    const rate = 0.01 + pr.infra[p] * 0.03 + pr.urban[p] * 0.03;
    if (ctx.rng.chance(rate)) pr.culture[p] = civ.culture;
  }
}
