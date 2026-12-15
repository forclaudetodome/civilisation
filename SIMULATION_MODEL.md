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

## Assumptions & limitations (so far)
- The planet is a cylinder (wraps east–west, not over the poles); there are no seasons, only annual means.
- Plate motion is a static snapshot; there is no erosion simulation beyond noise and drainage.
