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
One simulation step is one year. Systems run in a fixed order each year: demography → migration →
agriculture & settlement → expansion → economy → technology → religion → politics → culture (every decade)
→ statistics (recorded every 5 years) → polity upkeep → border snapshot (every 10 years). The simulation runs in a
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
- Births: `b = 0.045 × clamp(0.55 + 0.45·food, 0.4, 1.05) × (1 − 0.75·t)`, where the demographic transition
  `t = 0.35·min(1, schooling/8) + 0.3·min(1, urban/0.6) + 0.35·wealth + 0.6·birth control` (capped at 1).
  Education, cities, wealth and contraception therefore lower fertility, as in the historical transition.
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

## 6. Technology
85 technologies across 12 eras (Prehistoric → Future) and 13 categories, defined in `src/sim/techs.ts`. Each has
prerequisites, effects on the civilisation's modifiers (`Fx`: farm yield, food per worker, productivity, mining,
manufacturing, research, transport, military, fishing, health, sanitation, urban cap, administration, literacy,
birth control, pollution, navigation range, energy tier) and sometimes required resources (bronze needs copper and
tin, steam power needs coal, combustion needs oil, nuclear power needs uranium, computers need rare minerals).

- **Research points** per year:
  `RP = 0.4·(pop/10k)^0.55 · (0.3 + 0.9·non-farm share) · (0.4 + schooling/6) · (0.6 + 0.6·stability) · Fx.research · (1 + 2·tech-sector share)`.
- **Cost** of a technology: `50 · 2.03^era`, reduced by up to 60% when contacts already know it (diffusion), ×4 without
  its resources (they can still be imported through contacts), ×3 per era beyond the next one.
- **Choice**: points go to the three most favoured available technologies. Preference reflects circumstances
  (coastal → navigation, hungry farmers → agriculture, coal → energy, cities → medicine, culture traits) and is scaled
  by `(reference cost / cost)^0.7` so civilisations pursue what is within reach.
- **Diffusion**: contacts (shared borders 0.12, sea links within navigation range 0.06, trade from Phase 4) also leak
  0.4% of a known technology's cost per year, more with schooling. So technology spreads through contact as well as
  being invented independently.
- **Eras**: a civilisation is in an era once it knows 40% of that era's technologies (and all earlier eras). The
  technology map layer and charts use a continuous level: era + share of the next era's technologies known.

## 7. Economy
- **Output** per region = food value (`food × $220` per person-year) + non-farm output from a Cobb–Douglas function
  `Y = A·K^0.33·(L·h)^0.67`, calibrated so each effective worker produces `Π·$420` at the steady-state capital/output
  ratio 1.25. Productivity Π = technology × energy regime (muscle 1 → water/wind 1.05 → coal 1.4 → oil/electric 1.9 →
  nuclear/renewables 2.3 → fusion 2.8) × infrastructure × stability × (1 − war damage). Human capital `h = 1 + 0.08·schooling`.
- **Capital** accumulates from savings (5–20% of GDP, rising by era) and depreciates 5% a year, so output converges to a
  technology-determined level rather than growing forever.
- **Labour**: states draw workers out of farming up to `1 − min(0.4, 0.04 + tax·0.6 + urban cap·0.5)`; from the
  Early Modern era non-farm workers need capital to employ them, and the rest are unemployed.
- **Sectors**: GDP is split into agriculture, mining, manufacturing, construction, energy, services, trade and technology
  according to the food share, accessible deposits, technology modifiers and era.
- **State finances**: revenue = GDP × tax × collection efficiency (by government type and era). The budget is split
  between military, education, health, infrastructure, administration and welfare. States adjust tax and spending
  to circumstances (unrest → welfare, low schooling → education) unless the overseer has fixed them (Phase 6).
- **Education** moves towards `literacy ceiling × (0.3 + 0.7·√(education spending / 5% of GDP)) × urban factor`;
  **health** towards a level set by health spending and wealth, added to technological health.
- **Living standards** combine consumption per head, food security and health. People remember past living
  standards (expectations), and satisfaction responds to the gap.
- **Resources**: own deposits count in full; contacts' deposits count at 30% (trade). Mining depletes deposits.
- **Military strength** = accumulated military spending × military technology × population factor (used in Phase 4).

## 8. Government, satisfaction and stability
Eleven forms of government (tribal, chiefdom, monarchy, empire, republic, democracy, oligarchy, theocracy,
authoritarian, socialist, federation) differ in tax, collection efficiency, administrative reach, research,
inequality, militarism, participation and default budget (`src/sim/government.ts`).

- **Fit**: each form gets a score from the society's conditions: size, writing, coinage, printing, industry,
  schooling, urbanisation, wealth, inequality, diversity, stability and culture traits. No sequence is imposed;
  any form can arise wherever its conditions hold. The current form gets +0.15 (institutional inertia).
- **Satisfaction** moves 15% a year towards `0.45 + 0.25·LS + 0.8·(LS − expectations)` minus famine, excessive tax,
  inequality, unemployment and war exhaustion, plus welfare, government and religious factors.
- **Stability** moves 8% a year towards `0.15 + 0.35·satisfaction + 0.25·legitimacy + government bonus + 0.12·cultural unity`
  minus overextension, war exhaustion and religious division, plus or minus economic growth.
- **Change**: stability below 22% brings a revolution (5% a year; sometimes a coup), with damage to regions and
  capital. Middling stability with a poorly fitting regime brings coups; stable states with a poorly fitting
  regime reform peacefully. Legitimacy drops after violent change and recovers with time.

## 9. Religion
Organised religions are founded in literate societies of over 250,000 people, more often in hard times and where no
organised faith yet exists. Each has proselytism, tolerance and organisation traits. Every 5 years faiths spread to
neighbouring regions in proportion to zeal (more easily into folk traditions), and states push their official faith
in their own regions (theocracies twice as hard). The state religion is the faith of the majority; a change of
majority faith is a conversion event. Religious diversity (people not of the state faith) lowers satisfaction and stability.

## 10. Scenarios
Untouched (−12,000), Dawn (−5,000), Ancient (−1,500, Iron Age), Medieval (900), Industrial (1820), Modern (1960) and
Custom (any era from the Neolithic to the Future at that era's start year). Scenarios C–G place the requested
number of starting civilisations far apart on good land, grant each the technologies of the era (with some
variation), grow their territory in turn until the most fertile land is covered (45% / 75% / 100% of habitable land
for ancient / medieval / industrial and later), give them mature populations, capital stock, schooling and, from the
Iron Age on, several organised religions. Stateless peoples fill the rest. The world then runs 25 silent years so
economies and institutions settle, after which the record starts. Starting conditions, not scripts: what happens
after the first year is up to the simulation.

## Assumptions & limitations (so far)
- Wars, trade networks, diplomacy, fragmentation and colonisation arrive in Phase 4. Until then civilisations only
  grow by peaceful expansion into unclaimed land, and the number of civilisations never falls.
- Economies are closed apart from resource access through contacts and technology diffusion.
- Monetary values are in constant international dollars; there is no inflation, money or prices other than food.
- Technology pacing varies a lot between seeds (Industrial era between about 100 BCE and 1400 CE in Dawn runs).
- After the demographic transition some modern populations shrink over centuries; this is plausible but not yet tuned.
- The planet is a cylinder (wraps east–west, not over the poles); there are no seasons, only annual means.
- Plate motion is a static snapshot; there is no erosion simulation beyond noise and drainage.
