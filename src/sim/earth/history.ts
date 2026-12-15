import type { GovType } from '../state';

/**
 * Hand-written historical knowledge used to bring the real-Earth borders to life: broad world
 * regions, the technological era of each region at each start date, government forms, state
 * religions, adjectives, cities and capitals. These are coarse generalisations meant to give a
 * believable starting point for the simulation, not a scholarly reconstruction.
 */

export type Region = 'europe' | 'mena' | 'steppe' | 'siberia' | 'southasia' | 'eastasia' | 'seasia' | 'subsahara'
  | 'namerica' | 'mesoamerica' | 'samerica' | 'oceania' | 'polar';

/** Broad world region of a point (degrees). */
export function regionOf(lon: number, lat: number): Region {
  if (lat < -60 || lat > 78) return 'polar';
  if (lon < -30) {
    if (lat > 24) return 'namerica';
    if (lat > 7 && lon > -118) return 'mesoamerica';
    if (lat > 7) return 'namerica';
    if (lon > -95) return 'samerica';
    return 'oceania';
  }
  if (lon > 150 || (lon > 110 && lat < -10)) return lat > 50 ? 'siberia' : 'oceania';
  if (lat > 56 && lon > 60) return 'siberia';
  if (lat > 35 && lon < 40 && !(lon > 26 && lat < 42)) return 'europe';
  if (lat > 46 && lon < 60) return 'europe';
  if (lat > 42 && lon < 125) return lon > 128 ? 'eastasia' : 'steppe';
  if (lat > 37 && lon > 60 && lon < 75) return 'steppe';
  if (lon < 63 && lat > 15) return 'mena';
  if (lon < 52 && lat > 12 && lon > 32) return 'mena';
  if (lon < 52) return 'subsahara';
  if (lon < 92 && lat > 5) return lat > 36 ? 'steppe' : 'southasia';
  if (lon < 98 && lat > 28) return 'steppe';
  if (lat > 23.5 || (lon >= 105.5 && lat > 20) || (lon > 118 && lat > 18)) return 'eastasia';
  if (lon < 52 + 40 && lat < 5) return 'oceania';
  return 'seasia';
}

const YEARS = [-500, 1, 1000, 1279, 1492, 1715, 1815, 1914, 1938, 1960, 2025];
/** Era index (see ERAS) typical of each region at each start date. */
const REGION_ERA: Record<Region, number[]> = {
  //            -500 1  1000 1279 1492 1715 1815 1914 1938 1960 2010
  europe:      [3, 4, 5, 5, 6, 7, 7, 8, 9, 9, 10],
  mena:        [4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 10],
  steppe:      [3, 3, 4, 5, 5, 6, 6, 7, 8, 9, 9],
  siberia:     [1, 1, 1, 2, 2, 6, 7, 8, 9, 9, 10],
  southasia:   [3, 4, 5, 5, 5, 6, 6, 7, 8, 8, 9],
  eastasia:    [3, 4, 5, 5, 6, 7, 7, 8, 8, 9, 10],
  seasia:      [2, 3, 4, 5, 5, 6, 6, 7, 8, 8, 9],
  subsahara:   [2, 2, 3, 4, 4, 5, 5, 7, 8, 8, 9],
  namerica:    [1, 1, 2, 2, 2, 7, 7, 8, 9, 10, 10],
  mesoamerica: [2, 2, 3, 3, 3, 7, 7, 8, 8, 9, 9],
  samerica:    [2, 2, 3, 3, 3, 7, 7, 8, 8, 9, 9],
  oceania:     [1, 1, 1, 1, 1, 1, 7, 8, 9, 9, 10],
  polar:       [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
};

/** States noticeably ahead of (or behind) their region: [name pattern, years, era change]. */
const ERA_ADJUST: [RegExp, number[], number][] = [
  [/united kingdom|great britain/i, [1815], 1],
  [/china|indonesia|nigeria|pakistan|bangladesh|egypt|iran|turkey|mexico|brazil|argentina|chile|south africa|thailand|malaysia|vietnam|philippines|saudi/i, [2025], 0],
  [/ethiopia|abyssinia/i, [1914, 1938], -1],
  [/afghanistan|nepal|bhutan|tibet|yemen|mongolia/i, [1914, 1938, 1960], -1],
];

/** Column of the per-date tables for a start year (the last column for later years). */
function yearCol(year: number): number {
  const k = YEARS.findIndex((y) => y >= year);
  return k < 0 ? YEARS.length - 1 : k;
}

export function eraFor(region: Region, year: number, name: string): number {
  const k = yearCol(year);
  let era = REGION_ERA[region][k];
  for (const [re, ys, d] of ERA_ADJUST) if (ys.includes(year) && re.test(name)) era += d;
  return Math.max(1, Math.min(10, era));
}

/** Share (0..1) of the region's typical world population density, used to spread people. */
const REGION_DENSITY: Record<Region, number[]> = {
  //            -500 1    1000 1279 1492 1715 1815 1914 1938 1960 2010
  europe:      [0.6, 0.8, 0.7, 0.9, 0.9, 1.0, 1.0, 1.0, 1.0, 0.9, 0.7],
  mena:        [1.0, 1.0, 0.9, 0.8, 0.7, 0.7, 0.7, 0.7, 0.8, 0.9, 1.0],
  steppe:      [0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.4, 0.5, 0.6, 0.6, 0.6],
  siberia:     [0.05, 0.05, 0.05, 0.05, 0.05, 0.05, 0.1, 0.15, 0.2, 0.25, 0.25],
  southasia:   [1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, 1.1, 1.3],
  eastasia:    [0.8, 1.0, 1.0, 1.1, 1.1, 1.2, 1.3, 1.1, 1.1, 1.1, 1.0],
  seasia:      [0.3, 0.3, 0.4, 0.4, 0.5, 0.5, 0.5, 0.6, 0.7, 0.8, 0.9],
  subsahara:   [0.3, 0.3, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.4, 0.5, 0.8],
  namerica:    [0.1, 0.1, 0.1, 0.1, 0.1, 0.05, 0.2, 0.5, 0.5, 0.5, 0.45],
  mesoamerica: [0.4, 0.5, 0.6, 0.6, 0.7, 0.3, 0.4, 0.5, 0.6, 0.7, 0.9],
  samerica:    [0.2, 0.2, 0.25, 0.25, 0.3, 0.1, 0.15, 0.3, 0.35, 0.4, 0.5],
  oceania:     [0.03, 0.03, 0.03, 0.03, 0.03, 0.03, 0.04, 0.15, 0.2, 0.2, 0.2],
  polar:       [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
};
export function densityFor(region: Region, year: number): number {
  return REGION_DENSITY[region][yearCol(year)];
}

/** Estimated world population at each start date. */
export const WORLD_POPULATION: Record<number, number> = {
  [-500]: 100e6, 1: 230e6, 1000: 280e6, 1279: 400e6, 1492: 450e6, 1715: 620e6, 1815: 1.04e9,
  1914: 1.8e9, 1938: 2.25e9, 1960: 3.03e9, 2010: 6.95e9,
};
/** Atmospheric CO₂ (ppm) at each start date. */
export function co2For(year: number): number {
  if (year < 1815) return 280;
  if (year < 1900) return 284;
  if (year < 1930) return 301;
  if (year < 1950) return 310;
  if (year < 2000) return 317;
  return 389;
}

// ------------------------------------------------------------------ governments
const DEMOCRACIES_1938 = /united kingdom|france|united states|netherlands|belgium|sweden|norway|denmark|switzerland|czechoslovakia|canada|australia|new zealand|ireland|finland|iceland|luxembourg/i;
const DEMOCRACIES_1960 = /united kingdom|france|united states|netherlands|belgium|sweden|norway|denmark|switzerland|canada|australia|new zealand|ireland|finland|iceland|luxembourg|west germany|federal republic of germany|italy|austria|israel|india|japan|chile|uruguay|costa rica|venezuela|colombia|ceylon|sri lanka|philippines|turkey|brazil|mexico/i;
const NOT_DEMOCRACY_2010 = /china|russia|belarus|iran|saudi|syria|libya|egypt|sudan|eritrea|ethiopia|zimbabwe|equatorial|chad|cameroon|congo|gabon|rwanda|uganda|angola|uzbek|turkmen|tajik|kazakh|azerbaijan|vietnam|laos|cambodia|myanmar|burma|thailand|north korea|korea, dem|cuba|venezuela|algeria|morocco|jordan|kuwait|qatar|bahrain|emirates|oman|yemen|afghanistan|brunei|swaziland|eswatini|burundi|djibouti|somalia|mauritania|guinea$|togo|burkina|iraq|fiji|kyrgyz/i;

/** A believable form of government for a state at a start date, from its name and date. */
export function governmentFor(name: string, year: number, era: number): GovType {
  const n = name;
  if (year >= 1938 && /soviet|socialist|people's republic|ussr|democratic republic of (viet|korea)|^cuba|north korea|korea, dem|laos|mongolia|china/i.test(n)
    && !(year < 1960 && /china/i.test(n) && !/people's/i.test(n)) && !(year >= 2010 && /mongolia/i.test(n))) return 'socialist';
  if (year >= 1960 && /germany \(east\)|east germany|german democratic|poland|hungary|czechoslovakia|romania|bulgaria|albania|yugoslavia/i.test(n) && year < 1990) return 'socialist';
  if (/caliphate|imamate|papal|holy see|vatican|tibet|teutonic|livonian order|knights/i.test(n) || (year >= 1980 && /^iran/i.test(n))) return 'theocracy';
  if (year >= 1938) {
    if (/saudi|morocco|jordan|kuwait|qatar|bahrain|emirates|oman|brunei|swaziland|eswatini|bhutan|nepal|yemen|afghanistan|ethiopia|libya|iraq|thailand|siam|egypt/i.test(n) && year <= 1960 || /saudi|morocco|jordan|kuwait|qatar|bahrain|emirates|oman|brunei|swaziland|eswatini/i.test(n)) return 'monarchy';
    if (/united states|federal|federation|australia|canada|brazil|india|germany|mexico|nigeria|argentina|malaysia|switzerland/i.test(n)) {
      if (year === 1938 && /germany|brazil|argentina/i.test(n)) return 'authoritarian';
      if (year === 1960 && /nigeria|argentina/i.test(n)) return 'republic';
      return 'federation';
    }
    if (year === 1938) return DEMOCRACIES_1938.test(n) ? 'democracy' : /kingdom/i.test(n) ? 'monarchy' : 'authoritarian';
    if (year === 1960) return DEMOCRACIES_1960.test(n) ? 'democracy' : /kingdom/i.test(n) ? 'monarchy' : 'authoritarian';
    return NOT_DEMOCRACY_2010.test(n) ? 'authoritarian' : 'democracy';
  }
  if (/republic|united provinces|confedera|commonwealth|venice|genoa|novgorod|swiss|switzerland|united states|ragusa|hanse|carthag/i.test(n)) {
    return year >= 1815 && /united states|switzerland|swiss/i.test(n) ? 'democracy' : year >= 1815 ? 'republic' : /carthag|venice|genoa|novgorod|hanse|united provinces/i.test(n) ? 'oligarchy' : 'republic';
  }
  if (/empire|khanate|khaganate|sultanate|horde|ilkhanate|raj|dynasty|shogun|tsardom|mughal|qing|ming|song|han\b|tang|yuan|manchu/i.test(n)) return 'empire';
  if (year >= 1914 && /france|portugal|brazil|mexico|argentina|chile|peru|colombia|venezuela|bolivia|paraguay|uruguay|ecuador|china|liberia|haiti|guatemala|honduras|salvador|nicaragua|costa rica|panama|cuba|dominican/i.test(n)) return year >= 1914 && /france|united states/i.test(n) ? 'democracy' : 'republic';
  if (year >= 1815 && /united states|mexico|argentina|chile|peru|colombia|venezuela|bolivia|paraguay|uruguay|ecuador|haiti|liberia|gran colombia|río de la plata|rio de la plata|central america/i.test(n)) return 'republic';
  if (era <= 2) return 'chiefdom';
  return 'monarchy';
}

// ------------------------------------------------------------------ religions
export interface RealReligion {
  key: string; name: string; color: string; founded: number; origin: [number, number]; deity: string;
  proselytism: number; tolerance: number; organisation: number;
}
export const RELIGIONS: RealReligion[] = [
  { key: 'hellenic', name: 'Greco-Roman polytheism', color: '#c9a86a', founded: -1200, origin: [23.7, 37.98], deity: 'the Olympian gods', proselytism: 0.2, tolerance: 0.8, organisation: 0.4 },
  { key: 'egyptian', name: 'Egyptian religion', color: '#d8b44a', founded: -3100, origin: [31.2, 30.0], deity: 'Amun-Ra', proselytism: 0.1, tolerance: 0.6, organisation: 0.8 },
  { key: 'zoroastrian', name: 'Zoroastrianism', color: '#e07b39', founded: -1000, origin: [53.0, 32.0], deity: 'Ahura Mazda', proselytism: 0.3, tolerance: 0.5, organisation: 0.7 },
  { key: 'judaism', name: 'Judaism', color: '#5b8fd1', founded: -1000, origin: [35.2, 31.78], deity: 'God', proselytism: 0.05, tolerance: 0.5, organisation: 0.7 },
  { key: 'hindu', name: 'Hinduism', color: '#f08c2e', founded: -1500, origin: [83.0, 25.3], deity: 'Brahman', proselytism: 0.2, tolerance: 0.8, organisation: 0.4 },
  { key: 'buddhism', name: 'Buddhism', color: '#f2c94c', founded: -480, origin: [84.98, 24.7], deity: 'the Buddha', proselytism: 0.6, tolerance: 0.9, organisation: 0.6 },
  { key: 'chinese', name: 'Confucianism and Chinese folk religion', color: '#c0392b', founded: -500, origin: [117.0, 35.6], deity: 'Heaven', proselytism: 0.1, tolerance: 0.8, organisation: 0.5 },
  { key: 'shinto', name: 'Shinto and Japanese Buddhism', color: '#e8505b', founded: 500, origin: [135.8, 34.7], deity: 'the kami', proselytism: 0.1, tolerance: 0.8, organisation: 0.5 },
  { key: 'christian', name: 'Christianity', color: '#8e6cc9', founded: 33, origin: [35.2, 31.78], deity: 'God', proselytism: 0.8, tolerance: 0.3, organisation: 0.9 },
  { key: 'catholic', name: 'Catholic Christianity', color: '#9b59b6', founded: 33, origin: [12.45, 41.9], deity: 'God', proselytism: 0.8, tolerance: 0.3, organisation: 1 },
  { key: 'orthodox', name: 'Orthodox Christianity', color: '#5d6fc9', founded: 33, origin: [28.98, 41.01], deity: 'God', proselytism: 0.5, tolerance: 0.4, organisation: 0.8 },
  { key: 'protestant', name: 'Protestant Christianity', color: '#3fa7c9', founded: 1517, origin: [12.65, 51.87], deity: 'God', proselytism: 0.7, tolerance: 0.5, organisation: 0.6 },
  { key: 'sunni', name: 'Sunni Islam', color: '#27ae60', founded: 622, origin: [39.82, 21.42], deity: 'God', proselytism: 0.8, tolerance: 0.5, organisation: 0.7 },
  { key: 'shia', name: 'Shia Islam', color: '#1e8449', founded: 680, origin: [44.03, 32.62], deity: 'God', proselytism: 0.5, tolerance: 0.5, organisation: 0.8 },
  { key: 'meso', name: 'Mesoamerican religion', color: '#d35400', founded: -1000, origin: [-99.13, 19.43], deity: 'Huitzilopochtli', proselytism: 0.3, tolerance: 0.4, organisation: 0.8 },
  { key: 'andean', name: 'Andean religion', color: '#e67e22', founded: -1000, origin: [-71.97, -13.53], deity: 'Inti', proselytism: 0.3, tolerance: 0.5, organisation: 0.8 },
];

type B = [number, number, number, number];
const box = (lon: number, lat: number, b: B) => lon >= b[0] && lon <= b[1] && lat >= b[2] && lat <= b[3];

/**
 * The majority faith of a place at a start date, or null for local folk traditions.
 * Rules run top to bottom; the first that matches wins.
 */
export function religionAt(lon: number, lat: number, year: number): string | null {
  const r = regionOf(lon, lat);
  const christian = (east: boolean) => (year < 1054 ? 'christian' : east ? 'orthodox' : 'catholic');
  const westChurch = (lo: number, la: number) => {
    if (year >= 1550) {
      if (box(lo, la, [-11, 2, 50, 61]) && !box(lo, la, [-11, -5.4, 51.3, 55.2])) return 'protestant';   // Britain (not Ireland)
      if (box(lo, la, [3.3, 7.3, 51.4, 54]) || box(lo, la, [5.5, 15, 50.3, 56]) || box(lo, la, [8, 32, 54.5, 72]) || box(lo, la, [21, 28, 56, 60])) return 'protestant';
    }
    return null;
  };
  // Judaism in modern Israel
  if (year >= 1950 && box(lon, lat, [34.2, 35.7, 29.5, 33.3])) return 'judaism';
  if (r === 'europe') {
    if (year <= 1) {
      if (box(lon, lat, [-10, 36, 35, 46]) || (year === 1 && box(lon, lat, [-10, 10, 42, 52]))) return 'hellenic';
      return null;
    }
    if (year >= 1279 && year < 1500 && box(lon, lat, [-10, -1, 36, 38])) return 'sunni';                   // Granada
    if (year === 1000 && (box(lon, lat, [-10, 0, 36, 41.5]) && lat < 41.5 && lon > -9)) return 'sunni';      // al-Andalus
    if (year >= 1492 && box(lon, lat, [26, 30, 40.5, 42.2])) return 'sunni';                                  // Ottoman Thrace
    if (year >= 1492 && box(lon, lat, [19, 21.1, 39.6, 42.7])) return 'sunni';                               // Albania
    if (year === 1000 && (box(lon, lat, [10, 32, 59, 72]) || box(lon, lat, [20, 45, 52, 72]) && lon > 26)) return lon > 26 && lat < 60 ? 'christian' : null; // pagan north, Christian Rus
    if (year <= 1279 && box(lon, lat, [20.5, 28, 53, 57.5])) return null;                                     // pagan Lithuania
    if (year >= 1320 && year < 1800 && (box(lon, lat, [44, 60, 44, 56]) || box(lon, lat, [32.5, 37, 44.3, 46.3]))) return 'sunni'; // Tatar khanates
    const wc = westChurch(lon, lat);
    if (wc) return wc;
    const east = lon > 26 || (lon > 19 && lat < 46 && !box(lon, lat, [13, 19.5, 42, 47])) || (lon > 23 && lat < 49);
    if (year >= 1000 && box(lon, lat, [14, 24, 46, 50]) ) return christian(false);                            // Hungary, Slovakia
    if (box(lon, lat, [14, 24, 49, 55])) return christian(false);                                             // Poland
    return christian(east);
  }
  if (r === 'mena') {
    if (year < 630) {
      if (box(lon, lat, [24, 36, 21, 32])) return year <= -500 ? 'egyptian' : 'hellenic';
      if (box(lon, lat, [26, 45, 30, 42.5]) || box(lon, lat, [-10, 24, 29, 38])) return year >= 400 ? 'christian' : 'hellenic';
      if (box(lon, lat, [44, 75, 24, 42])) return 'zoroastrian';
      return null;
    }
    if (year < 1492 && box(lon, lat, [26, 45, 36, 42.5]) && year < 1279) return lon < 40 ? christian(true) : 'sunni'; // Byzantine Anatolia
    if (box(lon, lat, [43.4, 46.6, 38.8, 41.3]) || box(lon, lat, [40, 46.7, 41, 43.6])) return christian(true);         // Armenia, Georgia
    if (year >= 1500 && box(lon, lat, [44, 63, 25, 40])) return 'shia';                                                 // Safavid Iran onwards
    if (year >= 1715 && box(lon, lat, [44, 48.5, 29, 33.5])) return 'shia';                                              // southern Iraq
    if (year >= 1500 && box(lon, lat, [44.5, 50.5, 38, 42])) return 'shia';                                              // Azerbaijan
    if (year === 1000 && (box(lon, lat, [24, 36, 21, 32]) || box(lon, lat, [44, 60, 27, 38]))) return 'shia';           // Fatimids, Buwayhids
    if (year < 1300 && box(lon, lat, [31, 34, 12, 22])) return 'christian';                                              // Nubia
    return 'sunni';
  }
  if (r === 'subsahara') {
    if (box(lon, lat, [34, 43, 6, 15.5])) return year < 330 ? null : christian(true);                                    // Ethiopian highlands
    if (year >= 1000 && box(lon, lat, [-18, 25, 10, 16.5])) return 'sunni';                                              // Sahel
    if (year >= 1000 && box(lon, lat, [38, 52, -12, 12]) && lon > 39 && !box(lon, lat, [34, 43, 6, 15.5])) return 'sunni';// Swahili coast, Somalia
    if (year >= 1914 && box(lon, lat, [-18, 15, 4, 10])) return lat > 8 ? 'sunni' : 'protestant';
    if (year >= 1960) {
      if (box(lon, lat, [10, 32, -35, 4]) && (box(lon, lat, [11, 31, -14, 4]))) return 'catholic';                       // Congo, Angola
      if (box(lon, lat, [11, 41, -35, 4])) return 'protestant';
    }
    if (year >= 1815 && box(lon, lat, [16, 33, -35, -28])) return 'protestant';                                         // Cape
    return null;
  }
  if (r === 'steppe') {
    if (lon > 110 && lat < 44 && year >= 1) return 'chinese';                                                       // northern China
    if (box(lon, lat, [75, 100, 27, 37]) && lon > 78) return year >= 700 ? 'buddhism' : null;                           // Tibet
    if (year >= 1715 && box(lon, lat, [87, 125, 41, 53])) return 'buddhism';                                             // Mongolia
    if (year >= 900 && box(lon, lat, [40, 90, 35, 52])) return 'sunni';                                                  // Central Asia
    if (year <= 600 && box(lon, lat, [55, 75, 35, 43])) return 'zoroastrian';
    if (year >= 1715 && lat > 49 && lon < 60) return 'orthodox';
    return null;
  }
  if (r === 'siberia') return year >= 1715 && lat < 70 ? 'orthodox' : null;
  if (r === 'southasia') {
    if (year <= 1 && box(lon, lat, [79, 82, 5, 10])) return year >= -250 ? 'buddhism' : 'hindu';                         // Sri Lanka
    if (year > 1 && box(lon, lat, [79, 82, 5, 10])) return 'buddhism';
    if (year >= 1000 && (box(lon, lat, [60, 75, 24, 37]) || box(lon, lat, [60, 71, 23, 30]))) return 'sunni';            // Indus, Afghanistan
    if (year >= 1715 && box(lon, lat, [88, 92.7, 21, 26.6])) return 'sunni';                                             // east Bengal
    if (year >= 1000 && box(lon, lat, [60, 66, 29, 37])) return 'sunni';
    if (box(lon, lat, [85, 92, 26.3, 29])) return 'buddhism';                                                             // Himalaya
    return 'hindu';
  }
  if (r === 'eastasia') {
    if (box(lon, lat, [129, 146, 30, 46])) return year >= 600 ? 'shinto' : null;                                         // Japan
    if (box(lon, lat, [124, 130, 33, 43])) return year >= 2010 && lat < 38.3 ? 'protestant' : year >= 300 && year < 1400 ? 'buddhism' : year >= 300 ? 'chinese' : null; // Korea
    if (year >= 1715 && box(lon, lat, [119.5, 122.5, 21.8, 25.5]) && year >= 2010) return 'chinese';
    if (box(lon, lat, [98, 125, 18, 42])) return year >= 1279 && box(lon, lat, [98, 102, 20, 30]) ? 'buddhism' : 'chinese';
    if (box(lon, lat, [102, 110, 8, 23.5])) return year >= 1 ? 'chinese' : null;                                          // Vietnam
    return null;
  }
  if (r === 'seasia') {
    if (box(lon, lat, [92, 110, 5, 28]) && !box(lon, lat, [102.5, 110, 8, 23.5])) return year >= 1000 ? 'buddhism' : year >= 1 ? 'hindu' : null; // Burma, Siam, Cambodia, Laos
    if (box(lon, lat, [102, 110, 8, 23.5])) return year >= 1 ? 'chinese' : null;
    if (box(lon, lat, [116, 127, 4.5, 21])) return year >= 1600 ? (lat < 8.5 && lon > 119 ? 'sunni' : 'catholic') : year >= 1400 && lat < 8 ? 'sunni' : null; // Philippines
    if (year >= 1492 && box(lon, lat, [95, 120, -9, 7])) return 'sunni';                                                 // Malaya, Sumatra, Java
    if (year >= 1715 && box(lon, lat, [95, 141, -11, 7]) && !box(lon, lat, [114.5, 116, -9, -8])) return lon > 130 ? 'protestant' : 'sunni';
    if (box(lon, lat, [114.5, 116, -9, -8])) return year >= 400 ? 'hindu' : null;                                        // Bali
    if (year >= 400 && year < 1492 && box(lon, lat, [95, 120, -9, 7])) return year >= 1279 && lon < 101 ? 'sunni' : 'hindu';
    return null;
  }
  if (r === 'mesoamerica') {
    if (year >= 1600) return lon > -78 && lat > 17 && box(lon, lat, [-80, -60, 17, 25]) && year >= 1960 && box(lon, lat, [-85, -74, 19.5, 23.5]) ? 'catholic' : lat > 17 && lon > -80 && box(lon, lat, [-80, -60, 10, 19]) && !box(lon, lat, [-75, -68, 17.5, 20]) ? 'protestant' : 'catholic';
    if (year >= 1 && box(lon, lat, [-106, -86, 13, 22.5])) return 'meso';
    return null;
  }
  if (r === 'samerica') {
    if (year >= 1600) return box(lon, lat, [-62, -51, 1.5, 9]) ? 'protestant' : 'catholic';
    if (year >= 1000 && box(lon, lat, [-81, -64, -25, 2])) return 'andean';
    return null;
  }
  if (r === 'namerica') {
    if (year < 1600) return null;
    if (box(lon, lat, [-80, -57, 44, 53]) && lon < -64 && lat < 50 || box(lon, lat, [-79.5, -64, 45, 50])) return 'catholic';  // Quebec
    if (lat < 31.5 && lon > -118 && lon < -95 && year >= 1815) return 'catholic';                                       // Mexico's north
    if (year < 1815 && lon < -95) return lon < -100 && lat < 38 ? 'catholic' : null;                                    // New Spain frontier
    if (year < 1815 && lon < -85) return null;
    if (year < 1914 && lat > 55) return null;
    return 'protestant';
  }
  if (r === 'oceania') {
    if (year >= 1815 && box(lon, lat, [112, 180, -48, -10])) return year >= 1914 || lon > 140 ? 'protestant' : null;     // Australia, NZ
    if (year >= 1914 && (lon > 140 || lon < -120)) return 'protestant';
    if (year >= 1492 && box(lon, lat, [92, 120, -9, 7])) return 'sunni';
    return null;
  }
  return null;
}

/** The faith of a ruling dynasty when it differs from most of its subjects (e.g. Muslim sultans in India). */
export function rulerFaith(name: string, year: number): string | null {
  if (year >= 1000 && /sultanat|emirate|caliphate|mughal|nizam|hyderabad|khanate of k|ghaznavid|bengal sultanate|deccan/i.test(name)) return /safavid|qajar|buyid|fatimid/i.test(name) ? 'shia' : 'sunni';
  return null;
}

// ------------------------------------------------------------------ names
const ADJ: [RegExp, string][] = [
  [/roman/i, 'Roman'], [/byzantine|eastern roman/i, 'Byzantine'], [/achaemenid/i, 'Persian'], [/parthia/i, 'Parthian'], [/sasanian|sassanid/i, 'Sasanian'],
  [/carthag/i, 'Carthaginian'], [/^han\b|han empire|han dynasty/i, 'Han'], [/\bsong\b/i, 'Song'], [/ming/i, 'Ming'], [/qing|manchu/i, 'Qing'], [/yuan|great khanate/i, 'Yuan'],
  [/mughal/i, 'Mughal'], [/ottoman/i, 'Ottoman'], [/safavid/i, 'Safavid'], [/timurid/i, 'Timurid'], [/golden horde/i, 'Horde'], [/ilkhan/i, 'Ilkhanid'],
  [/chagatai/i, 'Chagatai'], [/mamluk|mamluke/i, 'Mamluk'], [/abbasid/i, 'Abbasid'], [/fatimid/i, 'Fatimid'], [/umayyad|córdoba|cordoba/i, 'Andalusi'],
  [/holy roman/i, 'Imperial'], [/kyiv|kiev|rus\b/i, 'Rus'], [/muscovy|moscow/i, 'Muscovite'], [/inca|tawantinsuyu/i, 'Inca'], [/aztec|mexica/i, 'Aztec'],
  [/united kingdom|great britain|^england|english/i, 'British'], [/france|french|frankish/i, 'French'], [/spain|castile|spanish/i, 'Spanish'], [/portug/i, 'Portuguese'],
  [/netherlands|dutch|united provinces/i, 'Dutch'], [/belgi/i, 'Belgian'], [/german|prussia/i, 'German'], [/austria/i, 'Austrian'], [/hungar/i, 'Hungarian'],
  [/ital|sardinia/i, 'Italian'], [/poland|polish/i, 'Polish'], [/swed/i, 'Swedish'], [/denmark|danish/i, 'Danish'], [/norw/i, 'Norwegian'], [/finland/i, 'Finnish'],
  [/russia|soviet|ussr/i, 'Russian'], [/ukrain/i, 'Ukrainian'], [/greece|greek|hellen/i, 'Greek'], [/turkey|turkish/i, 'Turkish'], [/persia|iran/i, 'Iranian'],
  [/iraq/i, 'Iraqi'], [/syria/i, 'Syrian'], [/egypt/i, 'Egyptian'], [/saudi|arabia/i, 'Saudi'], [/israel/i, 'Israeli'], [/morocc/i, 'Moroccan'], [/algeria/i, 'Algerian'],
  [/ethiopia|abyssinia/i, 'Ethiopian'], [/nigeria/i, 'Nigerian'], [/south africa/i, 'South African'], [/congo/i, 'Congolese'], [/kenya/i, 'Kenyan'],
  [/british raj|^india/i, 'Indian'], [/pakistan/i, 'Pakistani'], [/bangladesh/i, 'Bangladeshi'], [/china|chinese/i, 'Chinese'], [/japan/i, 'Japanese'], [/korea/i, 'Korean'],
  [/viet/i, 'Vietnamese'], [/thai|siam|rattanakosin|ayutthaya/i, 'Siamese'], [/burma|myanmar/i, 'Burmese'], [/indonesia|netherlands indies|dutch east indies/i, 'Indonesian'],
  [/philippin/i, 'Filipino'], [/mongol/i, 'Mongol'], [/tibet/i, 'Tibetan'], [/afghan/i, 'Afghan'], [/united states/i, 'American'], [/canada/i, 'Canadian'],
  [/mexic/i, 'Mexican'], [/brazil/i, 'Brazilian'], [/argentin|río de la plata|rio de la plata/i, 'Argentine'], [/chile/i, 'Chilean'], [/peru/i, 'Peruvian'],
  [/colombia|new granada/i, 'Colombian'], [/venezuela/i, 'Venezuelan'], [/australia/i, 'Australian'], [/new zealand/i, 'New Zealand'], [/cuba/i, 'Cuban'],
  [/maratha/i, 'Maratha'], [/mali\b/i, 'Malian'], [/songhai/i, 'Songhai'], [/kanem|bornu/i, 'Kanembu'], [/zhou/i, 'Zhou'], [/kush|meroe/i, 'Kushite'],
];

/** "Kingdom of France" → "France"; keeps the name when nothing obvious can be removed. */
export function shortName(name: string): string {
  let n = name.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  n = n.replace(/^(the )?(kingdom|empire|sultanate|emirate|khanate|duchy|grand duchy|principality|republic|tsardom|caliphate|state|imamate|county|march) of (the )?/i, '');
  return n.length >= 2 ? n : name;
}

export function adjectiveFor(name: string): string {
  for (const [re, a] of ADJ) if (re.test(name)) return a;
  const s = shortName(name).replace(/\s+(empire|kingdom|sultanate|khanate|khaganate|emirate|dynasty|confederacy|confederation|states|state)$/i, '');
  return s;
}

/** Culture name for a people or cultural area named in the source. */
export function cultureNameFor(name: string): string {
  const s = name.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\b(hunter-gatherers|hunters-gatherers|hunter gatherers|peoples|tribes|cultures?|farmers|pastoralists|pastoral nomads|nomads|foragers)\b/gi, '').trim();
  return (s || name).replace(/\s+/g, ' ');
}
