import type { World, WorldSettings } from './types';
import type { Language } from './names';
import type { FlagSpec } from './identity';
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

export interface CivSeries { year: number[]; pop: number[]; territory: number[]; }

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

export interface WorldSeries { year: number[]; pop: number[]; civs: number[]; urban: number[]; farming: number[]; }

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
  civs: Civ[];
  events: SimEvent[];
  nextEventId: number;
  ownerSnapshots: { year: number; owner: Int16Array }[];
  series: WorldSeries;
}

export function emptyProvState(P: number): ProvState {
  return {
    pop: new Float64Array(P), farming: new Float32Array(P), urban: new Float32Array(P),
    owner: new Int16Array(P).fill(-1), culture: new Int16Array(P).fill(-1),
    infra: new Float32Array(P), devastation: new Float32Array(P), degradation: new Float32Array(P),
    foodPC: new Float32Array(P).fill(1), capacity: new Float32Array(P), agShare: new Float32Array(P),
    births: new Float32Array(P), deaths: new Float32Array(P), migration: new Float32Array(P),
    settled: new Int32Array(P).fill(-2147483648), droughtYears: new Uint8Array(P),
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
    cultures: [], civs: [], events: [], nextEventId: 1,
    ownerSnapshots: [],
    series: { year: [], pop: [], civs: [], urban: [], farming: [] },
  };
}
