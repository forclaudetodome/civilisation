import type { Ctx } from '../context';
import type { Civ, Relation, SimState, TradeLink } from '../state';
import { GOVS } from '../government';
import { dist } from '../grid';

/**
 * INTERNATIONAL RELATIONS: adjacency, trade networks, opinions, alliances and vassals.
 *
 * Relations are stored per pair ("a:b", a < b) and created on first contact.
 * Opinion (−1..1) drifts every five years towards a target built from shared culture and faith,
 * border friction, trade, alliances, past wars, regime similarity and militarism.
 */
export const relKey = (a: number, b: number) => (a < b ? `${a}:${b}` : `${b}:${a}`);
export function rel(s: SimState, a: number, b: number): Relation {
  const k = relKey(a, b);
  let r = s.relations[k];
  if (!r) s.relations[k] = r = { opinion: 0, alliance: false, since: 0, truceUntil: -1e9, lastWar: -1e9 };
  return r;
}
export const peekRel = (s: SimState, a: number, b: number): Relation | undefined => s.relations[relKey(a, b)];

/** Civilisations sharing a land border (weight = shared region pairs) or a short sea link within navigation range. Cached per year. */
const adjCache = new WeakMap<SimState, { year: number; adj: Map<number, Map<number, number>> }>();
export function neighboursOf(s: SimState, id: number): Map<number, number> {
  let c = adjCache.get(s);
  if (!c || c.year !== s.year) { c = { year: s.year, adj: computeAdjacency(s) }; adjCache.set(s, c); }
  return c.adj.get(id) ?? new Map();
}
/** Drop the cached adjacency (after borders change mid-year). */
export function invalidateAdjacency(s: SimState) { adjCache.delete(s); }

function computeAdjacency(s: SimState): Map<number, Map<number, number>> {
  const pr = s.prov, geo = s.world.provinces;
  const out = new Map<number, Map<number, number>>();
  const add = (a: number, b: number, w: number) => {
    let m = out.get(a); if (!m) out.set(a, (m = new Map()));
    m.set(b, (m.get(b) ?? 0) + w);
  };
  for (let p = 0; p < pr.owner.length; p++) {
    const a = pr.owner[p]; if (a < 0) continue;
    const g = geo[p];
    for (const n of g.neighbors) { const b = pr.owner[n]; if (b >= 0 && b !== a) add(a, b, 1); }
    const nav = s.civs[a].fx.navRange;
    for (let k = 0; k < g.seaLinks.length; k++) {
      if (g.seaDist[k] > nav) continue;
      const b = pr.owner[g.seaLinks[k]];
      if (b >= 0 && b !== a) { add(a, b, 0.5); add(b, a, 0.5); }
    }
  }
  return out;
}

export function atWarWith(s: SimState, a: number, b: number): boolean {
  for (const w of s.wars) {
    if (w.end !== null) continue;
    if ((w.attackers.includes(a) && w.defenders.includes(b)) || (w.attackers.includes(b) && w.defenders.includes(a))) return true;
  }
  return false;
}

export function alliesOf(s: SimState, id: number): number[] {
  const out: number[] = [];
  for (const c of s.civs) if (c.alive && c.id !== id) { const r = peekRel(s, id, c.id); if (r?.alliance) out.push(c.id); }
  return out;
}
export const vassalsOf = (s: SimState, id: number) => s.civs.filter((c) => c.alive && c.overlord === id).map((c) => c.id);

const POLICY_TRADE = { open: 1.3, normal: 1, closed: 0.15 } as const;

/**
 * TRADE (every 5 years). Gravity model between neighbours, and between ocean-going civilisations
 * with ports: volume = 0.04·√(GDP_a·GDP_b) · policies · transport · (1 + 0.5·opinion) / (1 + d/15)  (d/40 by sea).
 * Each civilisation keeps its strongest six links. Trade raises productivity:
 * gain = min(0.25, 0.6 · trade volume / GDP).
 */
export function tradeSystem(ctx: Ctx) {
  const s = ctx.s;
  if (((s.year % 5) + 5) % 5 !== 2) return;
  const geo = s.world.provinces, pr = s.prov, W = s.world.W;
  const alive = s.civs.filter((c) => c.alive && c.gdp > 0);
  const port = new Map<number, number>();
  for (let p = 0; p < pr.owner.length; p++) { const o = pr.owner[p]; if (o >= 0 && geo[p].coastal && !port.has(o)) port.set(o, p); }
  const cand = new Map<string, TradeLink>();
  const consider = (a: Civ, b: Civ, sea: boolean) => {
    if (a.id === b.id) return;
    const k = relKey(a.id, b.id);
    if (cand.has(k) || atWarWith(s, a.id, b.id)) return;
    const ga = geo[a.capital], gb = geo[b.capital];
    const d = dist(ga.cx, ga.cy, gb.cx, gb.cy, W);
    const op = peekRel(s, a.id, b.id)?.opinion ?? 0;
    const v = 0.04 * Math.sqrt(a.gdp * b.gdp) * POLICY_TRADE[a.policy.trade] * POLICY_TRADE[b.policy.trade]
      * Math.sqrt(a.fx.transport * b.fx.transport) * (1 + 0.5 * op) / (1 + d / (sea ? 40 : 15));
    cand.set(k, { a: Math.min(a.id, b.id), b: Math.max(a.id, b.id), volume: v, sea });
  };
  for (const a of alive) for (const [b] of neighboursOf(s, a.id)) if (s.civs[b].alive && s.civs[b].gdp > 0) consider(a, s.civs[b], false);
  const ocean = alive.filter((c) => c.fx.navRange >= 40 && port.has(c.id));
  for (let i = 0; i < ocean.length; i++) for (let j = i + 1; j < ocean.length; j++) {
    const pa = geo[port.get(ocean[i].id)!], pb = geo[port.get(ocean[j].id)!];
    if (dist(pa.cx, pa.cy, pb.cx, pb.cy, W) <= Math.min(ocean[i].fx.navRange, ocean[j].fx.navRange) * 2) consider(ocean[i], ocean[j], true);
  }
  const sorted = [...cand.values()].sort((x, y) => y.volume - x.volume);
  const count = new Map<number, number>();
  const links: TradeLink[] = [];
  for (const t of sorted) {
    const ca = count.get(t.a) ?? 0, cb = count.get(t.b) ?? 0;
    if (ca >= 6 || cb >= 6) continue;
    if (t.volume < 0.002 * Math.min(s.civs[t.a].gdp, s.civs[t.b].gdp)) continue;
    links.push(t); count.set(t.a, ca + 1); count.set(t.b, cb + 1);
  }
  s.tradeLinks = links;
  for (const c of s.civs) c.tradeVolume = 0;
  for (const t of links) { s.civs[t.a].tradeVolume += t.volume; s.civs[t.b].tradeVolume += t.volume; }
  for (const c of s.civs) c.tradeGain = c.alive && c.gdp > 0 ? Math.min(0.25, 0.6 * c.tradeVolume / c.gdp) : 0;
}

/** Opinion target for a pair; see module comment. */
function opinionTarget(s: SimState, a: Civ, b: Civ, r: Relation, border: number, trade: number, claims: number): number {
  let t = 0;
  // irredentism: regions of one's own people ruled by the other side
  t -= Math.min(0.35, 0.05 * claims);
  if (a.culture === b.culture) t += 0.25;
  if (a.religion >= 0 && a.religion === b.religion) t += 0.2;
  else if (a.religion >= 0 && b.religion >= 0) {
    const tol = (s.religions[a.religion].tolerance + s.religions[b.religion].tolerance) / 2;
    t -= 0.2 * (1 - tol);
  }
  t -= Math.min(0.4, 0.05 * border);
  t += Math.min(0.3, 3 * trade / Math.max(1, Math.min(a.gdp, b.gdp)));
  if (r.alliance) t += 0.15;
  t -= 0.5 * Math.exp(-(s.year - r.lastWar) / 60);
  const free = (c: Civ) => ['democracy', 'federation', 'republic'].includes(c.government);
  if (free(a) && free(b)) t += 0.15;
  t -= 0.2 * (GOVS[a.government].militarism + GOVS[b.government].militarism) / 2;
  if (a.overlord === b.id || b.overlord === a.id) t -= 0.1;
  return t;
}

/** DIPLOMACY: opinions (every 5 years), alliances, vassal tribute, vassal annexation. */
export function diplomacySystem(ctx: Ctx) {
  const s = ctx.s, rng = ctx.rng;
  if (((s.year % 5) + 5) % 5 === 3) {
    const tradeOf = new Map<string, number>();
    for (const t of s.tradeLinks) tradeOf.set(relKey(t.a, t.b), t.volume);
    const done = new Set<string>();
    const held = culturalHoldings(s);
    for (const a of s.civs) {
      if (!a.alive) continue;
      const pairs = new Map(neighboursOf(s, a.id));
      for (const t of s.tradeLinks) { if (t.a === a.id) pairs.set(t.b, pairs.get(t.b) ?? 0); if (t.b === a.id) pairs.set(t.a, pairs.get(t.a) ?? 0); }
      for (const [bid, border] of pairs) {
        const key = relKey(a.id, bid);
        if (done.has(key)) continue;
        done.add(key);
        const b = s.civs[bid]; if (!b.alive) continue;
        const r = rel(s, a.id, b.id);
        const target = opinionTarget(s, a, b, r, border, tradeOf.get(key) ?? 0, claimsOf(held, a, b) + claimsOf(held, b, a));
        r.opinion = Math.max(-1, Math.min(1, r.opinion + (target - r.opinion) * 0.3 + rng.normal() * 0.05));
        const allies = (id: number) => alliesOf(s, id).length;
        if (!r.alliance && r.opinion > 0.4 && !atWarWith(s, a.id, b.id) && a.overlord < 0 && b.overlord < 0
          && allies(a.id) < 4 && allies(b.id) < 4 && rng.chance(0.15)) {
          r.alliance = true; r.since = s.year;
          ctx.emit('diplomacy', 2, `${a.name} and ${b.name} form an alliance`, `Shared interests bring the ${a.adjective} and ${b.adjective} states into a defensive alliance.`, [a.id, b.id], a.capital);
        } else if (r.alliance && r.opinion < 0.1) {
          r.alliance = false;
          ctx.emit('diplomacy', 2, `The ${a.adjective}–${b.adjective} alliance ends`, `Relations between ${a.name} and ${b.name} have cooled and their alliance lapses.`, [a.id, b.id], a.capital);
        }
      }
    }
    // forget relations of long-dead civilisations
    if (((s.year % 50) + 50) % 50 === 3) for (const k of Object.keys(s.relations)) {
      const [x, y] = k.split(':').map(Number);
      if (!s.civs[x].alive || !s.civs[y].alive) {
        const died = Math.max(s.civs[x].died ?? s.year, s.civs[y].died ?? s.year);
        if (s.year - died > 50) delete s.relations[k];
      }
    }
  }
  // vassals: tribute, peaceful integration
  for (const v of s.civs) {
    if (!v.alive || v.overlord < 0) continue;
    const o = s.civs[v.overlord];
    if (!o.alive) { v.overlord = -1; continue; }
    const tribute = 0.15 * v.revenue;
    v.treasury -= tribute; o.treasury += tribute;
    const r = rel(s, v.id, o.id);
    // emancipation: free states let vassals go; any overlord may release one that has grown strong
    const free = ['democracy', 'federation', 'republic'].includes(o.government);
    if (s.year - r.since > 30 && v.culture !== o.culture && rng.chance((free ? 0.006 : 0.001) + (v.military > 0.5 * o.military ? 0.006 : 0))) {
      v.overlord = -1;
      r.opinion = Math.max(r.opinion, 0.2);
      ctx.emit('diplomacy', 2, `${v.name} regains full sovereignty`, `${o.name} releases ${v.name} from vassalage${free ? ' under pressure from its own citizens' : ''}.`, [v.id, o.id], v.capital);
      continue;
    }
    if (v.culture === o.culture && r.opinion > 0.4 && s.year - r.since > 50 && rng.chance(0.01)) {
      for (let p = 0; p < s.prov.owner.length; p++) if (s.prov.owner[p] === v.id) s.prov.owner[p] = o.id;
      ctx.emit('diplomacy', 2, `${o.name} absorbs ${v.name}`, `After generations as a loyal vassal, ${v.name} is peacefully integrated into ${o.name}.`, [o.id, v.id], v.capital);
      v.overlord = -1;
    }
  }
}

/** For each civilisation, how many of its regions belong to each culture. */
export function culturalHoldings(s: SimState): Map<number, Map<number, number>> {
  const out = new Map<number, Map<number, number>>();
  const pr = s.prov;
  for (let p = 0; p < pr.owner.length; p++) {
    const o = pr.owner[p], cu = pr.culture[p];
    if (o < 0 || cu < 0 || pr.pop[p] <= 0) continue;
    let m = out.get(o);
    if (!m) out.set(o, (m = new Map()));
    m.set(cu, (m.get(cu) ?? 0) + 1);
  }
  return out;
}
/** Regions of a's ruling culture held by b (a "claim" when the cultures differ). */
export function claimsOf(held: Map<number, Map<number, number>>, a: Civ, b: Civ): number {
  if (a.culture === b.culture) return 0;
  return held.get(b.id)?.get(a.culture) ?? 0;
}

/** Make `vassal` a vassal of `overlord`; it leaves its alliances. */
export function makeVassal(s: SimState, vassal: Civ, overlord: Civ) {
  vassal.overlord = overlord.id;
  for (const a of alliesOf(s, vassal.id)) rel(s, vassal.id, a).alliance = false;
  for (const v of vassalsOf(s, vassal.id)) s.civs[v].overlord = overlord.id;
  const r = rel(s, vassal.id, overlord.id);
  r.since = s.year;
}
