/**
 * Broad culture areas of stateless peoples (foragers, herders and village farmers living outside
 * the states of a start date). The first entry whose box contains a place, and whose dates cover
 * the start year, names the culture there. Boxes are [west, south, east, north] in degrees.
 */
export interface PeopleArea { name: string; box: [number, number, number, number]; from?: number; to?: number; farming?: number }

export const PEOPLE_AREAS: PeopleArea[] = [
  // Europe
  { name: 'Britons', box: [-11, 49.8, 2, 61], to: 500, farming: 0.8 },
  { name: 'Gaels', box: [-11, 51, -5.4, 56], to: 1200, farming: 0.7 },
  { name: 'Celts', box: [-5, 42, 10, 52], to: 100, farming: 0.8 },
  { name: 'Germanic peoples', box: [5, 47, 25, 58], to: 900, farming: 0.8 },
  { name: 'Norse', box: [4, 55, 32, 72], to: 1200, farming: 0.6 },
  { name: 'Balts', box: [20, 53, 30, 58.5], to: 1300, farming: 0.7 },
  { name: 'Slavs', box: [14, 44, 40, 58], to: 1000, farming: 0.7 },
  { name: 'Sami', box: [12, 63, 42, 72], farming: 0 },
  { name: 'Finno-Ugric peoples', box: [22, 56, 62, 70], to: 1700, farming: 0.3 },
  { name: 'Sarmatians', box: [22, 44, 60, 54], to: 400, farming: 0.2 },
  { name: 'Pechenegs', box: [22, 44, 60, 54], to: 1100, farming: 0.2 },
  { name: 'Cumans', box: [22, 44, 60, 54], to: 1500, farming: 0.2 },
  // North Africa and the Near East
  { name: 'Berbers', box: [-18, 15, 15, 37], farming: 0.4 },
  { name: 'Libyan nomads', box: [15, 15, 30, 33], farming: 0.2 },
  { name: 'Bedouin Arabs', box: [32, 12, 60, 33], farming: 0.2 },
  { name: 'Kurds', box: [38, 34, 48, 40], farming: 0.6 },
  { name: 'Baloch', box: [58, 24, 70, 31], farming: 0.4 },
  { name: 'Pashtuns', box: [62, 29, 72, 36.5], farming: 0.5 },
  // Steppe and Siberia
  { name: 'Turkmen', box: [52, 35, 63, 43], farming: 0.3 },
  { name: 'Saka nomads', box: [46, 38, 90, 56], to: 400, farming: 0.1 },
  { name: 'Turkic nomads', box: [46, 38, 90, 56], to: 1300, farming: 0.1 },
  { name: 'Kazakhs', box: [46, 38, 90, 56], farming: 0.1 },
  { name: 'Mongols', box: [87, 41, 125, 53], farming: 0.05 },
  { name: 'Tibetans', box: [75, 27, 104, 37], farming: 0.5 },
  { name: 'Jurchens', box: [120, 40, 142, 56], to: 1700, farming: 0.4 },
  { name: 'Tungusic peoples', box: [100, 45, 160, 72], farming: 0 },
  { name: 'Yakuts', box: [110, 56, 145, 72], from: 1300, farming: 0 },
  { name: 'Samoyeds', box: [40, 60, 110, 78], farming: 0 },
  { name: 'Siberian peoples', box: [40, 48, 180, 78], farming: 0 },
  { name: 'Chukchi', box: [160, 60, 180, 72], farming: 0 },
  { name: 'Ainu', box: [139.5, 41, 156, 52], farming: 0.1 },
  // South, East and South-East Asia
  { name: 'Yayoi peoples', box: [128, 30, 146, 42], to: 400, farming: 0.6 },
  { name: 'Dravidian peoples', box: [73, 6, 86, 22], farming: 0.7 },
  { name: 'Indo-Aryan peoples', box: [66, 20, 92, 34], farming: 0.7 },
  { name: 'Hill peoples', box: [90, 18, 110, 30], farming: 0.6 },
  { name: 'Qiang', box: [95, 27, 108, 37], to: 1000, farming: 0.4 },
  { name: 'Yue peoples', box: [100, 18, 122, 30], to: 1, farming: 0.6 },
  { name: 'Austroasiatic peoples', box: [92, 8, 110, 23], farming: 0.6 },
  { name: 'Malay peoples', box: [95, -9, 120, 8], farming: 0.5 },
  { name: 'Dayak', box: [108, -4.5, 119, 7.5], farming: 0.4 },
  { name: 'Filipino peoples', box: [116, 4.5, 127, 21], farming: 0.6 },
  { name: 'Austronesians', box: [119, -11, 135, 6], farming: 0.4 },
  { name: 'Formosan peoples', box: [119.5, 21.5, 122.5, 25.5], farming: 0.4 },
  { name: 'Papuans', box: [130, -12, 156, 0], farming: 0.4 },
  // Oceania
  { name: 'Aboriginal Australians', box: [112, -45, 154, -9], farming: 0 },
  { name: 'Māori', box: [165, -48, 179, -34], from: 1300, farming: 0.3 },
  { name: 'Polynesians', box: [-180, -48, -120, 30], from: 1000, farming: 0.5 },
  { name: 'Melanesians', box: [156, -23, 180, 0], farming: 0.5 },
  { name: 'Micronesians', box: [130, 0, 180, 22], farming: 0.4 },
  // Africa
  { name: 'Malagasy', box: [43, -26, 51, -11.5], from: 600, farming: 0.6 },
  { name: 'Tuareg', box: [-6, 15, 15, 26], from: 600, farming: 0.1 },
  { name: 'Fulani', box: [-17.5, 9, 15, 17], from: 1000, farming: 0.4 },
  { name: 'West African farmers', box: [-17.5, 4, 15, 17], farming: 0.7 },
  { name: 'Nilotic peoples', box: [24, 2, 37, 15], farming: 0.4 },
  { name: 'Cushitic peoples', box: [35, -4, 52, 13], farming: 0.4 },
  { name: 'Khoisan', box: [11, -35, 26, -16], farming: 0 },
  { name: 'Khoisan', box: [11, -35, 36, -16], to: 500, farming: 0 },
  { name: 'Batwa', box: [9, -5, 31, 4], to: 1, farming: 0 },
  { name: 'Bantu peoples', box: [-18, -35, 52, 6], farming: 0.6 },
  { name: 'Central Sudanic peoples', box: [12, 4, 26, 15], farming: 0.6 },
  // Americas
  { name: 'Inuit', box: [-180, 58, -10, 84], from: 1100, farming: 0 },
  { name: 'Paleo-Eskimos', box: [-180, 58, -10, 84], farming: 0 },
  { name: 'Aleut', box: [-180, 50, -155, 58], farming: 0 },
  { name: 'Athabaskan peoples', box: [-168, 52, -100, 70], farming: 0 },
  { name: 'Cree', box: [-110, 48, -60, 60], farming: 0 },
  { name: 'Pacific Northwest peoples', box: [-135, 40, -118, 60], farming: 0 },
  { name: 'Californian peoples', box: [-125, 30, -114, 42], farming: 0 },
  { name: 'Pueblo peoples', box: [-114, 30, -103, 40], from: 700, farming: 0.6 },
  { name: 'Great Basin peoples', box: [-121, 35, -108, 46], farming: 0 },
  { name: 'Plains peoples', box: [-112, 30, -95, 50], farming: 0.1 },
  { name: 'Mississippian peoples', box: [-97, 29, -82, 40], from: 800, to: 1600, farming: 0.6 },
  { name: 'Iroquoian peoples', box: [-82, 40, -70, 46], from: 900, farming: 0.6 },
  { name: 'Algonquian peoples', box: [-97, 36, -52, 52], farming: 0.4 },
  { name: 'Southeastern peoples', box: [-97, 24, -75, 37], farming: 0.5 },
  { name: 'Chichimeca', box: [-117, 21, -97, 32], farming: 0.1 },
  { name: 'Mesoamerican peoples', box: [-106, 13, -86, 22], farming: 0.8 },
  { name: 'Taíno', box: [-85, 17, -60, 24], farming: 0.6 },
  { name: 'Caribs', box: [-66, 10, -59, 18], farming: 0.5 },
  { name: 'Chibchan peoples', box: [-86, 5, -72, 13], farming: 0.6 },
  { name: 'Andean peoples', box: [-82, -32, -63, 5], farming: 0.7 },
  { name: 'Mapuche', box: [-76, -44, -63, -32], farming: 0.4 },
  { name: 'Patagonians', box: [-77, -56, -55, -38], farming: 0 },
  { name: 'Guaraní', box: [-63, -33, -45, -17], farming: 0.4 },
  { name: 'Pampas peoples', box: [-66, -42, -55, -30], farming: 0 },
  { name: 'Tupi peoples', box: [-56, -30, -34, -2], farming: 0.4 },
  { name: 'Amazonian peoples', box: [-82, -20, -44, 10], farming: 0.3 },
];

export function peopleAt(lon: number, lat: number, year: number): PeopleArea {
  for (const a of PEOPLE_AREAS) {
    if ((a.from ?? -1e9) > year || (a.to ?? 1e9) < year) continue;
    if (lon >= a.box[0] && lon <= a.box[2] && lat >= a.box[1] && lat <= a.box[3]) return a;
  }
  return { name: 'Local peoples', box: [-180, -90, 180, 90], farming: 0.2 };
}
