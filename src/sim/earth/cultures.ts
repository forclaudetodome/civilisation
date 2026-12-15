/**
 * The broad culture of the people living in a modern country's territory at a start date, used
 * for regions ruled by a state of another culture (an empire's provinces, a colony). Null means
 * the culture comes from the stateless culture areas in peoples.ts instead.
 */
const GROUPS: [string[], string | ((y: number) => string | null)][] = [
  [['United Kingdom'], (y) => (y < 500 ? 'Britons' : 'English')],
  [['Ireland'], 'Irish'],
  [['France', 'Monaco'], (y) => (y < 500 ? 'Gauls' : 'French')],
  [['Belgium', 'Luxembourg'], (y) => (y < 500 ? 'Belgae' : 'Flemish and Walloon')],
  [['Netherlands'], (y) => (y < 500 ? 'Frisians' : 'Dutch')],
  [['Spain', 'Andorra'], (y) => (y < 700 ? 'Hispano-Romans' : 'Spanish')],
  [['Portugal'], (y) => (y < 700 ? 'Lusitanians' : 'Portuguese')],
  [['Italy', 'San Marino', 'Vatican', 'Malta'], (y) => (y < 500 ? 'Latins' : 'Italian')],
  [['Germany', 'Austria', 'Liechtenstein'], (y) => (y < 500 ? 'Germanic peoples' : 'German')],
  [['Switzerland'], (y) => (y < 500 ? 'Helvetii' : 'Swiss')],
  [['Denmark', 'Norway', 'Sweden', 'Iceland', 'Faeroe Is.'], 'Scandinavian'],
  [['Finland', 'Estonia', 'Åland'], 'Finnic'],
  [['Latvia', 'Lithuania'], 'Baltic'],
  [['Poland'], (y) => (y < 600 ? 'Slavs' : 'Polish')],
  [['Czechia', 'Slovakia'], (y) => (y < 600 ? 'Marcomanni' : 'Czech and Slovak')],
  [['Hungary'], (y) => (y < 900 ? 'Pannonians' : 'Hungarian')],
  [['Romania', 'Moldova'], (y) => (y < 600 ? 'Dacians' : 'Romanian')],
  [['Slovenia', 'Croatia', 'Bosnia and Herz.', 'Serbia', 'Montenegro', 'Kosovo'], (y) => (y < 600 ? 'Illyrians' : 'South Slavs')],
  [['Bulgaria', 'Macedonia'], (y) => (y < 600 ? 'Thracians' : 'Bulgarian')],
  [['Albania'], (y) => (y < 600 ? 'Illyrians' : 'Albanian')],
  [['Greece', 'Cyprus', 'N. Cyprus'], 'Greek'],
  [['Russia', 'Belarus', 'Ukraine'], (y) => (y < 800 ? null : y < 1500 ? 'Rus' : 'Russian')],
  [['Turkey'], (y) => (y < 1100 ? 'Anatolian Greeks' : 'Turkish')],
  [['Armenia'], 'Armenian'], [['Georgia'], 'Georgian'],
  [['Azerbaijan'], (y) => (y < 1100 ? 'Caucasian Albanians' : 'Azerbaijani')],
  [['Syria', 'Lebanon', 'Jordan', 'Iraq', 'Kuwait', 'Israel', 'Palestine'], (y) => (y < 700 ? 'Aramaeans' : 'Arab')],
  [['Saudi Arabia', 'Yemen', 'Oman', 'United Arab Emirates', 'Qatar', 'Bahrain'], 'Arab'],
  [['Egypt'], 'Egyptian'],
  [['Libya', 'Tunisia', 'Algeria', 'Morocco', 'W. Sahara', 'Mauritania'], (y) => (y < 700 ? 'Berbers' : 'Maghrebi')],
  [['Sudan'], (y) => (y < 1500 ? 'Nubian' : 'Sudanese')],
  [['Ethiopia', 'Eritrea'], 'Abyssinian'],
  [['Iran'], 'Persian'], [['Afghanistan'], (y) => (y < 1700 ? 'Khorasani' : 'Afghan')], [['Tajikistan'], 'Tajik'],
  [['Uzbekistan', 'Turkmenistan', 'Kyrgyzstan', 'Kazakhstan'], (y) => (y < 500 ? 'Saka' : 'Turkic')],
  [['Pakistan'], 'Punjabi and Sindhi'], [['India'], 'Indian'], [['Bangladesh'], 'Bengali'], [['Nepal', 'Bhutan'], 'Himalayan'], [['Sri Lanka'], 'Sinhalese'],
  [['China', 'Hong Kong', 'Macao'], 'Chinese'], [['Taiwan'], (y) => (y < 1650 ? null : 'Chinese')], [['Mongolia'], 'Mongol'],
  [['North Korea', 'South Korea'], 'Korean'], [['Japan'], 'Japanese'], [['Vietnam'], 'Vietnamese'], [['Laos'], 'Lao'], [['Cambodia'], 'Khmer'],
  [['Thailand'], (y) => (y < 1200 ? 'Mon' : 'Thai')], [['Myanmar'], 'Burmese'],
  [['Malaysia', 'Brunei', 'Singapore'], 'Malay'], [['Indonesia', 'Timor-Leste'], (y) => (y < 1900 ? null : 'Indonesian')], [['Philippines'], (y) => (y < 1600 ? null : 'Filipino')],
  [['Mexico', 'Guatemala', 'Honduras', 'El Salvador', 'Nicaragua', 'Costa Rica', 'Panama'], (y) => (y < 1600 ? null : 'Mexican and Central American')],
  [['Cuba', 'Dominican Rep.', 'Puerto Rico'], (y) => (y < 1600 ? null : 'Hispanic Caribbean')],
  [['Colombia', 'Venezuela', 'Ecuador'], (y) => (y < 1600 ? null : 'Gran Colombian')],
  [['Peru', 'Bolivia'], (y) => (y < 1600 ? null : 'Andean Spanish')], [['Chile'], (y) => (y < 1700 ? null : 'Chilean')],
  [['Argentina', 'Uruguay', 'Paraguay'], (y) => (y < 1700 ? null : 'Rioplatense')], [['Brazil'], (y) => (y < 1600 ? null : 'Brazilian')],
  [['United States of America'], (y) => (y < 1750 ? null : 'American')], [['Canada'], (y) => (y < 1750 ? null : 'Canadian')],
  [['Australia'], (y) => (y < 1850 ? null : 'Australian')], [['New Zealand'], (y) => (y < 1850 ? null : 'New Zealander')],
  [['South Africa'], (y) => (y < 1900 ? null : 'South African')],
];
const BY_COUNTRY = new Map<string, string | ((y: number) => string | null)>();
for (const [cs, v] of GROUPS) for (const c of cs) BY_COUNTRY.set(c, v);

export function countryCulture(country: string, year: number): string | null {
  const v = BY_COUNTRY.get(country);
  if (v === undefined) return null;
  return typeof v === 'string' ? v : v(year);
}
