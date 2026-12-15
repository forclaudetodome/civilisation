import type { World, WorldSettings } from './types';
import type { Artefact, Battle, Civ, ClimateState, Disaster, Epidemic, InterventionRecord, NuclearState, Relation, Religion, SimEvent, Strike, TradeLink, Treaty, War, WorldSeries } from './state';
import type { Intervention } from './interventions';

export type Speed = 0 | 1 | 2 | 3 | 4; // paused, normal, fast, very fast, max
export const SPEED_YEARS_PER_SEC = [0, 1, 5, 20, Infinity];

export type CivSummary = Omit<Civ, 'series' | 'events'>;

export interface ViewUpdate {
  year: number;
  owner: Int16Array;
  pop: Float32Array;
  farming: Float32Array;
  urban: Float32Array;
  culture: Int16Array;
  foodPC: Float32Array;
  religion: Int16Array;
  gdp: Float32Array;
  controller: Int16Array;
  /** Sent when they change. */
  wars?: War[];
  tradeLinks?: TradeLink[];
  battles: Battle[];       // last 10 years
  degradation: Float32Array;
  pollution: Float32Array;
  infected: Int16Array;
  fallout: Float32Array;
  /** Nuclear detonations of the last 20 years and every meteorite impact. */
  strikes: Strike[];
  treaties: Treaty[];
  artefacts: Artefact[];
  nuclear: NuclearState;
  climate: ClimateState;
  disasters: Disaster[];   // last 10 years
  epidemics?: Epidemic[];  // sent when they change
  interventions?: InterventionRecord[];
  civs: CivSummary[];
  cultures?: { id: number; name: string; color: string; parent: number }[];
  religions?: Religion[];
  cityNames?: string[];
  events: SimEvent[];
  speed: Speed;
  /** Set when the simulation paused itself on a major event. */
  autoPaused?: SimEvent;
}

export type ToWorker =
  | { type: 'new'; settings: WorldSettings }
  | { type: 'load'; state: unknown }
  | { type: 'save'; reqId: number }
  | { type: 'speed'; speed: Speed }
  | { type: 'advance'; years: number }
  | { type: 'autopause'; enabled: boolean }
  | { type: 'intervene'; reqId: number; action: Intervention }
  | { type: 'query'; reqId: number; q: Query };

export type Query =
  | { kind: 'civ'; id: number }
  | { kind: 'events' }
  | { kind: 'series' }
  | { kind: 'snapshot'; year: number }
  | { kind: 'civSeries'; ids: number[] };

export type FromWorker =
  | { type: 'ready'; world: World; terrain: { data: Uint8ClampedArray; width: number; height: number }; worldId: string; year: number; startYear: number; fresh: boolean }
  | { type: 'view'; view: ViewUpdate }
  | { type: 'saved'; reqId: number; state: unknown; meta: { year: number; population: number; civCount: number } }
  | { type: 'result'; reqId: number; data: unknown }
  | { type: 'progress'; label: string }
  | { type: 'error'; message: string };

/** Changes to static geography made by an intervention, applied in place by the UI. */
export interface GeoPatch {
  provinces: { id: number; arable: number; livestock: number; deposits: number[] }[];
  tiles: [number, number, number][]; // tile, resource, amount
}
export interface InterveneResult { ok: boolean; message: string; geo?: GeoPatch }

export type CivDetail = Civ & { eventList: SimEvent[]; relations: { other: number; rel: Relation }[] };
export type SeriesResult = WorldSeries;
export interface Snapshot { year: number; owner: Int16Array }
export type CivSeriesResult = { id: number; series: Civ['series'] }[];
