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
One simulation step is one year. Systems run in a fixed order each year: climate → natural disasters →
epidemics → demography → migration →
agriculture & settlement → expansion → colonisation → economy → technology → trade (every 5 years) →
diplomacy → religion → politics → war declarations → battles & peace → fragmentation → environment → culture (every decade)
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
- Births: `b = 0.045 × clamp(0.55 + 0.45·food, 0.4, 1.05) × (1 − 0.7·t) × crowding`, where the demographic transition
  `t = 0.35·min(1, schooling/8) + 0.3·min(1, urban/0.6) + 0.35·wealth + 0.6·birth control` (capped at 1).
  Education, cities, wealth and contraception therefore lower fertility, as in the historical transition.
  `crowding = 1 − 0.75·t·clamp((pop/K − 0.7)/0.3)`: in transitioned societies fertility falls further as a region
  fills up (housing and child-rearing costs), so advanced populations settle around 75–85% of carrying capacity
  instead of pressing against the food limit. Pre-transition societies (t ≈ 0) are limited by food alone.
- Life expectancy `LE = 20 + 65·health`; base deaths `= (1/LE)·(0.55 + 0.45·b/0.045)` (younger populations have
  lower crude death rates).
- Famine: `+0.25·(1 − food)^1.5`; urban disease `+0.012·urban·(1 − sanitation)·(1 − 0.7·clamp((health − 0.3)/0.5))`
  (vaccines and antibiotics also make cities healthier); war damage `+0.02·devastation`.
- Urbanisation moves 3% a year towards `min(technology's urban cap, 0.85·non-farm share)`; later technologies
  (combustion, mass production, container shipping, the internet, automation) raise the cap to about 0.7.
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
  `RP = 0.4·(pop/10k)^0.55 · (0.3 + 0.9·non-farm share) · (0.4 + schooling/6) · (0.6 + 0.6·stability) · Fx.research · (1 + 2·tech-sector share) · √max(1, GDP per person/$1,000)`.
  The last factor stands for the universities, laboratories and R&D that rich societies fund; it only matters from
  the Early Modern era on.
- **Cost** of a technology: `50 · 2.03^era · m_era` with `m = [1, 1.3, 1.8, 1.6, 1.4, 1.3, 1.2, 1.1, 1, 1.1, 1.6, 2.4]`
  (Phase 8 calibration: slower Bronze and Iron Ages, a slower approach to the Future era), reduced by up to 60% when contacts already know it (diffusion), ×4 without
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
- **Economic crises**: from the Classical era each state has a 1.2% chance a year (2.5% after a year of output growth
  above 4%) of a crisis that removes 5–20% of output and fades by a fifth each year. A crisis spreads to each trade
  partner for whom the link is worth over 3% of GDP with probability 40%, at half strength. The lost output lowers
  living standards against expectations, and so satisfaction and stability.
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

### Real Earth
The Real Earth scenario replaces the procedural planet with the real one. Elevation and bathymetry come from ETOPO1
resampled to 0.5° and then to the tile grid (a tile is land when at least 45% of it is land). Tectonic activity is
inferred from local relief and a list of real volcanoes; the climate model runs as usual and is then corrected in a few
known places (the Sahara and Arabian deserts, the monsoon belts, etc.); rivers, biomes and soils follow from the usual
models, and mineral deposits are placed in real basins (Ruhr, Appalachia, Persian Gulf, etc.) plus the usual geology.

Every tile is assigned a modern country (Natural Earth 1:50m). States for each start date (1 CE, 1000, 1492, 1815,
1914, 1960, present day) are hand-drawn as unions of modern countries cut by simple longitude/latitude polygons, with
colonies, vassals, government forms and capitals. Provinces are grown inside one state at a time so none crosses a
start-date border. Carrying capacity is calibrated per modern country (multiplier 0.5–150) so that at Information-age
technology it is about 1.2× that country's real 2023 population. Each region starts at a historical technology era
and population density (estimates for the Near East, Europe, South Asia, East Asia, Africa, the Americas, etc. at
−500, 1, 1000, 1279, 1492, 1715, 1815, 1914, 1938, 1960 and 2025), scaled to world population estimates of the time;
religions come from historical rules by place and date (16 real faiths) and cultures from modern countries or
historical peoples. Real cities name provinces, with name changes over time (Constantinople → Istanbul in 1930).
After the 25 settling years the historical borders, colonies, cultures, religions and governments are restored, so
the record starts from the map as it was. From then on nothing is scripted.

## 11. Trade
Every five years a gravity model links civilisations that share a border or a short sea link, and ocean-going
civilisations (navigation ≥ 40) with ports within twice their range:
`volume = 0.04·√(GDP_a·GDP_b) · policy_a · policy_b · √(transport_a·transport_b) · (1 + 0.5·opinion) / (1 + d/15)`
(d/40 by sea; policy open 1.3, normal 1, closed 0.15; no trade between enemies). Each civilisation keeps its six
strongest links. Trade raises productivity by `min(25%, 0.6·trade/GDP)`, grows the trade sector, carries technology
(contact weight up to 0.3) and gives access to partners' resources.

## 12. Diplomacy and alliances
Each pair of civilisations in contact has an opinion (−1..1) that drifts every five years towards:
`0.25·same culture + 0.2·same faith − 0.2·(1 − tolerance)·different organised faiths − min(0.4, 0.05·shared border)
− min(0.35, 0.05·claims)
+ min(0.3, 3·trade/smaller GDP) + 0.15·allied − 0.5·e^(−years since last war/60) + 0.15·both free regimes
− 0.2·mean militarism − 0.1·overlord/vassal`, plus noise. Pairs above 0.4 may ally (at most four allies each);
alliances lapse below 0.1. Vassals pay 15% of their revenue as tribute, follow their overlord into war and may be
absorbed peacefully after 50 years if they share its culture and like it.
**Claims** are regions inhabited by one side's ruling people but held by the other (irredentism); they sour
relations and make war over them likelier (target value ×(1 + 0.15·claims), up to 8).
**Emancipation**: after 30 years a vassal of another culture is released with probability 0.1% a year (0.6% if the
overlord is a republic, democracy or federation), plus 0.6% if its military exceeds half the overlord's.

## 13. War
- **Declaration**: a stable (> 0.3), unexhausted state at peace considers war with probability
  `0.045·(0.6·government militarism + 0.4·culture militarism)` a year. It targets a neighbour it does not like
  (opinion below `0.25·militarism − 0.1`, so militaristic regimes attack even lukewarm neighbours), with no alliance or
  truce, that its side (allies at 60%, vassals, overlord) outmatches by 15%.
  Targets are valued by population, dislike, strength ratio and length of the border; another faith makes war
  likelier and may make it a holy war. Allies and vassals of both leaders join.
- **Fronts and battles**: fronts are adjacent regions held by opposite sides (sea links when there is no land front).
  Each year 1–4 battles are fought; the stronger side more often attacks. Each battle compares side strength (military
  index × (1 − 0.5·exhaustion)) × a random factor 0.5–1.5, with the defender multiplied by
  `1 + 1.5·max(0, elevation − 0.25) + 0.3·capital + 0.2·infrastructure`. The winner occupies the region. Battles kill
  about 1% of the two regions' people (twice that from the Industrial era on), devastate them and destroy 3–7% of
  each side's military capital. Occupied regions produce 40% less.
- **Exhaustion** grows by 2% a year plus casualties and occupation, and decays by 7% a year in peace. It lowers
  satisfaction and stability.
- **Score** = share of the defenders' population under occupation − share of the attackers'.
- **Peace**: losing the leader's capital with a score beyond ±0.25 is capitulation. Otherwise, after two years, peace
  comes with probability `min(0.6, 0.03 + 0.25·max exhaustion + 0.4·|score|)` (+0.2 without fronts). A score beyond
  ±0.08 lets the winners keep the regions they occupy; capitulation also annexes a small loser (≤ 3 regions or under 8%
  of the winner's population) or makes it a vassal. Then a 25-year truce, worse opinion, and the alliance (if any) ends.

## 14. Fragmentation, successor states and colonies
- **Secession**: a state of 6+ regions with stability below 0.4 may lose a cluster of 10–30% of its regions each year
  with probability `0.012·(0.4 − stability)/0.4·(1 + overextension)`. The seed is a region far from the capital, of another
  culture, or overseas; the cluster grows through neighbouring regions (of the same culture if the seed is foreign).
  The new state inherits technology and part of the treasury and army. It leaves peacefully if the parent is very weak
  or busy (stability < 0.15, already at war, or 25% chance), otherwise it fights a war of independence. If the rebels
  lose, their land returns.
- **Collapse**: a state of 12+ regions below 0.13 stability can shatter (6% a year) into 2–6 successor states grouped
  around far-apart regions; the core around the capital remains.
- **Civil war**: a revolution in a state of 10+ regions becomes a civil war 40% of the time; the far half of the country
  keeps the old government. Capitulation of either side reunites the country; otherwise the partition stands.
- **Vassal revolts**: a vassal with over 70% of its overlord's strength and a negative opinion may rise (3% a year).
- **Colonisation**: from the Renaissance, states with ocean-going ships (navigation ≥ 40) and stability above 0.35 claim
  an unclaimed coastal region overseas (8% chance a year, within navigation range of one of their ports, preferring
  fertile land and minerals, avoiding dense native populations), and settlers follow. Colonies count 30% towards
  administrative load and spread like any territory. From the Early Modern era colonies of over 300,000 people
  (grouped by landmass) may gain independence; the rate rises fivefold from the Modern era (decolonisation). Free
  regimes grant independence peacefully half the time.
- **Migration** across borders is halved under normal policy and cut to 12% under restricted policy.

## 15. Climate change
- **Global anomaly** (°C) = natural variability + volcanic cooling + greenhouse forcing + overseer change.
  - Natural variability: `0.35·sin(2πt/1100 + φ₁) + 0.2·sin(2πt/230 + φ₂) + 0.1·sin(2πt/70 + φ₃)` with phases from the seed.
  - Volcanic cooling: −0.3 °C for a VEI-6 eruption and −0.8 °C for a VEI-7, decaying 30% a year.
  - Greenhouse forcing relaxes over about 30 years towards `3 °C × log₂(CO₂/280)`.
- **CO₂** rises by `1e-13 × Σ GDP × intensity` ppm a year and relaxes towards 280 ppm by 0.5% of the excess a year.
  Intensity by energy regime: coal 0.8, oil/electric 1.0, nuclear/renewables 0.35, fusion 0.05.
- **Regional warming** is `anomaly × (0.7 + 1.6·|latitude|)` (polar amplification).
- **Crop yields** respond through `S(T) = clamp(1 − ((T − 17)/24)², 0.08, 1)`. The yield factor
  `S(T + ΔT)/S(T)`, limited to 0.4–1.5, multiplies carrying capacity, so cold regions gain and hot ones lose.
- **Sea level** rises towards 0.9 m per °C of sustained warming, at 0.4% of the gap a year. Low coastal regions lose up
  to half their capacity.
- **Droughts, floods and storms** become more frequent as the world warms.

## 16. Natural disasters
Each region rolls every year against the hazard risks computed at world generation:

| Hazard | Chance per year | Effect |
| --- | --- | --- |
| Drought | 2% × risk × (1 + 0.3·warming) | 2–5 years at 60% capacity |
| Flood | 1.5% × risk | 0.2–2% of people die; damage; 7% of capital lost |
| Earthquake | 0.4% × risk | Up to ~4% die, more in cities; capital and infrastructure lost |
| Eruption | 0.02% × risk | VEI 5/6/7 (83/15/2%); 3–30% of the region dies, neighbours hit, VEI 6–7 cool the world |
| Tropical storm | 0.6% on warm coasts at 10–45° latitude, × (1 + 0.25·warming) | 0.1–1% die |

Casualties are reduced by infrastructure (up to −50%) and health (up to −60%). Disasters add to a civilisation's
disaster shock (decays 15% a year), which lowers satisfaction.

## 17. Epidemics
- **Outbreaks**: chance per year `1.2% × min(2, √(world urban population / 10M))`, with at most two at once.
  The origin is a city picked in proportion to its urban population.
- **Properties**: mortality is `0.02 + 0.28·u³` for a uniform `u`, so most are mild and a few are catastrophic.
  Transmissibility is 0.25–0.7.
- **Deaths per infected year**: `mortality × (1 − immunity) × (1 − medicine) × (0.6 + 0.8·urban)`, where
  `medicine = min(0.95, 0.8·health + 0.5·sanitation)`.
- **Spread**: to neighbouring regions with probability `transmissibility·(1 − 0.7·medicine)·(0.3 + urban)·(1 − immunity)`,
  and from capitals along trade routes.
- **Recovery and immunity**: regions recover with 45% chance a year and gain immunity, which fades by 4% a year.

## 18. Environment
- **Soil degradation**: `Δd = 0.0004·farming·pressure²·(0.3 + drought risk) − 0.004·d`, where pressure is people /
  carrying capacity. It settles at a few percent in well-watered land and up to ~20% in overused drylands, and reduces
  capacity by 60% of its value. Modern energy technology adds active restoration.
- **Pollution** moves 10% a year towards `technology pollution factor × output per km² / $1M per km²` (capped at 1).
  Pollution adds up to 1.5 deaths per 1,000 people a year and degrades land. Renewables and fusion carry negative
  pollution factors.

## 19. Overseer interventions (god mode)
The overseer changes conditions; the simulation then responds through its ordinary rules. Every act is applied in the
worker between two simulated years, stored in `SimState.interventions` (saved with the world), shown in the
Overseer › History tab and emitted as an `intervention` event.

| Scope | Acts | How they work |
| --- | --- | --- |
| Civilisation | Introduce, suppress or lift a technology | Introducing grants the technology and any missing prerequisites. Suppression sets `banned`, so research and diffusion skip it (already-known technologies are kept). |
| | Research speed | Multiplies research points by ×0.25–×4 for 25–250 years (`researchBoost`, `boostUntil`). |
| | Share technology | The receiver gains every technology the giver knows, in prerequisite order (three passes), lifting any suppression of it. |
| | Government | Changes the form of government immediately through the same regime-change code the simulation uses. |
| | Calm / stir | Stability ±25 points, satisfaction ±15, legitimacy ±12.5. Unrest can still trigger revolutions and civil wars. |
| | Population ±20% | Scales every region of the state. |
| | Treasury | Grants a year of GDP or seizes half of the treasury. |
| | Policy | Fixes tax rate, budget priority, migration and trade stance for 25–100 years; the state otherwise sets its own. |
| | War, alliance, vassal, absorb, split, convert, found a faith | Use the same functions as the simulation (`declareWar`, `makeVassal`, `spawnSuccessor`, `foundReligion`…). Imposed peace restores the pre-war borders. |
| Region | Disaster | Strikes the chosen region through the same code as natural hazards: drought, flood, earthquake, eruption (VEI scaled by severity), storm, or an epidemic outbreak. |
| | Soils | Multiplies arable and pastoral potential by 1.5 or 0.6 (permanent until changed again). |
| | Population ±50%, settle a people | Settling adds 2,000 people; in an empty region they form a new people (culture). |
| | Place a deposit | Adds a mineral deposit to the region's tiles and reserves. |
| | Independence, found a state | Independence makes a region and its same-culture neighbours a successor state. Founding needs 500 settled people in an unclaimed region and creates a chiefdom with up to three neighbouring regions. |
| World | Climate | Adds a permanent offset (±0.5 to ±2 °C per act, cumulative) to the global anomaly. Regional crop yields and sea level respond immediately and keep responding through the climate model. |
| | Soils / minerals | Scale arable and pastoral potential (±25%) or every mineral reserve (×2 or ×½) everywhere. |
| | Give a technology, research speed everywhere | As the civilisation acts, applied to every living state (research for 50–500 years). |

Simplification: interventions act instantly at the year boundary; there are no agents, miracles or prophecies inside
the world that "explain" them, and states do not react to the overseer as a being.

## 20. History records
- **Border snapshots**: every 10 years the owner of every region is stored (about 2 KB per snapshot on a medium map,
  1.3 MB for 7,000 years). Map playback shows the latest snapshot at or before the chosen year, so it has decade
  resolution, and it shows borders and state names only: population, cities, wars and other layers are not kept
  for past years.
- **Statistics**: world and per-civilisation series are sampled every 5 years (section on statistics above); the
  statistics page and the civilisation comparison read these series.
- **Events**: at most 6,000 events are kept; when the log is full, minor events are dropped first.

## Assumptions & limitations (so far)
- Economies are open only through trade links; there is no explicit commodity market or prices other than food.
- Wars are fought between states only; there are no independent armies, sieges or naval battles as separate units.
- Monetary values are in constant international dollars; there is no inflation, money or prices other than food.
- Technology pacing still varies between seeds: in Dawn runs on medium maps the Industrial era arrives between about
  700 and 2000 CE (large connected continents are fastest). Each run is a different history, not a replay of Earth's.

- The planet is a cylinder (wraps east–west, not over the poles); there are no seasons, only annual means.
- Plate motion is a static snapshot; there is no erosion simulation beyond noise and drainage.
