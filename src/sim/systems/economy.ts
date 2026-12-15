import type { Ctx } from '../context';
import type { Civ, SimState } from '../state';
import { GOVS, eraTaxFactor } from '../government';
import { RES_COUNT, Res } from '../types';
import { contactsOf, computeFx } from './technology';

/**
 * ECONOMY
 * Output per region = food value + non-agricultural output.
 *   food value = food produced × $220 per person-year.
 *   Non-agricultural output uses a Cobb–Douglas production function
 *     Y = A · K^α · (L·h)^(1−α),  α = 0.33,  A = (Π·B)^(1−α) / k*^α
 *   chosen so that at the steady-state capital/output ratio k* = 1.25 each effective worker
 *   produces Π·B with B = $420. Π (productivity) comes from technology × energy access ×
 *   infrastructure × stability × (1 − war damage); h = 1 + 0.08·schooling years (human capital).
 * Capital accumulates from savings (5–20% of GDP by era) and depreciates 5% a year, so output
 * converges to a technology-determined level instead of growing forever; growth beyond that
 * requires new technology, education, infrastructure or trade.
 * Workers only find non-farm jobs where there is capital to employ them; the remainder are unemployed.
 */
export const FOOD_PRICE = 220;
export const BASE_Y = 450;
/** Productivity gained from each energy regime (muscle → water/wind → coal → oil/electric → nuclear/renewable → fusion). */
export const ENERGY_MULT = [1, 1.05, 1.4, 1.9, 2.3, 2.8];
const ALPHA = 0.33, KSTAR = 1.25, DEPR = 0.05;
export const KSTAR_EXPORT = KSTAR;

export function savingsRate(civ: Civ): number {
  return 0.05 + (civ.era >= 7 ? 0.06 : 0) + (civ.era >= 9 ? 0.05 : 0) + (civ.government === 'socialist' ? 0.05 : 0);
}

/** Resource access: own deposits in full; contacts' deposits partially (imports). */
export function updateResources(s: SimState) {
  const pr = s.prov, geo = s.world.provinces;
  const own: number[][] = s.civs.map(() => new Array(RES_COUNT).fill(0));
  for (let p = 0; p < pr.owner.length; p++) {
    const o = pr.owner[p]; if (o < 0) continue;
    const d = geo[p].deposits;
    for (let r = 1; r < RES_COUNT; r++) own[o][r] += d[r];
  }
  for (const civ of s.civs) {
    if (!civ.alive) continue;
    const acc = own[civ.id].slice();
    for (const c of contactsOf(s, civ)) for (let r = 1; r < RES_COUNT; r++) acc[r] += own[c.id][r] * 0.3 * c.w;
    civ.resources = acc;
  }
}

export function energyFactor(civ: Civ): number {
  const t = civ.fx.energyTier;
  const R = civ.resources;
  if (t >= 4) return 1;
  if (t === 3) return (R[Res.Oil] > 0 || R[Res.Gas] > 0) ? 1 : R[Res.Coal] > 0 ? 0.85 : 0.7;
  if (t === 2) return R[Res.Coal] > 0 ? 1 : 0.75;
  return 1;
}

/**
 * ECONOMIC CRISES. Market economies (Classical era onwards) suffer occasional crises: each year a state has a
 * 1.2% chance (2.5% when its output grew fast in the previous year, a crude bubble) of losing 5–20% of output.
 * The loss fades by 20% a year. Crises spread along major trade links: each partner for whom the link is
 * worth more than 3% of its GDP catches half the shock with probability 40%.
 */
export function crisisSystem(ctx: Ctx) {
  const s = ctx.s, rng = ctx.rng;
  for (const c of s.civs) if (c.alive) c.crisis *= 0.8;
  const hit: Civ[] = [];
  for (const c of s.civs) {
    if (!c.alive || c.era < 4 || c.provinces < 3 || c.crisis > 0.03) continue;
    if (!rng.chance(c.gdpGrowth > 0.04 ? 0.025 : 0.012)) continue;
    c.crisis = 0.05 + 0.15 * rng.next();
    hit.push(c);
    const big = c.crisis > 0.12 && c.pop > 2e7;
    ctx.emit('economy', big ? 3 : 2, `Economic crisis in ${c.name}`, `${big ? 'A deep' : 'A'} ${c.era >= 8 ? 'financial' : 'commercial'} crisis wipes out about ${Math.round(c.crisis * 100)}% of ${c.adjective} output.`, [c.id], c.capital);
  }
  for (const c of hit) for (const t of s.tradeLinks) {
    if (t.a !== c.id && t.b !== c.id) continue;
    const o = s.civs[t.a === c.id ? t.b : t.a];
    if (!o.alive || o.crisis >= c.crisis * 0.5 || o.gdp <= 0 || t.volume / o.gdp < 0.03 || !rng.chance(0.4)) continue;
    o.crisis = c.crisis * 0.5;
    ctx.emit('economy', 1, `The ${c.adjective} crisis spreads to ${o.name}`, `Trade with ${c.name} carries the downturn into ${o.name}.`, [o.id, c.id], o.capital);
  }
}

export function economySystem(ctx: Ctx) {
  const s = ctx.s, pr = s.prov, geo = s.world.provinces;
  const P = geo.length;
  if (s.year % 5 === 0) updateResources(s);
  const agg = s.civs.map(() => ({ gdp: 0, food: 0, nonAg: 0, work: 0, ag: 0, emp: 0, jobsLack: 0, mining: 0, coastal: 0, pop: 0, diverse: 0 }));
  for (let p = 0; p < P; p++) {
    const pop = pr.pop[p];
    const o = pr.owner[p];
    if (pop <= 0) { pr.gdp[p] = 0; continue; }
    const foodVal = Math.min(pop * pr.foodPC[p], pop * 1.1) * FOOD_PRICE;
    if (o < 0) { pr.gdp[p] = foodVal; continue; }
    const civ = s.civs[o];
    const h = 1 + 0.08 * civ.education;
    const Pi = civ.fx.productivity * ENERGY_MULT[civ.fx.energyTier] * energyFactor(civ) * (0.75 + 0.45 * pr.infra[p]) * (0.7 + 0.3 * civ.stability) * (1 - 0.5 * pr.devastation[p]) * (1 + civ.tradeGain) * (1 - civ.crisis) * (pr.controller[p] >= 0 ? 0.6 : 1);
    const workers = pop * 0.55;
    const L = workers * (1 - pr.agShare[p]);
    const kPerJob = 0.8 * KSTAR * Pi * BASE_Y * h;
    const jobs = pr.capital[p] / kPerJob;
    const unemp = civ.era >= 6 ? Math.max(0.03, Math.min(0.45, 1 - jobs / Math.max(1, L))) : 0.02;
    const Le = L * (1 - unemp) * h;
    const A = Math.pow(Pi * BASE_Y, 1 - ALPHA) / Math.pow(KSTAR, ALPHA);
    const Y = Le > 0 ? A * Math.pow(Math.max(1, pr.capital[p]), ALPHA) * Math.pow(Le, 1 - ALPHA) : 0;
    pr.gdp[p] = foodVal + Y;
    const a = agg[o];
    a.gdp += foodVal + Y; a.food += foodVal; a.nonAg += Y; a.work += workers; a.ag += workers * pr.agShare[p]; a.emp += L * unemp;
    let dep = 0; for (let r = 1; r < RES_COUNT; r++) dep += geo[p].deposits[r];
    a.mining += dep; a.pop += pop; if (geo[p].coastal) a.coastal += pop;
    if (pr.culture[p] !== civ.culture) a.diverse += pop;
  }
  for (const civ of s.civs) {
    if (!civ.alive) continue;
    const a = agg[civ.id];
    const g = GOVS[civ.government];
    civ.gdpPrev = civ.gdp || a.gdp;
    civ.gdp = a.gdp;
    civ.gdpGrowth = civ.gdpPrev > 0 ? civ.gdp / civ.gdpPrev - 1 : 0;
    civ.gdpPC = civ.pop > 0 ? civ.gdp / civ.pop : 0;
    civ.agShare = a.work > 0 ? a.ag / a.work : 1;
    civ.unemployment = a.work > 0 ? a.emp / Math.max(1, a.work - a.ag) : 0;
    civ.diversity = a.pop > 0 ? a.diverse / a.pop : 0;
    // sector composition of non-agricultural output
    const fx = civ.fx;
    const w = [
      0,
      0.04 + 0.08 * Math.min(1, a.mining / 400) * Math.pow(fx.mining, 0.3),
      0.12 + 0.18 * Math.min(1, Math.log(fx.manufacturing) / 1.2) + (fx.energyTier >= 2 ? 0.08 : 0),
      0.08 + 0.4 * savingsRate(civ),
      0.02 + 0.025 * fx.energyTier,
      0.28 + 0.25 * civ.urban,
      0.07 + 0.08 * (a.pop > 0 ? a.coastal / a.pop : 0) + civ.tradeGain * 0.8,
      0.025 * countCat(civ, 'Computing') + 0.008 * countCat(civ, 'Communications'),
    ];
    const tw = w.reduce((x, y) => x + y, 0);
    civ.sectors = w.map((x, i) => (i === 0 ? a.food : (a.nonAg * x) / tw));
    // budget
    const taxNorm = g.tax * eraTaxFactor(civ.era);
    if (s.year > civ.policy.lockedUntil) adaptPolicy(civ, taxNorm);
    const adminCover = Math.min(1, adminCapacity(civ) / Math.max(1, civ.provinces));
    civ.revenue = civ.policy.tax * civ.gdp * g.taxEff * (0.55 + 0.45 * civ.stability) * (0.6 + 0.4 * adminCover);
    const budget = Math.max(0, civ.revenue + civ.treasury * 0.1);
    civ.treasury *= 0.9;
    const sp = civ.policy.spend;
    const int = (share: number) => (civ.gdp > 0 ? (budget * share) / civ.gdp : 0);
    // education converges towards a level set by spending intensity and the literacy ceiling
    const eduTarget = fx.literacy * (0.3 + 0.7 * Math.min(1, Math.sqrt(int(sp.education) / 0.05))) * (0.4 + 0.6 * Math.min(1, civ.urban * 2 + 0.2));
    civ.education += (eduTarget - civ.education) * 0.025;
    const wealth = Math.max(0, Math.min(1, Math.log10(Math.max(1, civ.gdpPC) / 300) / 2.3));
    const healthTarget = 0.14 * Math.min(1, Math.sqrt(int(sp.health) / 0.06)) + 0.1 * wealth;
    civ.health += (healthTarget - civ.health) * 0.05;
    civ.milStock = civ.milStock * 0.92 + budget * sp.military;
    civ.inequality = Math.max(0.05, Math.min(0.9, g.inequality + (fx.energyTier >= 2 && fx.energyTier < 4 ? 0.1 : 0) - Math.min(0.25, int(sp.welfare) * 3) + civ.policy.tax * -0.2));
    // investment & infrastructure
    const I = savingsRate(civ) * civ.gdp;
    const infraT = Math.min(1, 0.15 + 0.85 * Math.sqrt(int(sp.infrastructure) / 0.04)) * Math.min(1, 0.35 + Math.log(fx.transport) * 0.8);
    let totL = 0;
    for (let p = 0; p < P; p++) if (pr.owner[p] === civ.id) totL += pr.pop[p] * (1 - pr.agShare[p]) + pr.pop[p] * 0.02;
    for (let p = 0; p < P; p++) {
      if (pr.owner[p] !== civ.id) continue;
      const share = (pr.pop[p] * (1 - pr.agShare[p]) + pr.pop[p] * 0.02) / Math.max(1, totL);
      pr.capital[p] = pr.capital[p] * (1 - DEPR) + I * share;
      if (pr.pop[p] > 0) pr.infra[p] += (infraT - pr.infra[p]) * 0.015;
    }
    // living standards: consumption per head, food security, health
    const cons = civ.gdpPC * (1 - savingsRate(civ) - civ.policy.tax * 0.4);
    const food = a.pop > 0 ? a.food / (a.pop * FOOD_PRICE) : 1;
    civ.livingStd = Math.max(0, Math.min(1, 0.6 * Math.max(0, Math.log10(Math.max(1, cons) / 120) / 2.6) + 0.2 * Math.min(1, food) + 0.2 * fx.health));
    if (civ.expectations === 0) civ.expectations = civ.livingStd;
    civ.expectations += (civ.livingStd - civ.expectations) * 0.04;
    civ.military = Math.round(fx.military * Math.sqrt(Math.max(0, civ.milStock) * civ.pop * 0.01) / 30);
    civ.fx = computeFx(civ);
  }
  depleteResources(ctx);
}

export function adminCapacity(civ: Civ): number {
  const g = GOVS[civ.government];
  const adm = civ.policy.spend.administration;
  return civ.fx.admin * g.admin * (0.8 + 0.6 * Math.min(1, adm / 0.2)) * (1 + 0.35 * Math.log10(1 + civ.pop / 50000));
}

function countCat(civ: Civ, cat: string): number {
  return (civ as any)._cat?.[cat] ?? catCount(civ, cat);
}
import { TECHS, TECH_COUNT } from '../techs';
function catCount(civ: Civ, cat: string) { let k = 0; for (let i = 0; i < TECH_COUNT; i++) if (civ.techs[i] && TECHS[i].cat === cat) k++; return k; }

/** States adjust their own tax and budget to circumstances unless the overseer has fixed them. */
function adaptPolicy(civ: Civ, taxNorm: number) {
  const g = GOVS[civ.government];
  const p = civ.policy;
  p.tax += (taxNorm - p.tax) * 0.1;
  const target = { ...g.spend };
  if (civ.warExhaustion > 0.05 || civ.atWar > 0) target.military += 0.25;
  if (civ.stability < 0.4) { target.administration += 0.08; target.welfare += 0.05; }
  if (civ.era >= 8) { target.education += 0.05; target.health += 0.05; }
  const sum = Object.values(target).reduce((a, b) => a + b, 0);
  for (const k of Object.keys(target) as (keyof typeof target)[]) p.spend[k] += (target[k] / sum - p.spend[k]) * 0.1;
}

/** Mining draws down finite deposits in proportion to extraction activity. */
function depleteResources(ctx: Ctx) {
  const s = ctx.s, pr = s.prov, w = s.world;
  for (let p = 0; p < pr.owner.length; p++) {
    const o = pr.owner[p]; if (o < 0) continue;
    const civ = s.civs[o];
    const g = w.provinces[p];
    let tot = 0; for (let r = 1; r < RES_COUNT; r++) tot += g.deposits[r];
    if (tot <= 0) continue;
    // extraction intensity rises sharply with industrial energy use
    const rate = (0.00002 + 0.0006 * Math.max(0, civ.fx.energyTier - 1)) * civ.fx.mining * Math.min(1, pr.pop[p] / 1e5);
    if (rate <= 0) continue;
    for (let k = 0; k < g.tileCount; k++) {
      const i = w.provinceTiles[g.tileStart + k];
      const r = w.resource[i];
      if (!r || w.resourceAmt[i] <= 0) continue;
      const fuel = r === Res.Coal || r === Res.Oil || r === Res.Gas;
      const take = w.resourceAmt[i] * rate * (fuel ? 1.5 : 1) + (fuel && civ.fx.energyTier >= 2 ? 0.02 : 0);
      const before = w.resourceAmt[i];
      w.resourceAmt[i] = Math.max(0, before - take);
      g.deposits[r] = Math.max(0, g.deposits[r] - (before - w.resourceAmt[i]));
      if (w.resourceAmt[i] <= 0 && before > 0 && before > 5) {
        ctx.emit('economy', 1, `Deposit exhausted in ${civ.name}`, `A ${Res[r].toLowerCase()} deposit near ${s.cityNames[p] || 'a frontier region'} has been worked out.`, [civ.id], p);
      }
    }
  }
}
