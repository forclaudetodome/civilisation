import { Res } from './types';

export type TechCategory = 'Agriculture' | 'Metallurgy' | 'Construction' | 'Mathematics' | 'Writing' | 'Medicine' | 'Navigation'
  | 'Military' | 'Energy' | 'Manufacturing' | 'Communications' | 'Transportation' | 'Computing';

/**
 * Effects are multiplicative ("×") or additive ("+") contributions to a civilisation's Fx.
 * farmYield×, foodPerWorker×, productivity×, mining×, manufacturing×, research×, transport×, military×, fishing×;
 * health+, sanitation+, urbanCap+, admin+, literacy+ (years of schooling ceiling), birthControl+, pollution+;
 * navRange (max), energyTier (max).
 */
export interface TechEffects {
  farmYield?: number; foodPerWorker?: number; productivity?: number; mining?: number; manufacturing?: number;
  research?: number; transport?: number; military?: number; fishing?: number;
  health?: number; sanitation?: number; urbanCap?: number; admin?: number; literacy?: number; birthControl?: number; pollution?: number;
  navRange?: number; energyTier?: number;
  /** Delivery reach for weapons of mass destruction: 1 bombers (regional), 2 missiles (global). */
  reach?: number;
  /** Share of incoming warheads or impactors intercepted (added, capped). */
  interception?: number;
  /** Ability to engineer the climate: draws down CO₂ and offsets warming (added, capped at 1). */
  geoengineering?: number;
  /** Food systems that do not depend on sunlight and weather (added, capped). */
  foodResilience?: number;
  /** Ability to deflect incoming asteroids and comets. */
  deflection?: number;
}
export interface Tech {
  id: string; name: string; cat: TechCategory; era: number; req: string[]; res?: Res[]; fx: TechEffects; desc: string;
  /** Alien technology: only studied with access to an artefact (or from contacts who know it); outside the era ladder. */
  alien?: boolean;
}

const T = (id: string, name: string, cat: TechCategory, era: number, req: string[], fx: TechEffects, desc: string, res?: Res[]): Tech =>
  ({ id, name, cat, era, req, fx, desc, res });

/** The technology tree: 97 innovations across 12 eras and 13 categories, plus six alien technologies. */
export const TECHS: Tech[] = [
  // 1 Neolithic
  T('agriculture', 'Agriculture', 'Agriculture', 1, [], { farmYield: 1.0 }, 'Cultivation of domesticated crops.'),
  T('husbandry', 'Animal Husbandry', 'Agriculture', 1, ['agriculture'], { farmYield: 1.08, foodPerWorker: 1.05, military: 1.05 }, 'Herding of cattle, sheep and goats.'),
  T('pottery', 'Pottery', 'Manufacturing', 1, ['agriculture'], { productivity: 1.06, farmYield: 1.04 }, 'Storage of grain and goods.'),
  T('weaving', 'Weaving', 'Manufacturing', 1, [], { productivity: 1.05 }, 'Textiles from plant and animal fibres.'),
  T('mudbrick', 'Mud-brick Building', 'Construction', 1, ['agriculture'], { urbanCap: 0.03, health: 0.01 }, 'Permanent houses and granaries.'),
  T('rafts', 'Dugout Canoes', 'Navigation', 1, [], { navRange: 3, fishing: 1.15 }, 'Short coastal and river voyages.'),
  T('counting', 'Counting', 'Mathematics', 1, [], { research: 1.05, admin: 0.5 }, 'Tallies and simple arithmetic.'),
  // 2 Bronze Age
  T('irrigation', 'Irrigation', 'Agriculture', 2, ['agriculture', 'pottery'], { farmYield: 1.22 }, 'Canals and ditches water the fields.'),
  T('bronze', 'Bronze Working', 'Metallurgy', 2, ['pottery'], { productivity: 1.1, military: 1.25, mining: 1.1 }, 'Alloying copper with tin.', [Res.Copper, Res.Tin]),
  T('wheel', 'The Wheel', 'Transportation', 2, ['husbandry'], { transport: 1.15, productivity: 1.04 }, 'Carts and the potter’s wheel.'),
  T('writing', 'Writing', 'Writing', 2, ['counting'], { research: 1.2, admin: 2, literacy: 1 }, 'Records, laws and accounts.'),
  T('masonry', 'Masonry', 'Construction', 2, ['mudbrick'], { urbanCap: 0.03, military: 1.05 }, 'Stone walls and monuments.', [Res.Stone]),
  T('sailing', 'Sailing', 'Navigation', 2, ['rafts'], { navRange: 6, transport: 1.05 }, 'Sail-powered coastal shipping.'),
  T('herbalism', 'Herbal Medicine', 'Medicine', 2, ['writing'], { health: 0.02 }, 'Systematic remedies.'),
  T('chariots', 'Chariots', 'Military', 2, ['wheel', 'bronze'], { military: 1.2 }, 'Mobile elite warfare.'),
  // 3 Iron Age
  T('iron', 'Iron Working', 'Metallurgy', 3, ['bronze'], { productivity: 1.12, military: 1.3, farmYield: 1.06 }, 'Smelting iron ore.', [Res.Iron]),
  T('alphabet', 'Alphabet', 'Writing', 3, ['writing'], { research: 1.12, literacy: 1, admin: 1 }, 'Phonetic writing anyone can learn.'),
  T('coinage', 'Coinage', 'Mathematics', 3, ['writing', 'bronze'], { productivity: 1.1, admin: 1 }, 'Standard money eases trade and taxes.', [Res.Precious]),
  T('roads', 'Roads', 'Transportation', 3, ['wheel', 'masonry'], { transport: 1.2, admin: 2 }, 'Paved roads bind territories together.'),
  T('plough', 'Iron Plough', 'Agriculture', 3, ['iron', 'husbandry'], { farmYield: 1.2, foodPerWorker: 1.25 }, 'Deep ploughing opens heavy soils.'),
  T('galleys', 'Galleys', 'Navigation', 3, ['sailing'], { navRange: 9, military: 1.05 }, 'Oared warships and merchantmen.'),
  T('infantry', 'Organised Infantry', 'Military', 3, ['iron'], { military: 1.25, admin: 0.5 }, 'Drilled, armoured foot soldiers.'),
  // 4 Classical
  T('philosophy', 'Philosophy', 'Writing', 4, ['alphabet'], { research: 1.2, literacy: 1 }, 'Systematic inquiry into nature and ethics.'),
  T('geometry', 'Geometry', 'Mathematics', 4, ['alphabet', 'counting'], { research: 1.1, productivity: 1.05 }, 'Measurement, proof and surveying.'),
  T('engineering', 'Engineering', 'Construction', 4, ['geometry', 'masonry'], { urbanCap: 0.05, sanitation: 0.1, transport: 1.05 }, 'Aqueducts, bridges and arches.'),
  T('medicine', 'Medicine', 'Medicine', 4, ['herbalism', 'philosophy'], { health: 0.03 }, 'Clinical observation and hygiene.'),
  T('cartography', 'Cartography', 'Navigation', 4, ['geometry', 'galleys'], { navRange: 11, transport: 1.05 }, 'Maps and charts.'),
  T('law', 'Codified Law', 'Writing', 4, ['alphabet'], { admin: 3 }, 'Written law and bureaucracy.'),
  T('siege', 'Siege Engines', 'Military', 4, ['engineering', 'infantry'], { military: 1.15 }, 'Catapults and siege towers.'),
  // 5 Medieval
  T('rotation', 'Crop Rotation', 'Agriculture', 5, ['plough'], { farmYield: 1.25, foodPerWorker: 1.1 }, 'Three-field systems restore soils.'),
  T('mills', 'Water & Wind Mills', 'Energy', 5, ['engineering'], { productivity: 1.15, energyTier: 1, foodPerWorker: 1.1 }, 'Mechanical power from water and wind.'),
  T('steelcraft', 'Crucible Steel', 'Metallurgy', 5, ['iron'], { military: 1.15, productivity: 1.06 }, 'High-quality steel blades and tools.', [Res.Iron]),
  T('castles', 'Fortifications', 'Military', 5, ['siege'], { military: 1.15, admin: 1 }, 'Castles and walled towns.'),
  T('paper', 'Paper', 'Writing', 5, ['philosophy'], { research: 1.12, literacy: 1, admin: 1 }, 'Cheap writing material.'),
  T('compass', 'Magnetic Compass', 'Navigation', 5, ['cartography'], { navRange: 14 }, 'Navigation out of sight of land.'),
  T('universities', 'Universities', 'Writing', 5, ['paper', 'law'], { research: 1.2, literacy: 1.5 }, 'Institutions of higher learning.'),
  T('banking', 'Banking', 'Mathematics', 5, ['coinage', 'paper'], { productivity: 1.1 }, 'Credit, bills of exchange and loans.'),
  T('algebra', 'Algebra', 'Mathematics', 5, ['geometry', 'paper'], { research: 1.12 }, 'Symbolic mathematics.'),
  // 6 Renaissance
  T('printing', 'Printing Press', 'Communications', 6, ['paper', 'steelcraft'], { research: 1.3, literacy: 2, admin: 1 }, 'Mass-produced books spread ideas.'),
  T('gunpowder', 'Gunpowder', 'Military', 6, ['castles', 'algebra'], { military: 1.35 }, 'Cannon and handguns.'),
  T('ships', 'Ocean-going Ships', 'Navigation', 6, ['compass', 'mills'], { navRange: 40, transport: 1.1, fishing: 1.2 }, 'Carracks able to cross oceans.'),
  T('anatomy', 'Anatomy', 'Medicine', 6, ['medicine', 'universities'], { health: 0.03 }, 'Scientific study of the body.'),
  T('accounting', 'Double-entry Accounting', 'Mathematics', 6, ['banking'], { productivity: 1.08, admin: 2 }, 'Firms and states keep precise books.'),
  T('optics', 'Optics', 'Mathematics', 6, ['algebra', 'universities'], { research: 1.1, navRange: 45 }, 'Lenses, telescopes and microscopes.'),
  // 7 Early modern
  T('science', 'Scientific Method', 'Mathematics', 7, ['optics', 'printing'], { research: 1.35 }, 'Experiment and peer review.'),
  T('companies', 'Joint-stock Companies', 'Mathematics', 7, ['accounting', 'ships'], { productivity: 1.12 }, 'Pooled capital for large ventures.'),
  T('muskets', 'Firearms', 'Military', 7, ['gunpowder'], { military: 1.3 }, 'Musket and bayonet armies.'),
  T('agrirev', 'Agricultural Revolution', 'Agriculture', 7, ['rotation', 'science'], { farmYield: 1.3, foodPerWorker: 1.4 }, 'Selective breeding, enclosure, new crops.'),
  T('canals', 'Canals', 'Transportation', 7, ['engineering', 'accounting'], { transport: 1.15, productivity: 1.05 }, 'Inland waterways for bulk goods.'),
  T('coke', 'Coke Smelting', 'Metallurgy', 7, ['steelcraft', 'science'], { productivity: 1.08, mining: 1.2 }, 'Coal-fired blast furnaces.', [Res.Coal, Res.Iron]),
  T('inoculation', 'Inoculation', 'Medicine', 7, ['anatomy', 'science'], { health: 0.04 }, 'Variolation against smallpox.'),
  T('postal', 'Postal Service', 'Communications', 7, ['printing', 'roads'], { admin: 2, research: 1.05 }, 'Regular mail and newspapers.'),
  // 8 Industrial
  T('steam', 'Steam Engine', 'Energy', 8, ['coke', 'science'], { productivity: 1.3, energyTier: 2, mining: 1.3, pollution: 0.15 }, 'Coal-powered mechanical work.', [Res.Coal]),
  T('factories', 'Factory System', 'Manufacturing', 8, ['steam', 'companies'], { productivity: 1.35, manufacturing: 1.6, urbanCap: 0.15, pollution: 0.1, literacy: 1.5 }, 'Mechanised mass production.'),
  T('railways', 'Railways', 'Transportation', 8, ['steam'], { transport: 1.5, admin: 3, military: 1.05 }, 'Rail networks move goods and armies.', [Res.Iron, Res.Coal]),
  T('steel', 'Industrial Steel', 'Metallurgy', 8, ['coke', 'steam'], { productivity: 1.12, military: 1.15, manufacturing: 1.2 }, 'Bessemer and open-hearth steel.', [Res.Iron, Res.Coal]),
  T('telegraph', 'Telegraph', 'Communications', 8, ['steam', 'postal'], { admin: 3, research: 1.08 }, 'Instant long-distance messages.'),
  T('sanitation', 'Public Sanitation', 'Medicine', 8, ['inoculation', 'engineering'], { sanitation: 0.45, health: 0.06, urbanCap: 0.1 }, 'Sewers and clean water.'),
  T('vaccines', 'Germ Theory & Vaccines', 'Medicine', 8, ['sanitation'], { health: 0.08 }, 'Microbes understood and prevented.'),
  T('rifles', 'Industrial Warfare', 'Military', 8, ['muskets', 'steel'], { military: 1.45 }, 'Rifles, artillery and conscription.'),
  T('steamships', 'Steamships', 'Navigation', 8, ['steam', 'ships'], { navRange: 80, transport: 1.2, fishing: 1.3 }, 'Reliable ocean shipping.'),
  T('fertilisers', 'Chemical Fertilisers', 'Agriculture', 8, ['agrirev', 'factories'], { farmYield: 2.2, foodPerWorker: 1.6 }, 'Synthetic nitrogen and phosphate.'),
  // 9 Modern
  T('electricity', 'Electricity', 'Energy', 9, ['telegraph', 'factories'], { productivity: 1.3, energyTier: 3, urbanCap: 0.05 }, 'Electric power grids.'),
  T('combustion', 'Internal Combustion', 'Energy', 9, ['steel', 'factories'], { productivity: 1.15, transport: 1.3, energyTier: 3, foodPerWorker: 1.8, pollution: 0.15, urbanCap: 0.04 }, 'Engines, tractors and motor vehicles.', [Res.Oil]),
  T('massprod', 'Mass Production', 'Manufacturing', 9, ['electricity', 'factories'], { productivity: 1.25, manufacturing: 1.4, urbanCap: 0.05 }, 'Assembly lines.'),
  T('radio', 'Radio', 'Communications', 9, ['electricity'], { admin: 2, research: 1.08, literacy: 1 }, 'Broadcast communication.'),
  T('antibiotics', 'Antibiotics', 'Medicine', 9, ['vaccines', 'electricity'], { health: 0.12 }, 'Bacterial infections become curable.'),
  T('flight', 'Powered Flight', 'Transportation', 9, ['combustion'], { transport: 1.15, military: 1.15, navRange: 200 }, 'Aircraft.'),
  T('mechanised', 'Mechanised Warfare', 'Military', 9, ['combustion', 'rifles'], { military: 1.5 }, 'Tanks, aircraft and motorised logistics.'),
  T('greenrev', 'Green Revolution', 'Agriculture', 9, ['fertilisers', 'combustion'], { farmYield: 2.0, foodPerWorker: 2.0 }, 'High-yield varieties and mechanised farms.'),
  T('familyplanning', 'Family Planning', 'Medicine', 9, ['antibiotics'], { birthControl: 0.35 }, 'Reliable contraception.'),
  // 10 Contemporary
  T('computers', 'Computers', 'Computing', 10, ['electricity', 'radio'], { research: 1.3, productivity: 1.15, admin: 3, literacy: 1 }, 'Electronic computation.', [Res.RareMinerals]),
  T('nuclear', 'Nuclear Power', 'Energy', 10, ['electricity', 'science'], { productivity: 1.1, energyTier: 4 }, 'Fission reactors.', [Res.Uranium]),
  T('nukes', 'Nuclear Weapons', 'Military', 10, ['nuclear', 'mechanised', 'flight'], { military: 1.6, reach: 1 }, 'Fission and fusion bombs, delivered by aircraft.', [Res.Uranium]),
  T('containers', 'Container Shipping', 'Transportation', 10, ['flight', 'massprod'], { transport: 1.3, productivity: 1.05, urbanCap: 0.03 }, 'Global logistics.'),
  T('satellites', 'Spaceflight & Satellites', 'Communications', 10, ['computers', 'rocketry'], { research: 1.1, admin: 2 }, 'Orbital communications.'),
  T('internet', 'The Internet', 'Computing', 10, ['computers', 'satellites'], { research: 1.3, productivity: 1.15, literacy: 1, urbanCap: 0.03 }, 'Global information network.'),
  T('automation', 'Automation & Robotics', 'Manufacturing', 10, ['computers', 'massprod'], { productivity: 1.25, manufacturing: 1.4, urbanCap: 0.03 }, 'Self-operating production lines.'),
  T('biotech', 'Biotechnology', 'Medicine', 10, ['antibiotics', 'computers'], { health: 0.08, farmYield: 1.15 }, 'Genetic medicine and crops.'),
  T('renewables', 'Renewable Energy', 'Energy', 10, ['electricity', 'computers'], { energyTier: 4, pollution: -0.25 }, 'Solar, wind and batteries.', [Res.RareMinerals]),
  // 11 Future
  T('ai', 'Artificial Intelligence', 'Computing', 11, ['internet', 'automation'], { research: 1.5, productivity: 1.3 }, 'Machine intelligence.'),
  T('fusion', 'Fusion Power', 'Energy', 11, ['nuclear', 'ai'], { energyTier: 5, productivity: 1.2, pollution: -0.3 }, 'Clean, abundant energy.'),
  T('nanotech', 'Nanotechnology', 'Manufacturing', 11, ['ai', 'biotech'], { productivity: 1.25, health: 0.05 }, 'Molecular manufacturing.'),
  T('genetics', 'Genetic Engineering', 'Medicine', 11, ['biotech', 'ai'], { health: 0.06, farmYield: 1.2 }, 'Rewriting biology.'),
  T('space', 'Space Industry', 'Transportation', 11, ['satellites', 'fusion'], { productivity: 1.1, mining: 1.5 }, 'Orbital industry and asteroid mining.'),
  // ---- Added later. New technologies are appended so that saved worlds keep their technology indices.
  // 9 Modern
  T('rocketry', 'Rocketry', 'Transportation', 9, ['combustion', 'radio'], { military: 1.08 }, 'Liquid-fuelled rockets reach the edge of space.'),
  // 10 Contemporary
  T('icbm', 'Ballistic Missiles', 'Military', 10, ['rocketry', 'computers'], { military: 1.12, reach: 2 }, 'Intercontinental missiles can strike anywhere on the planet within minutes.'),
  T('drones', 'Drones & Precision Weapons', 'Military', 10, ['computers', 'flight'], { military: 1.25 }, 'Remotely piloted aircraft and guided munitions.'),
  // 11 Future
  T('quantum', 'Quantum Computing', 'Computing', 11, ['ai'], { research: 1.3, productivity: 1.05 }, 'Machines that compute with superposition.'),
  T('missileshield', 'Missile Shield', 'Military', 11, ['icbm', 'ai'], { interception: 0.45, military: 1.1 }, 'Space- and ground-based interceptors destroy incoming warheads.'),
  T('autonomous', 'Autonomous Warfare', 'Military', 11, ['ai', 'drones'], { military: 1.5 }, 'Swarms of armed robots fight without human pilots.'),
  T('geoengineering', 'Climate Engineering', 'Energy', 11, ['renewables', 'ai'], { geoengineering: 0.5 }, 'Carbon capture and solar shading to steer the climate.'),
  T('synthfood', 'Synthetic Food', 'Agriculture', 11, ['genetics', 'fusion'], { farmYield: 1.3, foodPerWorker: 1.6, foodResilience: 0.6 }, 'Food grown in vats and vertical farms, independent of sun and weather.'),
  T('longevity', 'Life Extension', 'Medicine', 11, ['genetics', 'nanotech'], { health: 0.06, birthControl: 0.1 }, 'Ageing slowed and many diseases of old age cured.'),
  T('orbital', 'Orbital Habitats', 'Transportation', 11, ['space', 'nanotech'], { productivity: 1.1, urbanCap: 0.03, foodResilience: 0.15 }, 'Cities in orbit and on other worlds.'),
  T('planetarydefence', 'Planetary Defence', 'Transportation', 11, ['space', 'missileshield'], { deflection: 1, interception: 0.15 }, 'Telescopes and interceptors that can turn aside asteroids and comets.'),
  T('superintelligence', 'Superintelligence', 'Computing', 11, ['quantum', 'nanotech'], { research: 1.5, productivity: 1.3, admin: 4 }, 'Minds far beyond human ability design the economy and science.'),
  // Alien technology (only from an artefact that fell from the sky)
  { ...T('xenostudy', 'Xenoarchaeology', 'Mathematics', 11, [], { research: 1.1 }, 'Study of the object that fell from the sky.'), alien: true },
  { ...T('xenometal', 'Xenometallurgy', 'Metallurgy', 11, ['xenostudy', 'iron'], { productivity: 1.15, military: 1.35, mining: 1.2 }, 'Alloys copied from the alien hull.'), alien: true },
  { ...T('xenobiology', 'Xenobiology', 'Medicine', 11, ['xenostudy', 'medicine'], { health: 0.08, farmYield: 1.15 }, 'Organisms and compounds unknown to this world.'), alien: true },
  { ...T('xenoenergy', 'Zero-point Energy', 'Energy', 11, ['xenostudy', 'electricity'], { energyTier: 5, productivity: 1.3, pollution: -0.2 }, 'The alien power source, at last understood.'), alien: true },
  { ...T('xenocognition', 'Alien Cognition', 'Computing', 11, ['xenostudy', 'computers'], { research: 1.6, productivity: 1.1 }, 'Thinking machines reverse-engineered from the artefact.'), alien: true },
  { ...T('gravitics', 'Gravitics', 'Transportation', 11, ['xenoenergy', 'flight'], { transport: 1.4, navRange: 400, military: 1.3, reach: 2, deflection: 1 }, 'Control of gravity itself.'), alien: true },
];

export const TECH_INDEX: Record<string, number> = Object.fromEntries(TECHS.map((t, i) => [t.id, i]));
export const TECH_COUNT = TECHS.length;
export const TECH_REQ_IDX: number[][] = TECHS.map((t) => t.req.map((r) => TECH_INDEX[r]));
/** Technologies on the era ladder per era (alien technologies are outside it). */
export const ERA_TECH_COUNT: number[] = Array.from({ length: 12 }, (_, e) => TECHS.filter((t) => t.era === e && !t.alien).length);
export const IS_ALIEN: boolean[] = TECHS.map((t) => !!t.alien);

/**
 * Research cost by era: grows ×2.03 per era, with an extra factor that slows the Bronze and Iron Ages
 * (calibrated so that a Dawn world usually industrialises between about 1300 and 1900 CE) and the Future era.
 */
export const ERA_COST_MULT = [1, 1.3, 1.8, 1.6, 1.4, 1.3, 1.2, 1.1, 1, 1.1, 1.6, 2.4];
export const eraCost = (era: number) => 50 * Math.pow(2.03, era) * ERA_COST_MULT[Math.max(0, Math.min(11, era))];
export const techCost = (t: Tech) => eraCost(t.era);

export const TECH_CATEGORIES: TechCategory[] = ['Agriculture', 'Metallurgy', 'Construction', 'Mathematics', 'Writing', 'Medicine', 'Navigation',
  'Military', 'Energy', 'Manufacturing', 'Communications', 'Transportation', 'Computing'];

/** Continuous technology level: current era plus the share of the next era's techs already known. */
export function techLevel(techs: ArrayLike<number>, era: number): number {
  if (era >= 11) return 11;
  let k = 0;
  for (let i = 0; i < TECH_COUNT; i++) if (TECHS[i].era === era + 1 && techs[i] && !IS_ALIEN[i]) k++;
  return era + k / Math.max(1, ERA_TECH_COUNT[era + 1]);
}
