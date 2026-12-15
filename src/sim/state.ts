import type { World, WorldSettings } from './types';
import type { Language } from './names';
import type { FlagSpec } from './identity';
import type { Fx } from './fx';
import { generateWorld } from './worldgen';
import { SAVE_FORMAT_VERSION } from '../config';

/**
 * Per-region dynamic state, stored as parallel typed arrays (structure of arrays) for speed
 * and compact saves. Index = province id.
 */
export interface ProvState {
  pop: Float64Array;        // people
  farming: Float32Array;    // 0..1 share of subsistence from agriculture (vs foraging)
  urban: Float32Array;      // 0..1 urban share
  owner: Int16Array;        // civ id or -1
  culture: Int16Array;      // culture id or -1 (uninhabited)
  infra: Float32Array;      // 0..1 infrastructure / settled improvement
  devastation: Float32Array;// 0..1 recent war/disaster damage
  degradation: Float32Array;// 0..1 long-run environmental degradation
  foodPC: Float32Array;     // food per capita last year (1 = adequate)
  capacity: Float32Array;   // food carrying capacity (people)
  agShare: Float32Array;    // share of workers in food production
  births: Float32Array;     // per person per year
  deaths: Float32Array;
  migration: Float32Array;  // net migrants last year
  settled: Int32Array;      // year a permanent settlement was founded (or MIN for none)
  droughtYears: Uint8Array;
  religion: Int16Array;     // religion id, -1 = folk/animist traditions
  capital: Float32Array;    // physical capital stock ($)
  gdp: Float32Array;        // output last year ($)
  controller: Int16Array;   // occupying civ during a war, -1 = controlled by its owner
  colony: Uint8Array;       // 1 = overseas colony of its owner
  climateYield: Float32Array; // crop yield multiplier from climate change (1 = baseline climate)
  pollution: Float32Array;  // 0..1 industrial pollution
  infected: Int16Array;     // epidemic id or -1
  immunity: Float32Array;   // 0..1 acquired immunity (decays)
  fallout: Float32Array;    // 0..1 radioactive contamination (decays)
}

export interface Culture {
  id: number;
  name: string;
  language: Language;
  color: string;
  parent: number;
  origin: number;     // province
  founded: number;    // year
  /** Broad value dimensions in [-1,1]: collectivism, militarism, mercantilism, religiosity, openness. */
  traits: [number, number, number, number, number];
}

export type GovType = 'tribal' | 'chiefdom' | 'monarchy' | 'empire' | 'republic' | 'democracy' | 'oligarchy' | 'theocracy' | 'authoritarian' | 'socialist' | 'federation';

export interface CivSeries { year: number[]; pop: number[]; territory: number[]; gdp: number[]; tech: number[]; stability: number[]; military: number[]; warheads: number[]; }

export const SECTORS = ['Agriculture', 'Mining', 'Manufacturing', 'Construction', 'Energy', 'Services', 'Trade', 'Technology'] as const;

export interface Spending { military: number; education: number; health: number; infrastructure: number; administration: number; welfare: number; }
export interface Policy {
  tax: number;               // share of GDP collected (before efficiency)
  spend: Spending;           // budget shares (sum to 1)
  migration: 'open' | 'normal' | 'restricted';
  trade: 'open' | 'normal' | 'closed';
  /** Year until which the overseer's policy is respected (the state otherwise adjusts its own policy). */
  lockedUntil: number;
}

export interface Religion {
  id: number; name: string; color: string; founded: number; origin: number; culture: number;
  proselytism: number; tolerance: number; organisation: number; deity: string;
}

export interface Civ {
  id: number;
  name: string;
  adjective: string;
  color: string;
  flag: FlagSpec;
  culture: number;
  founded: number;
  alive: boolean;
  died: number | null;
  capital: number;
  government: GovType;
  govSince: number;
  parent: number;          // predecessor civ, -1 none
  // cached aggregates (recomputed yearly)
  pop: number;
  provinces: number;
  area: number;            // tiles
  urban: number;
  peakPop: number;
  peakProvinces: number;
  series: CivSeries;
  events: number[];        // ids into SimState.events (capped)
  govHistory: { year: number; gov: GovType }[];
  // technology
  techs: Uint8Array;       // 1 = known
  research: Float32Array;  // progress towards each tech
  banned: Uint8Array;      // 1 = suppressed by the overseer
  era: number;
  techScore: number;
  researchRate: number;
  focus: string;           // current main research
  // society
  religion: number;        // state religion (-1 folk)
  education: number;       // mean years of schooling
  health: number;          // 0..1 health index
  satisfaction: number;    // 0..1
  stability: number;       // 0..1
  legitimacy: number;      // 0..1
  warExhaustion: number;   // 0..1
  diversity: number;       // 0..1 share of population not of the ruling culture
  // economy
  gdp: number; gdpPrev: number; gdpGrowth: number; gdpPC: number;
  sectors: number[];       // output by SECTORS
  agShare: number;         // employment share in agriculture
  unemployment: number;
  revenue: number;
  treasury: number;
  livingStd: number;       // 0..1
  expectations: number;    // remembered living standard
  inequality: number;      // 0..1
  military: number;        // military strength index
  milStock: number;        // accumulated military capital
  policy: Policy;
  // international
  overlord: number;        // civ this one is a vassal of, -1 none
  tradeVolume: number;     // $ of trade per year with all partners
  tradeGain: number;       // productivity gain from trade (0..0.25)
  atWar: number;           // number of active wars
  colonies: number;        // overseas colonial regions held
  disasterShock: number;   // 0..1 recent disasters and epidemics (lowers satisfaction, decays)
  crisis: number;          // 0..0.3 output lost to an economic crisis (decays)
  emissions: number;       // fossil carbon emitted per year (relative units)
  researchBoost: number;   // research multiplier set by the overseer
  boostUntil: number;      // year the boost ends
  // weapons of mass destruction and alien technology
  warheads: number;        // nuclear arsenal
  nuclearSince: number | null; // year of the first nuclear weapon
  xenoAccess: number;      // 1 while it holds a region with an alien artefact
  fx: Fx;
  resources: number[];     // accessible resource amounts by Res
}

export type EventCategory = 'civ' | 'population' | 'politics' | 'war' | 'diplomacy' | 'tech' | 'economy' | 'culture' | 'disaster' | 'intervention';

export interface SimEvent {
  id: number;
  year: number;
  category: EventCategory;
  importance: 1 | 2 | 3;   // 3 = major (can auto-pause)
  title: string;
  text: string;
  civs: number[];
  province: number;        // -1 if none
}

export interface WorldSeries { year: number[]; pop: number[]; civs: number[]; urban: number[]; farming: number[]; gdp: number[]; tech: number[]; wars: number[]; tradeLinks: number[]; religions: number[]; temp: number[]; co2: number[]; warheads: number[]; }

export interface ClimateState {
  anomaly: number;         // global mean temperature anomaly (°C) relative to the generated climate
  natural: number;         // natural variability component
  volcanic: number;        // temporary cooling from large eruptions (≤ 0)
  forced: number;          // warming from greenhouse gases
  co2: number;             // atmospheric CO2 (ppm)
  seaLevel: number;        // sea-level rise (m)
  phases: [number, number, number];
  overseer: number;        // anomaly added by the overseer (phase 6)
  soot: number;            // soot and dust in the stratosphere (Tg) from nuclear fires and impacts
  winter: number;          // cooling from that soot and dust (≤ 0 °C)
  engineered: number;      // cooling from climate engineering (≤ 0 °C)
}
export type DisasterKind = 'drought' | 'flood' | 'earthquake' | 'volcano' | 'epidemic' | 'storm';
export interface Disaster { year: number; province: number; kind: DisasterKind; deaths: number; }
export interface Epidemic {
  id: number; name: string; start: number; end: number | null; origin: number;
  mortality: number; transmissibility: number; deaths: number; regions: number;
}

/** Bilateral relation between two civilisations (key "a:b" with a < b). */
export interface Relation {
  opinion: number;         // -1 hostile .. +1 friendly (symmetric)
  alliance: boolean;
  since: number;           // year the alliance formed
  truceUntil: number;      // no war before this year
  lastWar: number;         // year their last war ended (or -1e9)
  armsRace?: number;       // year a nuclear arms race between them began (0/undefined = none)
  crisis?: number;         // year of their last nuclear crisis
}

export type WarCause = 'conquest' | 'religious' | 'independence' | 'civil' | 'colonial' | 'liberation';
export interface War {
  id: number;
  name: string;
  cause: WarCause;
  attackers: number[];     // [0] leads
  defenders: number[];     // [0] leads
  start: number;
  end: number | null;
  score: number;           // -1..1, positive favours the attackers
  battles: number;
  casualties: number;
  outcome: string;
  nuclear?: number;        // warheads detonated in this war
}
export interface TradeLink { a: number; b: number; volume: number; sea: boolean; }
export interface Battle { year: number; province: number; war: number; attackerWon: boolean; size: number; }

export type TreatyKind = 'limitation' | 'non-proliferation' | 'disarmament';
export interface Treaty {
  id: number; name: string; kind: TreatyKind;
  members: number[];
  start: number; end: number | null;
  cap: number;             // warhead ceiling per member (limitation); 0 for the others
  outcome: string;
}
/** A nuclear detonation or meteorite impact, kept for the map and the record. */
export interface Strike { year: number; province: number; kind: 'nuclear' | 'impact'; by: number; warheads: number; deaths: number; size?: number; }
export interface Artefact { id: number; name: string; province: number; year: number; holder: number; foundBy: number; foundYear: number | null; }
/** World-level record of weapons of mass destruction. */
export interface NuclearState {
  taboo: number;           // 0..1 norm against use: grows with every year of non-use, collapses after limited use
  detonations: number;
  firstUse: number | null;
  lastUse: number | null;
  exchanges: number;       // wars in which both sides used nuclear weapons
  crises: number;
}

export interface SimState {
  version: number;
  worldId: string;
  year: number;
  startYear: number;
  rng: number[];
  world: World;
  prov: ProvState;
  cityNames: string[];      // per province ('' until a settlement exists)
  cultures: Culture[];
  religions: Religion[];
  civs: Civ[];
  events: SimEvent[];
  nextEventId: number;
  ownerSnapshots: { year: number; owner: Int16Array }[];
  series: WorldSeries;
  relations: Record<string, Relation>;
  wars: War[];
  tradeLinks: TradeLink[];
  battles: Battle[];        // recent battles (last ~30 years) for the map
  climate: ClimateState;
  disasters: Disaster[];    // recent disasters (last ~50 years)
  epidemics: Epidemic[];
  interventions: InterventionRecord[];
  treaties: Treaty[];
  strikes: Strike[];        // nuclear detonations (last ~60 years) and every meteorite impact
  artefacts: Artefact[];
  nuclear: NuclearState;
}

/** One act of the overseer, as recorded in the intervention history. */
export interface InterventionRecord {
  id: number;
  year: number;
  scope: 'civilisation' | 'region' | 'world';
  kind: string;
  description: string;
  civs: number[];
  province: number;
  action: unknown;          // the exact request, so a history can be replayed or audited
}

export const emptyWorldSeries = (): WorldSeries => ({ year: [], pop: [], civs: [], urban: [], farming: [], gdp: [], tech: [], wars: [], tradeLinks: [], religions: [], temp: [], co2: [], warheads: [] });

export const emptyNuclear = (): NuclearState => ({ taboo: 0.3, detonations: 0, firstUse: null, lastUse: null, exchanges: 0, crises: 0 });

export function emptyProvState(P: number): ProvState {
  return {
    pop: new Float64Array(P), farming: new Float32Array(P), urban: new Float32Array(P),
    owner: new Int16Array(P).fill(-1), culture: new Int16Array(P).fill(-1),
    infra: new Float32Array(P), devastation: new Float32Array(P), degradation: new Float32Array(P),
    foodPC: new Float32Array(P).fill(1), capacity: new Float32Array(P), agShare: new Float32Array(P),
    births: new Float32Array(P), deaths: new Float32Array(P), migration: new Float32Array(P),
    settled: new Int32Array(P).fill(-2147483648), droughtYears: new Uint8Array(P),
    religion: new Int16Array(P).fill(-1), capital: new Float32Array(P), gdp: new Float32Array(P),
    controller: new Int16Array(P).fill(-1), colony: new Uint8Array(P),
    climateYield: new Float32Array(P).fill(1), pollution: new Float32Array(P), infected: new Int16Array(P).fill(-1), immunity: new Float32Array(P),
    fallout: new Float32Array(P),
  };
}

export function baseState(settings: WorldSettings, world?: World): SimState {
  const w = world ?? generateWorld(settings);
  const P = w.provinces.length;
  return {
    version: SAVE_FORMAT_VERSION,
    worldId: `${settings.seed}-${Date.now().toString(36)}`,
    year: 0, startYear: 0,
    rng: [w.seedNum, 0x1234567, 0x89abcdef, 0x2468ace],
    world: w,
    prov: emptyProvState(P),
    cityNames: new Array(P).fill(''),
    cultures: [], religions: [], civs: [], events: [], nextEventId: 1,
    ownerSnapshots: [],
    series: emptyWorldSeries(),
    relations: {}, wars: [], tradeLinks: [], battles: [],
    climate: { anomaly: 0, natural: 0, volcanic: 0, forced: 0, co2: 280, seaLevel: 0, phases: [w.seedNum % 628 / 100, (w.seedNum >>> 8) % 628 / 100, (w.seedNum >>> 16) % 628 / 100], overseer: 0, soot: 0, winter: 0, engineered: 0 },
    disasters: [], epidemics: [], interventions: [],
    treaties: [], strikes: [], artefacts: [], nuclear: emptyNuclear(),
  };
}
