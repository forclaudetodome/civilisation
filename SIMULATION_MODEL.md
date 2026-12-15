# Simulation model

This document explains the models behind the simulation and their simplifying assumptions.
It grows with each development phase.

## 1. World generation

All steps are deterministic functions of the seed string (hashed to 32 bits) and the settings.

### Heightmap (tectonic approximation)
1. `continents` continental plates and ~1.6× as many oceanic plates are scattered with best-candidate sampling.
2. Tiles are assigned to plates by a **domain-warped, weighted Voronoi** diagram (irregular plate shapes).
3. At each plate boundary the **convergence** `c = (v_a − v_b) · n̂` is computed and propagated inland by BFS:
   - continent–continent collision (`c > 0`): broad uplift → major mountain ranges;
   - ocean–continent subduction: coastal ranges on the continental side, trenches offshore, volcanic arcs;
   - ocean–ocean convergence: island arcs;
   - divergence (`c < 0`): rift valleys on land, mid-ocean ridges at sea.
4. Large-scale fBm noise adds bays, peninsulas and islands; ridged noise textures mountain chains.
5. **Sea level** is the quantile matching the requested ocean coverage. Land heights are normalised to 0–1 (≈ 0–5,000 m).

### Climate
- Temperature: `T = 28 − 52·|lat|^1.7 − 34·elevation + offset + noise` (°C). Oceans are moderated.
- Rainfall: a **moisture-advection** model per latitude row. Prevailing winds follow three cells
  (trade winds westward in the tropics, westerlies eastward in mid-latitudes, polar easterlies).
  Oceans recharge moisture faster when warm; land removes a fraction each tile; rising terrain removes
  more (orographic rain), creating **rain shadows** and **dry continental interiors**. The result is
  scaled by a latitude circulation factor (wet tropics, dry subtropics, wet mid-latitudes, dry poles).

### Hydrology
- **Priority-flood** drainage (Barnes et al.) gives every land tile a downstream neighbour, so all water reaches the sea.
  Queue order on flats is jittered so channels meander.
- Depressions deeper than a threshold in climates with > 380 mm/yr become **lakes**; drier basins stay dry.
- **Flow accumulation** of runoff (rain minus evaporation) gives river discharge; rivers are tiles above a discharge threshold.

### Biomes, fertility and resources
- Biomes are classified Whittaker-style from temperature, rainfall and elevation (20 biomes incl. wetlands, Mediterranean scrub, ice).
- **Fertility** = temperature suitability × water availability × slope × biome factor, with irrigation potential and
  a floodplain bonus next to rivers and lakes, multiplied by the world fertility setting.
- **Minerals** (iron, copper, tin, coal, oil, gas, uranium, rare minerals, stone, precious metals) are placed where
  geology suits them (e.g. copper and precious metals at convergent margins, coal and oil in sedimentary lowlands,
  uranium in stable interiors), modulated by clustered noise so deposits form belts. Deposits are finite.
- Timber, livestock range, fisheries and fresh water are derived per region from biomes and coastline.

### Regions
Land is partitioned into regions with jittered-grid seeds grown by a **terrain-weighted Dijkstra** (mountains and
major rivers are costly to cross, so they tend to become borders). Tiny fragments merge into neighbours.
Each region stores aggregate geography (arable potential, climate, resources, hazards), land neighbours and
short sea crossings (≤ 7 tiles of water) for later maritime contact.

## 2. Time
One simulation step is one year. Systems run in a fixed order each year (demography → migration →
agriculture & settlement → expansion → culture (every decade) → statistics). The simulation runs in a
Web Worker; speed settings run 1, 5, 20 or as many years per second as the machine allows, and the map
is redrawn from snapshots at most ~25 times per second, independent of the simulation rate.

## 3. Population (regional groups)
Each region holds one aggregate population with a dominant culture, an agricultural adoption share `f`,
an urban share and infrastructure. Individuals are never simulated.

**Carrying capacity**
- Foraging: `K_forage = 900 × (0.55·arable + 0.2·forest tiles + 0.25·pasture + 0.35·fish + 0.04·area)`
- Farming:  `K_farm = 30,000 × yield × (arable × (0.7 + 0.3·fresh water) + 0.12·pasture) + 3,500 × fish`
- `K = ((1−f)·K_forage + f·K_farm) × env`, where `env` falls with drought (×0.6), degradation and war damage.

(“arable” is the sum of tile fertility, so a fully fertile tile counts 1. A tile is ~12,000 km².)

**Food and labour.** Output has diminishing returns to labour: `F = K·(1 − e^(−x))`, `x = L_ag·φ/K`, with
φ = food per worker (3.3 foragers, 3.6 early farmers; raised by technology from Phase 3). Societies use just
enough workers to meet demand; the remainder are free for crafts, trade and cities. Near capacity almost
everyone must farm (a Malthusian trap); with spare land or better tools, the agricultural share falls.
States pool part of their food between regions (more with infrastructure).

**Vital rates.**
- Births: `b = 0.045 × clamp(0.55 + 0.45·food, 0.4, 1.05)` (a demographic-transition factor is added in Phase 3).
- Life expectancy `LE = 20 + 65·health`; base deaths `= (1/LE)·(0.55 + 0.45·b/0.045)` (younger populations have
  lower crude death rates).
- Famine: `+0.25·(1 − food)^1.5`; urban disease `+0.012·urban·(1 − sanitation)`; war damage `+0.02·devastation`.
- Populations therefore grow fastest with surplus food and level off just below carrying capacity; they cannot grow without limit.

**Migration.** Attractiveness `A = ln(food) + 0.35·ln((K+1)/(pop+1)) − 1.5·devastation`. Each year 1% of a region's
people, scaled by the attractiveness gap and shared border length, move to better neighbours (capped by spare
capacity). Empty land is settled by pioneer bands. Short sea crossings are possible within navigation range
(rafts ≈ 2 tiles). Migrants carry farming practices (demic diffusion) and, if they outnumber residents, their culture.

## 4. Agriculture, settlement and the emergence of states
- **Invention** of agriculture is a rare event (hazard `8e-6 · suitability² · pressure`) in fertile, climatically workable
  regions whose foragers are near capacity. It can happen independently in several places at different times.
- **Diffusion**: logistic local adoption (`0.012·f(1−f)`) plus contagion to neighbours weighted by their suitability.
  Agriculture recedes where it cannot work.
- **Settlements**: farming regions above ~3,000 people found a named permanent settlement; urban share then follows
  the non-farming labour share up to a technology-dependent cap.
- **State formation**: a stateless farming region with ≥ 15,000 people may consolidate (≈0.4%/year) into a tribal
  confederation or chiefdom, which claims up to four kindred neighbouring farming regions.
- **Expansion**: states absorb unclaimed neighbouring regions while below an administrative limit
  (`admin × (1 + 0.35·log10(1 + pop/50k))`, ≈ 6–10 regions for early states). Targets are preferred by population,
  capacity, shared culture and proximity to the capital; organised farming peoples resist absorption more than foragers.

## 5. Culture
Cultures carry a generated language (phoneme inventories, syllable shapes, endings) used for every name, and five value
traits. Populations more than ~22 tiles from their culture's homeland, not ruled by kin, may found daughter cultures
(mutated language and values) every decade. Regions in a state slowly assimilate to the ruling culture, faster with
infrastructure and urbanisation.

## Assumptions & limitations (so far)
- The planet is a cylinder (wraps east–west, not over the poles); there are no seasons, only annual means.
- Plate motion is a static snapshot; there is no erosion simulation beyond noise and drainage.
