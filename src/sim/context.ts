import { Rng } from './rng';
import type { EventCategory, SimState, SimEvent } from './state';

export const MAX_EVENTS = 6000;

/** Per-step context: the live RNG (state.rng is synced after each step) and an event emitter. */
export class Ctx {
  rng: Rng;
  newEvents: SimEvent[] = [];
  constructor(public s: SimState) { this.rng = new Rng(s.rng); }
  emit(category: EventCategory, importance: 1 | 2 | 3, title: string, text: string, civs: number[] = [], province = -1): SimEvent {
    const e: SimEvent = { id: this.s.nextEventId++, year: this.s.year, category, importance, title, text, civs, province };
    this.s.events.push(e);
    if (this.s.events.length > MAX_EVENTS) {
      // keep all major events; drop the oldest minor ones
      const keep = this.s.events.filter((x, i) => x.importance >= 2 || i > this.s.events.length - MAX_EVENTS * 0.7);
      this.s.events = keep;
    }
    for (const c of civs) {
      const civ = this.s.civs[c];
      if (civ) { civ.events.push(e.id); if (civ.events.length > 400) civ.events.splice(0, civ.events.length - 400); }
    }
    this.newEvents.push(e);
    return e;
  }
  finish() { this.s.rng = this.rng.getState(); }
}
