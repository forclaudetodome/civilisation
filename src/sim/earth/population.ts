/**
 * Approximate population of each modern country around 2023, in millions (rounded public
 * figures). Real Earth calibrates each country's carrying capacity so that a fully modern society
 * there can support roughly its real present-day population; earlier start dates then follow from
 * the lower farm yields of their technology.
 */
const RAW = `Afghanistan:41;Albania:2.8;Algeria:45;Angola:36;Argentina:46;Armenia:2.8;Australia:26.5;Austria:9.1;Azerbaijan:10.1;Bahamas:0.4;Bahrain:1.5;
Bangladesh:172;Belarus:9.2;Belgium:11.7;Belize:0.4;Benin:13.7;Bhutan:0.8;Bolivia:12.4;Bosnia and Herz.:3.2;Botswana:2.7;Brazil:216;Brunei:0.45;Bulgaria:6.5;
Burkina Faso:23;Burundi:13;Cambodia:17;Cameroon:28;Canada:39;Central African Rep.:5.7;Chad:18;Chile:19.6;China:1410;Colombia:52;Congo:6;Costa Rica:5.2;
Croatia:3.9;Cuba:11;Cyprus:1.3;N. Cyprus:0.4;Czechia:10.9;Côte d'Ivoire:28;Dem. Rep. Congo:102;Denmark:5.9;Djibouti:1.1;Dominican Rep.:11.3;Ecuador:18;
Egypt:112;El Salvador:6.3;Eq. Guinea:1.7;Eritrea:3.7;Estonia:1.3;eSwatini:1.2;Ethiopia:126;Fiji:0.9;Finland:5.6;France:68;Gabon:2.4;Gambia:2.7;Georgia:3.7;
Germany:84;Ghana:34;Greece:10.4;Greenland:0.06;Guatemala:18;Guinea:14;Guinea-Bissau:2.1;Guyana:0.8;Haiti:11.7;Honduras:10.6;Hungary:9.6;Iceland:0.39;
India:1428;Indonesia:277;Iran:89;Iraq:45;Ireland:5.3;Israel:9.8;Italy:59;Jamaica:2.8;Japan:124;Jordan:11.3;Kazakhstan:20;Kenya:55;Kosovo:1.8;Kuwait:4.3;
Kyrgyzstan:7;Laos:7.6;Latvia:1.9;Lebanon:5.4;Lesotho:2.3;Liberia:5.4;Libya:6.9;Lithuania:2.9;Luxembourg:0.66;Macedonia:1.8;Madagascar:30;Malawi:21;
Malaysia:34;Mali:23;Mauritania:4.9;Mexico:128;Moldova:2.5;Mongolia:3.4;Montenegro:0.62;Morocco:37.5;Mozambique:34;Myanmar:54;Namibia:2.6;Nepal:30.9;
Netherlands:17.9;New Caledonia:0.27;New Zealand:5.2;Nicaragua:7;Niger:27;Nigeria:224;North Korea:26;Norway:5.5;Oman:4.6;Pakistan:240;Palestine:5.4;
Panama:4.5;Papua New Guinea:10.3;Paraguay:6.9;Peru:34;Philippines:117;Poland:37.6;Portugal:10.4;Puerto Rico:3.2;Qatar:2.7;Romania:19;Russia:144;Rwanda:14;
S. Sudan:11;Saudi Arabia:36.9;Senegal:17.8;Serbia:6.6;Sierra Leone:8.8;Singapore:5.9;Slovakia:5.4;Slovenia:2.1;Solomon Is.:0.74;Somalia:14;Somaliland:4.5;
South Africa:60;South Korea:51.7;Spain:48;Sri Lanka:22;Sudan:48;Suriname:0.62;Sweden:10.5;Switzerland:8.8;Syria:23;Taiwan:23.9;Tajikistan:10;Tanzania:67;
Thailand:72;Timor-Leste:1.3;Togo:9;Trinidad and Tobago:1.5;Tunisia:12.5;Turkey:85;Turkmenistan:6.5;Uganda:48;Ukraine:37;United Arab Emirates:9.5;
United Kingdom:68;United States of America:335;Uruguay:3.4;Uzbekistan:35;Vanuatu:0.33;Venezuela:28;Vietnam:99;W. Sahara:0.6;Yemen:34;Zambia:20.6;Zimbabwe:16.7;
Hong Kong:7.5;Falkland Is.:0.004;Fr. S. Antarctic Lands:0;Faeroe Is.:0.05;Åland:0.03;Cabo Verde:0.6;Comoros:0.85;Mauritius:1.3;São Tomé and Principe:0.23;
Samoa:0.22;Fr. Polynesia:0.28;Malta:0.53;Barbados:0.28;Andorra:0.08;Monaco:0.04;Liechtenstein:0.04;San Marino:0.03;Vatican:0.001;Macao:0.7;Antarctica:0`;

export const POPULATION_2023: Record<string, number> = Object.fromEntries(
  RAW.replace(/\n/g, '').split(';').filter(Boolean).map((kv) => { const i = kv.lastIndexOf(':'); return [kv.slice(0, i).trim(), Number(kv.slice(i + 1)) * 1e6]; }),
);
