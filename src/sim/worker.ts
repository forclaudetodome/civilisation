/// <reference lib="webworker" />
import { SPEED_YEARS_PER_SEC, type FromWorker, type Speed, type ToWorker, type ViewUpdate } from './protocol';
import type { SimEvent, SimState } from './state';
import { createScenario } from './scenario';
import { loadEarthData } from './earth/data';
import { createEarthScenario } from './earth/scenario';
import { stepYear } from './engine';
import { renderTerrain } from '../render/terrainImage';
import { Ctx } from './context';
import { applyIntervention } from './interventions';
import type { GeoPatch } from './protocol';

let state: SimState | null = null;
let speed: Speed = 0;
let advanceLeft = 0;
let pending: SimEvent[] = [];
let lastCultureCount = -1;
let lastReligionCount = -1;
let lastWarKey = '';
let lastTradeKey = '';
let lastEpiKey = '';
let lastIntCount = -1;
let lastNamesKey = '';
let yearAcc = 0;
let lastTick = 0;
let lastPost = 0;
let dirty = true;
let autoPause = false;
let autoPausedOn: SimEvent | undefined;
const post = (m: FromWorker, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

function sendReady(fresh: boolean) {
  if (!state) return;
  const terrain = renderTerrain(state.world);
  post({ type: 'ready', world: state.world, terrain, worldId: state.worldId, year: state.year, startYear: state.startYear, fresh }, [terrain.data.buffer]);
  lastCultureCount = -1; lastReligionCount = -1; lastWarKey = ''; lastTradeKey = ''; lastEpiKey = ''; lastIntCount = -1; lastNamesKey = ''; pending = [];
  postView();
}

function postView() {
  if (!state) return;
  const s = state, pr = s.prov;
  const view: ViewUpdate = {
    year: s.year,
    owner: pr.owner.slice(),
    pop: Float32Array.from(pr.pop),
    farming: pr.farming.slice(), urban: pr.urban.slice(), culture: pr.culture.slice(), foodPC: pr.foodPC.slice(),
    religion: pr.religion.slice(), gdp: pr.gdp.slice(), controller: pr.controller.slice(),
    battles: s.battles.filter((b) => b.year > s.year - 10),
    degradation: pr.degradation.slice(), pollution: pr.pollution.slice(), infected: pr.infected.slice(), fallout: pr.fallout.slice(),
    strikes: s.strikes.filter((x) => x.kind === 'impact' || x.year > s.year - 20).map((x) => ({ ...x })),
    treaties: s.treaties.map((t) => ({ ...t, members: t.members.slice() })),
    artefacts: s.artefacts.map((a) => ({ ...a })),
    nuclear: { ...s.nuclear },
    climate: { ...s.climate, phases: [...s.climate.phases] as [number, number, number] },
    disasters: s.disasters.filter((d) => d.year > s.year - 10),
    civs: s.civs.map(({ series: _s, events: _e, ...rest }) => rest),
    events: pending,
    speed,
    autoPaused: autoPausedOn,
  };
  autoPausedOn = undefined;
  if (s.cultures.length !== lastCultureCount) {
    lastCultureCount = s.cultures.length;
    view.cultures = s.cultures.map((c) => ({ id: c.id, name: c.name, color: c.color, parent: c.parent }));
  }
  const wk = s.wars.length + ':' + s.wars.reduce((a, w) => a + w.battles + (w.end ?? 0), 0);
  if (wk !== lastWarKey) { lastWarKey = wk; view.wars = s.wars.slice(-300).map((w) => ({ ...w, attackers: w.attackers.slice(), defenders: w.defenders.slice() })); }
  const tk = s.tradeLinks.length + ':' + (s.tradeLinks[0]?.volume ?? 0);
  if (tk !== lastTradeKey) { lastTradeKey = tk; view.tradeLinks = s.tradeLinks.map((t) => ({ ...t })); }
  const ek = s.epidemics.length + ':' + s.epidemics.reduce((a, e) => a + e.regions + (e.end ?? 0), 0);
  if (ek !== lastEpiKey) { lastEpiKey = ek; view.epidemics = s.epidemics.map((e) => ({ ...e })); }
  if (s.interventions.length !== lastIntCount) { lastIntCount = s.interventions.length; view.interventions = s.interventions.map((r) => ({ ...r })); }
  if (s.religions.length !== lastReligionCount) {
    lastReligionCount = s.religions.length;
    view.religions = s.religions.map((r) => ({ ...r }));
  }
  const key = s.cityNames.filter(Boolean).length + ':' + s.year;
  if (key.split(':')[0] !== lastNamesKey.split(':')[0]) { view.cityNames = s.cityNames.slice(); }
  lastNamesKey = key;
  pending = [];
  post({ type: 'view', view }, [view.owner.buffer, view.pop.buffer, view.farming.buffer, view.urban.buffer, view.culture.buffer, view.foodPC.buffer, view.religion.buffer, view.gdp.buffer, view.controller.buffer, view.degradation.buffer, view.pollution.buffer, view.infected.buffer, view.fallout.buffer]);
  lastPost = performance.now();
  dirty = false;
}

function runYears(n: number, budgetMs: number): number {
  const t0 = performance.now();
  let done = 0;
  while (done < n && state) {
    const ev = stepYear(state);
    if (ev.length) pending.push(...ev);
    done++; dirty = true;
    const major = autoPause ? ev.find((e) => e.importance >= 3) : undefined;
    if (major) { speed = 0; advanceLeft = 0; autoPausedOn = major; return 1e9; }
    if (performance.now() - t0 > budgetMs) break;
  }
  return done;
}

function tick() {
  const now = performance.now();
  const dt = Math.min(0.25, (now - lastTick) / 1000);
  lastTick = now;
  if (state) {
    if (advanceLeft > 0) {
      advanceLeft = Math.max(0, advanceLeft - runYears(advanceLeft, 40));
    } else if (speed > 0) {
      const ys = SPEED_YEARS_PER_SEC[speed];
      if (ys === Infinity) runYears(1e9, 45);
      else {
        yearAcc += ys * dt;
        const whole = Math.floor(yearAcc);
        if (whole > 0) { const d = runYears(whole, 45); yearAcc = d >= 1e9 ? 0 : yearAcc - d; if (yearAcc > ys) yearAcc = 0; }
      }
    }
    if (dirty && now - lastPost > (speed === 4 || advanceLeft > 0 ? 90 : 40)) postView();
  }
  setTimeout(tick, 16);
}
lastTick = performance.now();
tick();

self.onmessage = (ev: MessageEvent<ToWorker>) => {
  const msg = ev.data;
  try {
    switch (msg.type) {
      case 'new':
        speed = 0; advanceLeft = 0;
        if (msg.settings.scenario === 'earth') {
          post({ type: 'progress', label: 'Loading the Earth…' });
          const settings = msg.settings;
          loadEarthData()
            .then((data) => {
              post({ type: 'progress', label: 'Drawing the borders of history…' });
              state = createEarthScenario(settings, data);
              sendReady(true);
            })
            .catch((e) => post({ type: 'error', message: e instanceof Error ? e.stack ?? e.message : String(e) }));
          break;
        }
        post({ type: 'progress', label: 'Shaping continents…' });
        state = createScenario(msg.settings);
        sendReady(true);
        break;
      case 'load':
        speed = 0; advanceLeft = 0;
        state = msg.state as SimState;
        sendReady(false);
        break;
      case 'save': {
        if (!state) return;
        const pop = state.prov.pop.reduce((a, b) => a + b, 0);
        post({ type: 'saved', reqId: msg.reqId, state, meta: { year: state.year, population: pop, civCount: state.civs.filter((c) => c.alive).length } });
        break;
      }
      case 'speed':
        speed = msg.speed; yearAcc = 0; dirty = true;
        break;
      case 'autopause':
        autoPause = msg.enabled;
        break;
      case 'intervene': {
        if (!state) return;
        const ctx = new Ctx(state);
        const res = applyIntervention(ctx, msg.action);
        ctx.finish();
        if (ctx.newEvents.length) pending.push(...ctx.newEvents);
        let geo: GeoPatch | undefined;
        const k = msg.action.kind;
        if (res.ok && (k === 'fertility' || k === 'world-fertility' || k === 'deposit' || k === 'world-resources')) {
          const w = state.world;
          const ids = 'province' in msg.action ? [msg.action.province] : w.provinces.map((g) => g.id);
          geo = { provinces: ids.map((id) => ({ id, arable: w.provinces[id].arable, livestock: w.provinces[id].livestock, deposits: w.provinces[id].deposits.slice() })), tiles: [] };
          if (k === 'deposit' || k === 'world-resources') for (let i = 0; i < w.resource.length; i++) if (w.resource[i]) geo.tiles.push([i, w.resource[i], w.resourceAmt[i]]);
        }
        dirty = true;
        postView();
        post({ type: 'result', reqId: msg.reqId, data: { ok: res.ok, message: res.message, geo } });
        break;
      }
      case 'advance':
        advanceLeft += msg.years; dirty = true;
        break;
      case 'query': {
        if (!state) return;
        const q = msg.q;
        let data: unknown = null;
        if (q.kind === 'civ') {
          const st = state, id = q.id;
          data = st.civs[id] ? {
            ...st.civs[id],
            eventList: st.civs[id].events.map((eid) => st.events.find((e) => e.id === eid)).filter(Boolean),
            relations: Object.entries(st.relations).map(([k, rel]) => { const [a, b] = k.split(':').map(Number); return a === id ? { other: b, rel } : b === id ? { other: a, rel } : null; })
              .filter((x): x is NonNullable<typeof x> => !!x && st.civs[x.other].alive),
          } : null;
        }
        else if (q.kind === 'events') data = state.events;
        else if (q.kind === 'series') data = state.series;
        else if (q.kind === 'snapshot') {
          let best = state.ownerSnapshots[0];
          for (const sn of state.ownerSnapshots) if (sn.year <= q.year) best = sn;
          data = best ? { year: best.year, owner: best.owner.slice() } : null;
        }
        else if (q.kind === 'civSeries') data = q.ids.filter((id) => state!.civs[id]).map((id) => ({ id, series: state!.civs[id].series }));
        post({ type: 'result', reqId: msg.reqId, data });
        break;
      }
    }
  } catch (e) {
    post({ type: 'error', message: e instanceof Error ? e.stack ?? e.message : String(e) });
  }
};
