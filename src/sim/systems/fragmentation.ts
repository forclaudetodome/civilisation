import type { Ctx } from '../context';
import type { Civ, GovType } from '../state';
import { dist } from '../grid';
import { createCiv, ensureCityName } from './polity';
import { adminCapacity } from './economy';
import { declareWar } from './war';
import { invalidateAdjacency, rel } from './relations';

/**
 * FRAGMENTATION, SUCCESSOR STATES AND COLONIES.
 *
 * - Secession: unstable states (stability < 0.4) may lose a cluster of outlying regions, preferring
 *   regions far from the capital, of another culture, or overseas. The breakaway state either leaves
 *   peacefully (very weak parent) or fights a war of independence.
 * - Collapse: a large state with stability < 0.13 can shatter into 2–6 successor states.
 * - Civil war: a revolution in a large state can split it; the old regime holds the far half.
 * - Vassal revolts: a vassal grown strong and resentful rises against its overlord.
 * - Colonisation: ocean-going states (navigation ≥ 40) claim unclaimed or thinly held coastal land
 *   overseas. Colonies count at 30% towards administrative load. Colonies later seek independence,
 *   much more often from the Modern era on (decolonisation).
 */

function pickGov(parent: Civ, colonial: boolean): GovType {
  if (parent.era >= 7) return colonial || parent.government === 'democracy' ? 'republic' : parent.government === 'tribal' ? 'chiefdom' : parent.government;
  if (parent.era >= 2) return parent.government === 'empire' ? 'monarchy' : parent.government === 'tribal' ? 'chiefdom' : parent.government;
  return 'chiefdom';
}

/** Create a successor state from `provs` of `parent`. */
export function spawnSuccessor(ctx: Ctx, parent: Civ, provs: number[], gov?: GovType): Civ | null {
  const s = ctx.s, pr = s.prov;
  const own = provs.filter((p) => pr.owner[p] === parent.id && p !== parent.capital);
  if (!own.length) return null;
  let cap = own[0];
  for (const p of own) if (pr.pop[p] > pr.pop[cap]) cap = p;
  const culture = pr.culture[cap] >= 0 ? pr.culture[cap] : parent.culture;
  const colonial = own.some((p) => pr.colony[p]);
  const civ = createCiv(ctx, cap, { parent: parent.id, culture, government: gov ?? pickGov(parent, colonial) });
  for (const p of own) { pr.owner[p] = civ.id; pr.controller[p] = -1; pr.colony[p] = 0; if (pr.pop[p] > 2000) ensureCityName(ctx, p); }
  const share = own.reduce((a, p) => a + pr.pop[p], 0) / Math.max(1, parent.pop);
  civ.treasury = parent.treasury * share; parent.treasury -= civ.treasury;
  civ.stability = 0.5; civ.legitimacy = 0.45; civ.satisfaction = 0.55;
  civ.milStock = parent.milStock * share * 0.8; parent.milStock *= 1 - share;
  // weapons based on the breakaway territory go with it
  if (parent.warheads > 0) { const w = Math.floor(parent.warheads * share * 0.6); civ.warheads = w; parent.warheads -= w; }
  civ.expectations = parent.expectations; civ.livingStd = parent.livingStd;
  rel(s, civ.id, parent.id).opinion = -0.4;
  invalidateAdjacency(s);
  return civ;
}

/** Connected cluster of `civ`'s regions grown from `seed`, up to `max` regions, never including the capital. */
function cluster(ctx: Ctx, civ: Civ, seed: number, max: number, sameCulture: boolean): number[] {
  const s = ctx.s, pr = s.prov, geo = s.world.provinces;
  const out = [seed], seen = new Set([seed]);
  for (let i = 0; i < out.length && out.length < max; i++) {
    for (const n of geo[out[i]].neighbors) {
      if (seen.has(n) || pr.owner[n] !== civ.id || n === civ.capital) continue;
      if (sameCulture && pr.culture[n] !== pr.culture[seed]) continue;
      seen.add(n); out.push(n);
      if (out.length >= max) break;
    }
  }
  return out;
}

export function fragmentationSystem(ctx: Ctx) {
  const s = ctx.s, rng = ctx.rng, pr = s.prov, geo = s.world.provinces, W = s.world.W;
  const P = pr.owner.length;
  const count = s.civs.length;
  for (let id = 0; id < count; id++) {
    const civ = s.civs[id];
    if (!civ.alive || civ.provinces < 4) continue;
    const cap = geo[civ.capital];
    // vassal revolt
    if (civ.overlord >= 0) {
      const o = s.civs[civ.overlord];
      const r = rel(s, civ.id, o.id);
      if (o.alive && civ.atWar === 0 && r.opinion < 0 && civ.military > 0.7 * o.military && rng.chance(0.03)) declareWar(ctx, civ, o, 'liberation');
      continue;
    }
    const stab = civ.stability;
    const load = civ.provinces / Math.max(1, adminCapacity(civ));
    // collapse
    if (stab < 0.13 && civ.provinces >= 12 && rng.chance(0.06)) {
      const mine: number[] = [];
      for (let p = 0; p < P; p++) if (pr.owner[p] === civ.id) mine.push(p);
      const k = Math.max(2, Math.min(6, Math.round(mine.length / 8)));
      const seeds: number[] = [];
      for (let i = 0; i < k; i++) {
        let best = -1, bd = -1;
        for (let t = 0; t < 30; t++) {
          const p = mine[rng.int(0, mine.length)];
          let md = dist(geo[p].cx, geo[p].cy, cap.cx, cap.cy, W);
          for (const q of seeds) md = Math.min(md, dist(geo[p].cx, geo[p].cy, geo[q].cx, geo[q].cy, W));
          if (md > bd && p !== civ.capital) { bd = md; best = p; }
        }
        if (best >= 0 && !seeds.includes(best)) seeds.push(best);
      }
      const groups = seeds.map(() => [] as number[]);
      for (const p of mine) {
        let gi = -1, bd = dist(geo[p].cx, geo[p].cy, cap.cx, cap.cy, W) * 0.9; // the core stays with the capital
        seeds.forEach((q, i) => { const d = dist(geo[p].cx, geo[p].cy, geo[q].cx, geo[q].cy, W); if (d < bd) { bd = d; gi = i; } });
        if (gi >= 0) groups[gi].push(p);
      }
      const names: string[] = [];
      for (const g of groups) { const c = spawnSuccessor(ctx, civ, g); if (c) names.push(c.name); }
      if (names.length) {
        civ.stability = 0.35; civ.legitimacy = 0.3;
        ctx.emit('civ', 3, `Collapse of ${civ.name}`, `${civ.name} disintegrates. Successor states: ${names.join(', ')}.`, [civ.id], civ.capital);
      }
      continue;
    }
    // secession
    if (stab < 0.4 && civ.provinces >= 6 && rng.chance(0.012 * ((0.4 - stab) / 0.4) * (1 + Math.max(0, load - 1)))) {
      let seed = -1, bs = -1;
      for (let p = 0; p < P; p++) {
        if (pr.owner[p] !== civ.id || p === civ.capital) continue;
        const d = dist(geo[p].cx, geo[p].cy, cap.cx, cap.cy, W);
        const sc = d / 10 + (pr.culture[p] !== civ.culture ? 1.5 : 0) + pr.colony[p] * 1.5 + rng.next() * 0.5;
        if (sc > bs) { bs = sc; seed = p; }
      }
      if (seed < 0) continue;
      const max = Math.max(1, Math.round(civ.provinces * rng.range(0.1, 0.3)));
      const region = cluster(ctx, civ, seed, max, pr.culture[seed] !== civ.culture);
      const rebel = spawnSuccessor(ctx, civ, region);
      if (!rebel) continue;
      if (stab < 0.15 || civ.atWar > 0 || rng.chance(0.25)) {
        ctx.emit('civ', 3, `${rebel.name} breaks away from ${civ.name}`, `Weakened by unrest, ${civ.name} cannot stop ${region.length} outlying region${region.length > 1 ? 's' : ''} from declaring independence as ${rebel.name}.`, [civ.id, rebel.id], rebel.capital);
      } else {
        ctx.emit('civ', 2, `${rebel.name} declares independence`, `Regions of ${civ.name} rise in revolt and proclaim ${rebel.name}.`, [civ.id, rebel.id], rebel.capital);
        declareWar(ctx, rebel, civ, 'independence');
      }
      continue;
    }
    // colonial independence (grouped by landmass)
    if (civ.era >= 7 && s.year % 5 === 0) {
      const byCont = new Map<number, number[]>();
      for (let p = 0; p < P; p++) if (pr.owner[p] === civ.id && pr.colony[p]) {
        const k = geo[p].continent; let a = byCont.get(k); if (!a) byCont.set(k, (a = [])); a.push(p);
      }
      for (const [, provs] of byCont) {
        const pop = provs.reduce((a, p) => a + pr.pop[p], 0);
        if (pop < 3e5) continue;
        const wave = civ.era >= 9 ? 0.06 : 0.012;
        if (!rng.chance(wave * (1 + 2 * (1 - stab)) * Math.min(2, pop / Math.max(1, civ.pop) * 4))) continue;
        const nation = spawnSuccessor(ctx, civ, provs, 'republic');
        if (!nation) continue;
        if (['democracy', 'federation', 'republic'].includes(civ.government) && rng.chance(0.5)) {
          ctx.emit('civ', 3, `${nation.name} gains independence`, `${civ.name} grants independence to its colony, which becomes ${nation.name}.`, [civ.id, nation.id], nation.capital);
        } else {
          ctx.emit('civ', 3, `${nation.name} declares independence`, `Colonists and natives in ${civ.adjective} lands overseas proclaim ${nation.name}.`, [civ.id, nation.id], nation.capital);
          declareWar(ctx, nation, civ, 'independence');
        }
        break;
      }
    }
  }
}

/** A revolution in a large state may split it: the old regime keeps the far side of the country. */
export function maybeCivilWar(ctx: Ctx, civ: Civ, oldGov: GovType) {
  const s = ctx.s, rng = ctx.rng, pr = s.prov, geo = s.world.provinces, W = s.world.W;
  if (civ.provinces < 10 || civ.atWar > 0 || !rng.chance(0.4)) return;
  const cap = geo[civ.capital];
  let far = -1, fd = -1;
  for (let p = 0; p < pr.owner.length; p++) if (pr.owner[p] === civ.id) { const d = dist(geo[p].cx, geo[p].cy, cap.cx, cap.cy, W); if (d > fd) { fd = d; far = p; } }
  if (far < 0) return;
  const g = geo[far];
  const half: number[] = [];
  for (let p = 0; p < pr.owner.length; p++) {
    if (pr.owner[p] !== civ.id || p === civ.capital) continue;
    if (dist(geo[p].cx, geo[p].cy, g.cx, g.cy, W) < dist(geo[p].cx, geo[p].cy, cap.cx, cap.cy, W) * 0.9) half.push(p);
  }
  if (half.length < 3) return;
  const rival = spawnSuccessor(ctx, civ, half, oldGov);
  if (!rival) return;
  declareWar(ctx, rival, civ, 'civil');
}

/** Ocean-going states found overseas colonies. */
export function colonisationSystem(ctx: Ctx) {
  const s = ctx.s, rng = ctx.rng, pr = s.prov, geo = s.world.provinces, W = s.world.W;
  let coastal: number[] | null = null;
  for (const civ of s.civs) {
    if (!civ.alive || civ.overlord >= 0 || civ.fx.navRange < 40 || civ.era < 6 || civ.stability < 0.35) continue;
    if (!rng.chance(0.08)) continue;
    coastal ??= geo.filter((g) => g.coastal).map((g) => g.id);
    const ports: number[] = [];
    for (let p = 0; p < pr.owner.length; p++) if (pr.owner[p] === civ.id && geo[p].coastal) ports.push(p);
    if (!ports.length) continue;
    const cap = geo[civ.capital];
    let best = -1, bs = 0;
    for (let t = 0; t < 60; t++) {
      const q = coastal[rng.int(0, coastal.length)];
      if (pr.owner[q] >= 0 || pr.capacity[q] < 1000 || geo[q].temp < -5) continue;
      const dc = dist(geo[q].cx, geo[q].cy, cap.cx, cap.cy, W);
      if (dc < 12 || geo[q].continent === cap.continent && dc < 40) continue;
      let dp = Infinity;
      for (let k = 0; k < Math.min(6, ports.length); k++) { const p = ports[rng.int(0, ports.length)]; dp = Math.min(dp, dist(geo[p].cx, geo[p].cy, geo[q].cx, geo[q].cy, W)); }
      if (dp > civ.fx.navRange) continue;
      let dep = 0; for (const d of geo[q].deposits) dep += d;
      const sc = pr.capacity[q] * (1 + dep * 0.002) / (1 + dp * 0.02) * (pr.pop[q] > 20000 ? 0.3 : 1);
      if (sc > bs) { bs = sc; best = q; }
    }
    if (best < 0) continue;
    const firstHere = !Array.from(pr.owner).some((o, p) => o === civ.id && geo[p].continent === geo[best].continent);
    pr.owner[best] = civ.id; pr.colony[best] = 1;
    if (pr.culture[best] < 0 || pr.pop[best] < 100) pr.culture[best] = civ.culture;
    const settlers = Math.min(3000, civ.pop * 0.0005);
    pr.pop[best] += settlers; pr.farming[best] = Math.max(pr.farming[best], 0.6);
    ensureCityName(ctx, best);
    if (firstHere) ctx.emit('civ', 2, `${civ.name} founds a colony at ${s.cityNames[best] || 'a distant shore'}`, `${civ.adjective} ships establish a settlement overseas.`, [civ.id], best);
  }
}
