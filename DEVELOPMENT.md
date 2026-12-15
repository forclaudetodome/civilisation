# Development notes

## Status by phase

| Phase | Status |
| --- | --- |
| 1. Foundation: stack, design system, world generation, map, data structures, save/load | **Done** |
| 2. Basic world simulation: populations, settlements, growth, food, migration, emerging civilisations | **Done** |
| 3. Civilisation systems: government, economy, technology, religion & culture, satisfaction, stability | **Done** |
| 4. International relations: trade, diplomacy, alliances, war, fragmentation, successor states | Next |
| 5. Advanced simulation: diffusion, climate change, disasters, environment, demography | Planned |
| 6. God-mode interventions + intervention history | Planned |
| 7. Visualisation & polish: all map layers, timeline, historical playback, statistics, comparison | Planned |
| 8. Testing & balancing over thousands of years | Planned |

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
    techs.ts             technology tree (85 techs, 12 eras, 13 categories) + techLevel()
    government.ts        properties of the 11 forms of government
    systems/             demography, migration, society (agriculture/settlement/states), polity, culture,
                         economy, technology, religion, politics, stats
    protocol.ts          worker message types
    worker.ts            worker entry: owns the SimState
  render/                map rendering (Canvas 2D)
    terrainImage.ts      bakes the hillshaded terrain bitmap (pure function, runs in the worker)
    geometry.ts          river chains and province-border polylines (Chaikin-smoothed)
    MapRenderer.ts       camera, wrap-around drawing, overlays, borders, markers, labels
    overlays.ts/colors.ts thematic layer colouring
  storage/               IndexedDB saves + portable export/import (gzip JSON with base64 typed arrays)
  ui/                    React components; client.ts bridges UI ↔ worker
scripts/                 headless tools (world preview PNGs, long-run simulation tests)
```

Key decisions:
- **Grid + regions.** Geography lives on a tile grid (256×128 on medium, each tile ≈ 12,000 km²).
  The simulation runs on regions (provinces) of ~13 tiles, which keeps thousands of simulated years cheap.
- **Worker-owned state.** The UI never mutates the simulation; it sends commands and renders snapshots.
- **Determinism.** Same seed + settings → same world. Simulation randomness will flow from an RNG stored in the state.

## Known issues
- Saves from before Phase 3 (format 1) cannot be resumed; the app says so and the world can be regenerated from its seed.
- Technology pacing varies widely between seeds; the agricultural share plateaus around 60% in early industrial states.
- Some post-transition populations decline steadily (Modern scenario: −35% over 500 years on one seed).
- Until Phase 4 there is no war or fragmentation, so civilisation counts only rise.

- Terrain softens at the highest zoom levels (texture is ~14 px per tile on medium maps).
- Very small islands may form single-tile regions.

## Testing

- `npm test` runs determinism, bounds, emergence, per-scenario sanity and technology-progress tests.
- `npm run sim -- <seed> <scenario> <years>` runs a headless simulation and prints a decade-by-decade summary.
  With Phase 3 systems a medium world costs about 1.4–2 ms per simulated year (7,000 years ≈ 10 s).

## Next priorities

Phase 4: trade links (fill `tradeContacts`, which technology diffusion and resource access already read), diplomacy and
opinions, alliances, wars with fronts, occupation, battles and peace deals, fragmentation and civil wars, successor
states, vassals, colonisation and independence; Military and Trade map layers.
