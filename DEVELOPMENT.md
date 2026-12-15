# Development notes

## Status by phase

| Phase | Status |
| --- | --- |
| 1. Foundation: stack, design system, world generation, map, data structures, save/load | **Done** |
| 2. Basic world simulation: populations, settlements, growth, food, migration, emerging civilisations | **Done** |
| 3. Civilisation systems: government, economy, technology, religion & culture, satisfaction, stability | **Done** |
| 4. International relations: trade, diplomacy, alliances, war, fragmentation, successor states | **Done** |
| 5. Advanced simulation: diffusion, climate change, disasters, environment, demography | **Done** |
| 6. God-mode interventions + intervention history | **Done** |
| 7. Visualisation & polish: all map layers, timeline, historical playback, statistics, comparison | **Done** |
| 8. Testing & balancing over thousands of years | **Done** |
| 9. Future era, nuclear weapons and world shocks | **Done** |

## Architecture

```
src/
  config.ts              app name (VITE_APP_NAME), save format version
  sim/                   simulation engine: no DOM, runs in a Web Worker and in Node for tests
    rng.ts               sfc32 seeded RNG + hashing (all randomness is seeded)
    noise.ts             seeded simplex noise sampled on a cylinder (seamless E–W wrap)
    grid.ts              wrap-aware neighbours, distances, binary heap
    types.ts             World / ProvinceGeo / settings types
    worldgen/            heightmap (plates) → climate → hydrology → biomes/fertility → resources → provinces
    state.ts             SimState: per-region typed arrays, civs, cultures, events, history
    scenario.ts          starting scenarios
    engine.ts            stepYear(): runs systems in order
    context.ts           per-step RNG + event emitter
    fx.ts                technology/institution effects consumed by systems
    names.ts, identity.ts procedural languages, names, flags, colours
    techs.ts             technology tree (97 techs + 6 alien, 12 eras, 13 categories) + techLevel(); new techs are appended
    migrate.ts           upgrades saves from format 6 (pads technology arrays, adds the new fields)
    government.ts        properties of the 11 forms of government
    systems/             demography, migration, society (agriculture/settlement/states), polity, culture,
                         economy, technology, religion, politics, relations (trade, diplomacy, vassals),
                         war (declaration, battles, peace), fragmentation (secession, collapse, civil war,
                         colonies), environment (climate, disasters, epidemics, soils, pollution), stats,
                         nuclear (arsenals, arms races, treaties, crises, strikes, fallout), shocks (meteorites, artefacts,
                         global pandemic, solar storm)
    earth/               Real Earth mode: data.ts (lazy-loaded 0.5° terrain + Natural Earth countries), world.ts
                         (Earth → tile world, climate fixes, known deposits, capacity calibration), borders.ts
                         (hand-drawn states per start date), paint.ts, scenario.ts (states, capitals, populations,
                         religions), history.ts, cities.ts, cultures.ts, peoples.ts, population.ts
    interventions.ts     overseer (god-mode) acts: validation, effects, history record
    protocol.ts          worker message types
    worker.ts            worker entry: owns the SimState
  render/                map rendering (Canvas 2D)
    terrainImage.ts      bakes the hillshaded terrain bitmap (pure function, runs in the worker)
    geometry.ts          river chains and province-border polylines (Chaikin-smoothed)
    MapRenderer.ts       camera, wrap-around drawing, overlays, borders, markers, labels
    overlays.ts/colors.ts thematic layer colouring
  storage/               IndexedDB saves + portable export/import (gzip JSON with base64 typed arrays)
  ui/                    React components; client.ts bridges UI ↔ worker; Overseer.tsx is the god-mode console,
                         Timeline.tsx the event history and map playback, Statistics.tsx world statistics and comparison
scripts/earth/           prepare_earth_data.py regenerates src/sim/earth/data/*.ts from the source datasets
scripts/                 headless tools (world preview PNGs, long-run simulation tests)
```

Key decisions:
- **Grid + regions.** Geography lives on a tile grid (256×128 on medium, each tile ≈ 12,000 km²).
  The simulation runs on regions (provinces) of ~13 tiles, which keeps thousands of simulated years cheap.
- **Worker-owned state.** The UI never mutates the simulation; it sends commands and renders snapshots.
- **Determinism.** Same seed + settings → same world. Simulation randomness will flow from an RNG stored in the state.

## Known issues
- Saves of format 6 are upgraded on load; older saves (format < 6) cannot be resumed and the world can be regenerated from its seed.
- Nuclear powers tend to appear within a few years of each other, because the technology spreads quickly between modern
  states and every new arsenal threatens its rivals. Nuclear use happens in roughly a third of 300-year Modern runs.
- Retaliation is resolved within the year of the first strike; there is no launch-on-warning timing or second-strike survivability model.
- Technology pacing varies between seeds (Industrial era between about 700 and 2000 CE in Dawn runs).
- The Modern scenario starts with fully transitioned fertility, so its population grows slowly at first.
- Wars are usually short (2–10 years); fronts are drawn between regions, without army units.

- Terrain softens at the highest zoom levels (texture is ~14 px per tile on medium maps).
- Very small islands may form single-tile regions.

- Real Earth: small states (Andorra, the Holy Roman Empire's smaller members, Pacific islands) do not appear on
  small and medium maps; larger map sizes show more of them. Borders are hand-drawn approximations, unions of modern
  countries cut by simple polygons. Provinces without a real city in the list get procedural names.

## Testing

- `npm test` runs determinism, bounds, emergence, per-scenario sanity and technology-progress tests.
- `tests/earth.test.ts` checks every Real Earth start date (valid countries and capitals, civs, populations,
  determinism).
- `npm run sim -- <seed> <scenario> <years>` runs a headless simulation and prints a decade-by-decade summary.
- `npm run nukes -- <seed> <scenario> <years>` prints arsenals, treaties and nuclear events; `SHOCK=meteorite|pandemic|storm|crisis`
  applies a shock in year 10 (`SIZE_M=1|2|3` sets the meteorite size, `WARHEADS` the arsenals for a crisis).
- `npm run diag -- <seed> <scenario> <years> <every>` prints balancing diagnostics (population vs capacity, vital
  rates, farming share, urbanisation, eras, wars, climate). `SIZE=small|large|huge` picks the map size.
- Phase 9 adds about 0.3 ms per simulated year in nuclear-age worlds (Modern scenario ≈ 3.5 ms on a medium map).
- Costs per simulated year (Phase 8): small ≈ 1.4 ms, medium ≈ 2.5–3 ms (Dawn) to 6 ms (Modern), large ≈ 5.5 ms,
  huge ≈ 8 ms. A 7,000-year Dawn run on a medium map takes about 20 s headless.

### Balancing reference (Phase 8, medium map, Dawn, seeds amber / coral-bay / teal-fjord)
- Bronze Age ≈ 3600 BCE, Iron Age ≈ 2900–2200 BCE, Classical ≈ 2200–1500 BCE, Industrial ≈ 700–2000 CE.
- Pre-industrial worlds sit at 90–100% of carrying capacity with ~77% of people farming; after industrialisation
  farming falls below 10%, urbanisation reaches ~70% and populations level off at ~80% of capacity.
- Wars keep starting in every era (roughly 10–150 per 700 years); states rise, fragment and fall throughout.

## Next priorities

All eight phases are complete. Candidate improvements:
- Army units and naval battles instead of region-to-region fronts.
- Seasons and monthly time steps; age-structured populations instead of the crude birth/death proxy.
- Commodity markets and prices; finer-grained trade goods.
- A web build that can be hosted as a static site.
