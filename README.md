# CIVILISATION

**Play it online:** https://forclaudetodome.github.io/civilisation/ (deployed from `main` by GitHub Actions)

An emergent world simulation. Generate a planet, then watch populations become societies,
societies become civilisations, and civilisations trade, fight, reform and collapse, while you
oversee (and occasionally nudge) the whole world rather than playing a single ruler.

> The project name is configurable: set `VITE_APP_NAME` in a `.env` file (see `src/config.ts`).

## Running it

Requirements: Node.js 20+ and npm.

```bash
npm install
npm run dev        # open http://localhost:5173
```

Other scripts:

| Command | What it does |
| --- | --- |
| `npm run build` | Type-check and build a static bundle into `dist/` |
| `npm run preview` | Serve the production build |
| `npm run typecheck` | TypeScript only |
| `npm test` | Unit tests (Vitest) |
| `npm run nukes -- <seed> <scenario> <years>` | Headless run that prints arsenals, treaties and nuclear events (`SHOCK=meteorite\|pandemic\|storm\|crisis` applies a shock in year 10) |

Everything runs in the browser. There is no server, account or external API; worlds are stored in
IndexedDB and can be exported to / imported from files.

## Controls

| Action | Control |
| --- | --- |
| Pan | Drag the map |
| Zoom | Mouse wheel / trackpad pinch (zooms about the cursor) |
| Inspect a region / civilisation | Click it |
| Pause / resume | Space, or ▶ in the top bar |
| Speed | 1× · 5× · 20× · Max (years per second) |
| Advance and pause | +1 · +5 · +25 · +100 years |
| Hide / show sidebar | ◀ button at the top-left of the map |
| Switch theme | ☾ / ☀ in the top bar |

## Features (current)

- **Procedural worlds** from a seed: tectonic plates, mountain ranges, rift valleys, volcanic arcs,
  latitude-and-wind driven climate with rain shadows, priority-flood river networks and lakes,
  Whittaker biomes, soil fertility and geologically placed mineral deposits.
- **Regions**: land is partitioned into ~900 regions (medium map) that act as the regional population groups of the simulation.
- **World map**: high-resolution hillshaded terrain, smoothed rivers and borders, east–west wrapping,
  smooth zoom/pan, hover tooltips, and Physical / Climate / Resources layers.
- **Living world** (Phase 2): forager bands spread over the planet, agriculture is invented independently and diffuses,
  populations grow to the limits of their food supply, migrate, found settlements, form tribes and chiefdoms that
  become civilisations and expand. Two starting scenarios: *Untouched world* and *Dawn of civilisation*.
- **Civilisation systems** (Phase 3): a technology tree over 12 eras (97 technologies today, plus six alien ones) with research, diffusion and resource
  requirements; economies with capital, sectors, state budgets, education, health and living standards; eleven
  forms of government with satisfaction, stability, revolutions, coups and reforms; organised religions that are
  founded and spread. All seven starting scenarios: Untouched, Dawn, Ancient, Medieval, Industrial, Modern and Custom.
- **International relations** (Phase 4): trade networks, opinions and alliances, vassals, wars with fronts,
  occupation, battles and peace treaties, secession, collapse into successor states, civil wars, ocean colonisation
  and decolonisation.
- **Planet** (Phase 5): natural climate variability and greenhouse warming from fossil energy, polar amplification,
  crop yields and sea level that respond to temperature, droughts, floods, earthquakes, eruptions (big ones cool the
  world), tropical storms, epidemics that travel along trade routes, soil degradation and industrial pollution.
- **Overseer** (Phase 6): god-mode acts on civilisations (introduce, suppress or share technology, research speed,
  government, unrest, population, treasury, policy, war and peace, alliances, vassals, splits and mergers, religion),
  regions (disasters, soils, deposits, settlers, independence) and the whole world (climate, fertility, mineral
  reserves, research). Every act is recorded in an intervention history that is saved with the world. Press O.
- **History** (Phase 7): a timeline along the bottom marks major events from the start of the record; drag along it,
  click an event or type a year to see the borders as they were, or play the whole history of borders forward. The
  full event history can be filtered by category, importance and text. A world statistics page (S) charts population,
  output, technology, urbanisation, wars, trade, religion and climate over time, and compares up to eight
  civilisations side by side, with a sortable table of every state, fallen ones included.
- **Balanced long runs** (Phase 8): calibrated technology pacing, economic crises that spread along trade routes,
  density-limited fertility in modern societies, irredentist claims, vassal emancipation and steadier warfare, so a
  world stays eventful over thousands of years. Tests cover determinism, bounds and 4,000-year runs.
- **Future era and weapons of mass destruction**: rocketry, ballistic missiles, drones, quantum computing, missile
  shields, autonomous warfare, climate engineering, synthetic food, life extension, orbital habitats, planetary defence
  and superintelligence. States that feel threatened build nuclear arsenals, which spiral into arms races; deterrence
  makes wars against nuclear powers rarer; limitation, non-proliferation and disarmament treaties are signed and broken;
  crises sometimes escalate, and desperate states in losing wars may strike. Detonations kill, spread fallout and loft
  soot that cools the planet (nuclear winter) through the climate model; famine, collapse, lost knowledge and slow
  recovery follow from the ordinary rules. The *Nuclear & shocks* map layer shows arsenals, fallout, detonations and craters.
- **World shocks** (Overseer › World or Region): meteorites in three sizes, aimed or at random, that destroy cities,
  send tsunamis and darken the sky, and may carry an alien artefact that whoever holds it can study for six alien
  technologies (or worship); a global pandemic; a solar superstorm that only hurts electrified societies. The
  overseer can also hand out or dismantle arsenals and provoke nuclear crises.
- **Real Earth**: start from the real world at 1 CE, 1000, 1492, 1815, 1914, 1960 or the present day, with
  hand-drawn historical borders, real capitals and cities, historical religions, cultures and population estimates on
  real terrain, then change things with the Overseer and see where history goes. Choose *Real Earth* under *Planet* in
  the new-world dialog. Data sources and licences are listed in `DATA_SOURCES.md`.
- **Interface**: time controls with auto-pause on major events, civilisation list with search, civilisation panel
  (economy, sectors, budget, politics, technology tree, history charts) and region panel, recent-events feed and
  notifications, wars list, foreign relations panel, and all eleven map layers (Political, Physical, Population, Resources,
  Economy, Technology, Religion & culture, Trade, Military & wars, Nuclear & shocks, Climate).
- **Saving**: multiple named saves in IndexedDB, automatic save of the current world, resume on reload,
  export/import as compressed files.

See `DEVELOPMENT.md` for status and roadmap and `SIMULATION_MODEL.md` for how the models work.

## Dependencies

React 19, TypeScript, Vite, Tailwind CSS 4, `idb` (IndexedDB wrapper), bundled Inter and Cormorant Garamond fonts.
Rendering uses the Canvas 2D API; generation runs in a Web Worker.
