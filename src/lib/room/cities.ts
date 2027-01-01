// The towns a fan can pick for Side Stage's map. Each is a town centre, to about
// a tenth of a degree: nothing finer than a town is ever asked for or shown.
// "Name lat lon" by country. Names fans also type for the same place follow "=".

const TOWNS: Record<string, string> = {
  AU: "Sydney -33.9 151.2;Melbourne=Melb -37.8 145;Brisbane=Brissy -27.5 153;Perth -31.95 115.9;Adelaide -34.9 138.6;Gold Coast=Surfers Paradise -28 153.4;Canberra -35.3 149.1;Newcastle=Newy -32.9 151.8;Wollongong -34.4 150.9;Sunshine Coast=Maroochydore=Noosa -26.65 153.1;Central Coast=Gosford -33.4 151.3;Geelong -38.1 144.4;Hobart -42.9 147.3;Launceston -41.4 147.1;Townsville -19.3 146.8;Cairns -16.9 145.8;Toowoomba -27.6 151.95;Darwin -12.5 130.8;Ballarat -37.6 143.9;Bendigo -36.8 144.3;Albury=Wodonga=Albury Wodonga -36.1 146.9;Mackay -21.1 149.2;Rockhampton -23.4 150.5;Bundaberg -24.9 152.3;Hervey Bay -25.3 152.8;Gladstone -23.8 151.3;Wagga Wagga=Wagga -35.1 147.4;Coffs Harbour -30.3 153.1;Port Macquarie -31.4 152.9;Byron Bay -28.6 153.6;Lismore -28.8 153.3;Tamworth -31.1 150.9;Orange -33.3 149.1;Dubbo -32.2 148.6;Bathurst -33.4 149.6;Armidale -30.5 151.7;Shepparton -36.4 145.4;Mildura -34.2 142.1;Warrnambool -38.4 142.5;Traralgon=Latrobe Valley -38.2 146.5;Bunbury -33.3 115.6;Mandurah -32.5 115.7;Geraldton -28.8 114.6;Albany -35 117.9;Busselton=Margaret River -33.65 115.3;Broome -18 122.2;Karratha -20.7 116.8;Kalgoorlie -30.75 121.5;Esperance -33.9 121.9;Alice Springs -23.7 133.9;Mount Gambier -37.8 140.8;Whyalla -33 137.6;Port Lincoln -34.7 135.9;Mount Isa -20.7 139.5;Devonport -41.2 146.4;Burnie -41.1 145.9;Nowra -34.9 150.6;Broken Hill -31.95 141.5;Port Hedland -20.3 118.6",
  NZ: "Auckland -36.85 174.8;Wellington -41.3 174.8;Christchurch -43.5 172.6;Hamilton -37.8 175.3;Tauranga -37.7 176.2;Dunedin -45.9 170.5;Palmerston North -40.4 175.6;Napier=Hastings -39.5 176.9;Nelson -41.3 173.3;Rotorua -38.1 176.3;Queenstown -45 168.7;Invercargill -46.4 168.4;New Plymouth -39.1 174.1;Whangarei -35.7 174.3",
  US: "New York=New York City=NYC=Brooklyn=Queens=Manhattan=The Bronx 40.7 -74;Los Angeles=LA=Hollywood=Long Beach 34.05 -118.2;Chicago 41.9 -87.6;Houston 29.8 -95.4;Phoenix 33.4 -112.1;Philadelphia=Philly 39.95 -75.2;San Antonio 29.4 -98.5;San Diego 32.7 -117.2;Dallas=Fort Worth 32.8 -96.8;Austin 30.3 -97.7;San Francisco=Oakland 37.8 -122.4;San Jose 37.3 -121.9;Seattle 47.6 -122.3;Portland 45.5 -122.7;Denver 39.7 -105;Las Vegas=Vegas 36.2 -115.1;Salt Lake City 40.8 -111.9;Nashville 36.2 -86.8;Memphis 35.1 -90;Atlanta=ATL 33.7 -84.4;Miami 25.8 -80.2;Orlando 28.5 -81.4;Tampa 27.95 -82.5;Jacksonville 30.3 -81.7;Charlotte 35.2 -80.8;Raleigh=Durham 35.8 -78.6;Washington=Washington DC=DC 38.9 -77;Baltimore 39.3 -76.6;Boston 42.4 -71.1;Pittsburgh 40.4 -80;Cleveland 41.5 -81.7;Columbus 40 -83;Cincinnati 39.1 -84.5;Detroit 42.3 -83;Indianapolis 39.8 -86.2;Milwaukee 43 -87.9;Minneapolis=Saint Paul=St Paul 45 -93.3;St Louis=Saint Louis 38.6 -90.2;Kansas City 39.1 -94.6;Oklahoma City 35.5 -97.5;Tulsa 36.15 -96;New Orleans 29.95 -90.1;Albuquerque 35.1 -106.6;Tucson 32.2 -110.9;El Paso 31.8 -106.4;Sacramento 38.6 -121.5;Fresno 36.7 -119.8;Honolulu=Hawaii 21.3 -157.9;Anchorage 61.2 -149.9;Boise 43.6 -116.2;Omaha 41.3 -95.9;Louisville 38.3 -85.8;Richmond 37.5 -77.4;Buffalo 42.9 -78.9;Charleston 32.8 -79.9;Birmingham 33.5 -86.8;Spokane 47.7 -117.4;Billings 45.8 -108.5;Fargo 46.9 -96.8;Little Rock 34.7 -92.3",
  CA: "Toronto 43.7 -79.4;Montreal=Montréal 45.5 -73.6;Vancouver 49.3 -123.1;Calgary 51 -114.1;Edmonton 53.5 -113.5;Ottawa 45.4 -75.7;Winnipeg 49.9 -97.1;Quebec City=Quebec 46.8 -71.2;Hamilton 43.3 -79.9;Halifax 44.6 -63.6;Victoria 48.4 -123.4;Saskatoon 52.1 -106.7;Regina 50.4 -104.6;London 43 -81.2;St John's 47.6 -52.7",
  GB: "London 51.5 -0.1;Birmingham 52.5 -1.9;Manchester 53.5 -2.2;Liverpool 53.4 -3;Leeds 53.8 -1.5;Sheffield 53.4 -1.5;Bristol 51.5 -2.6;Newcastle=Newcastle upon Tyne 55 -1.6;Nottingham 52.95 -1.15;Brighton 50.8 -0.1;Southampton 50.9 -1.4;Plymouth 50.4 -4.1;Norwich 52.6 1.3;Oxford 51.75 -1.3;Cambridge 52.2 0.1;Cardiff 51.5 -3.2;Swansea 51.6 -3.9;Glasgow 55.9 -4.3;Edinburgh 55.95 -3.2;Aberdeen 57.15 -2.1;Dundee 56.5 -3;Inverness 57.5 -4.2;Belfast 54.6 -5.9",
  IE: "Dublin 53.3 -6.3;Cork 51.9 -8.5;Galway 53.3 -9;Limerick 52.7 -8.6",
  FR: "Paris 48.9 2.35;Marseille 43.3 5.4;Lyon 45.8 4.8;Toulouse 43.6 1.4;Nice 43.7 7.3;Nantes 47.2 -1.6;Bordeaux 44.8 -0.6;Lille 50.6 3.1;Strasbourg 48.6 7.75",
  DE: "Berlin 52.5 13.4;Hamburg 53.55 10;Munich=München 48.1 11.6;Cologne=Köln 50.9 7;Frankfurt 50.1 8.7;Stuttgart 48.8 9.2;Düsseldorf=Dusseldorf 51.2 6.8;Leipzig 51.3 12.4;Dresden 51.05 13.7;Hanover=Hannover 52.4 9.7",
  NL: "Amsterdam 52.4 4.9;Rotterdam 51.9 4.5;The Hague=Den Haag 52.1 4.3;Utrecht 52.1 5.1;Eindhoven 51.4 5.5",
  BE: "Brussels=Bruxelles 50.85 4.35;Antwerp=Antwerpen 51.2 4.4;Ghent=Gent 51.05 3.7",
  LU: "Luxembourg 49.6 6.1",
  CH: "Zurich=Zürich 47.4 8.5;Geneva=Genève 46.2 6.1;Basel 47.6 7.6;Bern 46.95 7.4",
  AT: "Vienna=Wien 48.2 16.4;Salzburg 47.8 13;Graz 47.1 15.4",
  ES: "Madrid 40.4 -3.7;Barcelona 41.4 2.2;Valencia 39.5 -0.4;Seville=Sevilla 37.4 -6;Malaga=Málaga 36.7 -4.4;Bilbao 43.3 -2.9;Palma=Mallorca=Ibiza 39.6 2.65;Las Palmas 28.1 -15.4",
  PT: "Lisbon=Lisboa 38.7 -9.1;Porto 41.15 -8.6;Faro 37 -7.9",
  IT: "Rome=Roma 41.9 12.5;Milan=Milano 45.5 9.2;Naples=Napoli 40.85 14.3;Turin=Torino 45.1 7.7;Florence=Firenze 43.8 11.3;Bologna 44.5 11.3;Venice=Venezia 45.4 12.3;Palermo 38.1 13.4",
  MT: "Valletta=Malta 35.9 14.5",
  GR: "Athens 38 23.7;Thessaloniki 40.6 22.9;Heraklion 35.3 25.1",
  CY: "Nicosia 35.2 33.4",
  DK: "Copenhagen=København 55.7 12.6;Aarhus 56.15 10.2",
  SE: "Stockholm 59.3 18.1;Gothenburg=Göteborg 57.7 12;Malmö=Malmo 55.6 13",
  NO: "Oslo 59.9 10.75;Bergen 60.4 5.3;Trondheim 63.4 10.4;Tromsø=Tromso 69.6 18.9",
  FI: "Helsinki 60.2 24.9;Tampere 61.5 23.8;Oulu 65 25.5",
  IS: "Reykjavik=Reykjavík 64.1 -21.9",
  PL: "Warsaw=Warszawa 52.2 21;Krakow=Kraków 50.1 19.9;Wroclaw=Wrocław 51.1 17;Gdansk=Gdańsk 54.35 18.6;Poznan=Poznań 52.4 16.9",
  CZ: "Prague=Praha 50.1 14.4;Brno 49.2 16.6",
  SK: "Bratislava 48.1 17.1",
  HU: "Budapest 47.5 19",
  RO: "Bucharest=București 44.4 26.1;Cluj-Napoca=Cluj 46.8 23.6",
  BG: "Sofia 42.7 23.3",
  RS: "Belgrade=Beograd 44.8 20.5",
  HR: "Zagreb 45.8 16;Split 43.5 16.4",
  SI: "Ljubljana 46.05 14.5",
  BA: "Sarajevo 43.9 18.4",
  MK: "Skopje 42 21.4",
  AL: "Tirana 41.3 19.8",
  EE: "Tallinn 59.4 24.75",
  LV: "Riga 56.95 24.1",
  LT: "Vilnius 54.7 25.3",
  UA: "Kyiv=Kiev 50.45 30.5;Lviv 49.8 24;Odesa=Odessa 46.5 30.7;Kharkiv 50 36.2",
  MD: "Chisinau 47 28.9",
  BY: "Minsk 53.9 27.6",
  RU: "Moscow 55.75 37.6;Saint Petersburg=St Petersburg 59.9 30.3;Novosibirsk 55 82.9;Yekaterinburg 56.8 60.6;Vladivostok 43.1 131.9",
  GE: "Tbilisi 41.7 44.8",
  AM: "Yerevan 40.2 44.5",
  AZ: "Baku 40.4 49.9",
  TR: "Istanbul 41 29;Ankara 39.9 32.9;Izmir 38.4 27.1;Antalya 36.9 30.7",
  IL: "Tel Aviv 32.1 34.8;Jerusalem 31.8 35.2",
  LB: "Beirut 33.9 35.5",
  JO: "Amman 31.95 35.9",
  IQ: "Baghdad 33.3 44.4",
  IR: "Tehran 35.7 51.4",
  SA: "Riyadh 24.7 46.7;Jeddah 21.5 39.2",
  AE: "Dubai 25.2 55.3;Abu Dhabi 24.5 54.4",
  QA: "Doha 25.3 51.5",
  KW: "Kuwait City=Kuwait 29.4 48",
  OM: "Muscat 23.6 58.4",
  EG: "Cairo 30 31.2;Alexandria 31.2 29.9",
  MA: "Casablanca 33.6 -7.6;Marrakesh=Marrakech 31.6 -8;Rabat 34 -6.8",
  DZ: "Algiers 36.75 3.1",
  TN: "Tunis 36.8 10.2",
  SN: "Dakar 14.7 -17.4",
  GH: "Accra 5.6 -0.2;Kumasi 6.7 -1.6",
  CI: "Abidjan 5.3 -4",
  NG: "Lagos 6.5 3.4;Abuja 9.1 7.5;Port Harcourt 4.8 7;Kano 12 8.5",
  CM: "Douala 4.05 9.7",
  CD: "Kinshasa -4.3 15.3",
  ET: "Addis Ababa 9 38.75",
  KE: "Nairobi -1.3 36.8;Mombasa -4 39.7",
  UG: "Kampala 0.3 32.6",
  RW: "Kigali -1.95 30.1",
  TZ: "Dar es Salaam -6.8 39.3",
  ZM: "Lusaka -15.4 28.3",
  ZW: "Harare -17.8 31",
  BW: "Gaborone -24.7 25.9",
  NA: "Windhoek -22.6 17.1",
  MZ: "Maputo -25.95 32.6",
  MG: "Antananarivo -18.9 47.5",
  MU: "Port Louis=Mauritius -20.2 57.5",
  ZA: "Johannesburg=Joburg -26.2 28;Cape Town -33.9 18.4;Durban -29.9 31;Pretoria -25.7 28.2;Gqeberha=Port Elizabeth -33.95 25.6;Bloemfontein -29.1 26.2",
  IN: "Mumbai=Bombay 19.1 72.9;Delhi=New Delhi 28.6 77.2;Bengaluru=Bangalore 13 77.6;Hyderabad 17.4 78.5;Chennai=Madras 13.1 80.3;Kolkata=Calcutta 22.6 88.4;Pune 18.5 73.9;Ahmedabad 23 72.6;Jaipur 26.9 75.8;Kochi=Cochin 10 76.3;Goa 15.4 73.9;Chandigarh 30.7 76.8",
  PK: "Karachi 24.9 67;Lahore 31.5 74.3;Islamabad=Rawalpindi 33.7 73",
  BD: "Dhaka 23.8 90.4",
  LK: "Colombo 6.9 79.9",
  NP: "Kathmandu 27.7 85.3",
  KZ: "Almaty 43.2 76.9;Astana 51.2 71.4",
  UZ: "Tashkent 41.3 69.2",
  MN: "Ulaanbaatar 47.9 106.9",
  CN: "Beijing 39.9 116.4;Shanghai 31.2 121.5;Guangzhou 23.1 113.3;Shenzhen 22.5 114.1;Chengdu 30.7 104.1;Wuhan 30.6 114.3;Xi'an 34.3 108.9;Chongqing 29.6 106.5;Hangzhou 30.3 120.2;Nanjing 32.1 118.8",
  HK: "Hong Kong 22.3 114.2",
  MO: "Macau 22.2 113.5",
  TW: "Taipei 25 121.5;Kaohsiung 22.6 120.3;Taichung 24.1 120.7",
  KR: "Seoul 37.6 127;Busan 35.2 129;Daegu 35.9 128.6",
  JP: "Tokyo 35.7 139.7;Osaka 34.7 135.5;Kyoto 35 135.8;Nagoya 35.2 136.9;Sapporo 43.1 141.4;Fukuoka 33.6 130.4;Hiroshima 34.4 132.5;Sendai 38.3 140.9;Okinawa=Naha 26.2 127.7",
  TH: "Bangkok 13.75 100.5;Chiang Mai 18.8 99;Phuket 7.9 98.4;Pattaya 12.9 100.9;Ko Samui=Koh Samui 9.5 100",
  VN: "Ho Chi Minh City=Saigon 10.8 106.7;Hanoi 21 105.85;Da Nang 16.05 108.2",
  KH: "Phnom Penh 11.6 104.9;Siem Reap 13.4 103.9",
  LA: "Vientiane 18 102.6",
  MM: "Yangon 16.8 96.2",
  MY: "Kuala Lumpur=KL 3.1 101.7;Penang=George Town 5.4 100.3;Johor Bahru 1.5 103.7;Kota Kinabalu 6 116.1;Kuching 1.55 110.3",
  SG: "Singapore 1.3 103.8",
  ID: "Jakarta -6.2 106.8;Bali=Denpasar=Ubud=Canggu -8.65 115.2;Surabaya -7.25 112.75;Bandung -6.9 107.6;Yogyakarta=Jogja -7.8 110.4;Medan 3.6 98.7;Makassar -5.1 119.4",
  PH: "Manila=Quezon City=Makati 14.6 121;Cebu=Cebu City 10.3 123.9;Davao 7.1 125.6",
  PG: "Port Moresby -9.4 147.2",
  FJ: "Suva -18.1 178.4;Nadi -17.8 177.4",
  NC: "Nouméa=Noumea -22.3 166.5",
  VU: "Port Vila -17.7 168.3",
  MX: "Mexico City=Ciudad de México=CDMX 19.4 -99.1;Guadalajara 20.7 -103.3;Monterrey 25.7 -100.3;Tijuana 32.5 -117;Puebla 19 -98.2;Cancún=Cancun 21.2 -86.85;Mérida 21 -89.6",
  GT: "Guatemala City 14.6 -90.5",
  SV: "San Salvador 13.7 -89.2",
  HN: "Tegucigalpa 14.1 -87.2",
  NI: "Managua 12.1 -86.3",
  CR: "San José 9.9 -84.1",
  PA: "Panama City 9 -79.5",
  CU: "Havana 23.1 -82.4",
  JM: "Kingston 18 -76.8;Montego Bay 18.5 -77.9",
  DO: "Santo Domingo 18.5 -69.9",
  PR: "San Juan 18.5 -66.1",
  TT: "Port of Spain 10.7 -61.5",
  CO: "Bogotá=Bogota 4.7 -74.1;Medellín=Medellin 6.2 -75.6;Cali 3.45 -76.5;Cartagena 10.4 -75.5;Barranquilla 11 -74.8",
  VE: "Caracas 10.5 -66.9",
  EC: "Quito -0.2 -78.5;Guayaquil -2.2 -79.9",
  PE: "Lima -12 -77;Cusco -13.5 -72;Arequipa -16.4 -71.5",
  BO: "La Paz -16.5 -68.15;Santa Cruz -17.8 -63.2",
  PY: "Asunción=Asuncion -25.3 -57.6",
  UY: "Montevideo -34.9 -56.2",
  CL: "Santiago -33.4 -70.7;Valparaíso=Valparaiso -33 -71.6;Concepción -36.8 -73",
  AR: "Buenos Aires -34.6 -58.4;Córdoba=Cordoba -31.4 -64.2;Rosario -32.9 -60.7;Mendoza -32.9 -68.8;Bariloche -41.1 -71.3",
  BR: "São Paulo=Sao Paulo -23.55 -46.6;Rio de Janeiro=Rio -22.9 -43.2;Brasília=Brasilia -15.8 -47.9;Salvador -13 -38.5;Fortaleza -3.7 -38.5;Belo Horizonte -19.9 -43.9;Recife -8.05 -34.9;Porto Alegre -30 -51.2;Curitiba -25.4 -49.3;Manaus -3.1 -60;Florianópolis=Florianopolis -27.6 -48.5",
};

export type Town = { id: string; name: string; country: string; lat: number; lon: number; also: string[] };

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").replace(/ø/gi, "o").replace(/ł/gi, "l").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export const CITIES: Town[] = Object.entries(TOWNS).flatMap(([country, list]) =>
  list.split(";").map((row) => {
    const m = /^(.+) (-?[\d.]+) (-?[\d.]+)$/.exec(row)!;
    const [name, ...also] = m[1].split("=");
    return { id: `${country.toLowerCase()}-${plain(name).replace(/ /g, "-")}`, name, country, lat: Number(m[2]), lon: Number(m[3]), also: also.map(plain) };
  }),
);

const byId = new Map(CITIES.map((c) => [c.id, c]));
export const cityById = (id: string | null | undefined): Town | null => byId.get(id ?? "") ?? null;

let names: Intl.DisplayNames | null = null;
export const countryName = (code: string) => {
  names ??= new Intl.DisplayNames(["en-AU"], { type: "region" });
  return names.of(code) ?? code;
};

const byName = new Map<string, Town[]>();
for (const c of CITIES) for (const n of new Set([plain(c.name), ...c.also])) byName.set(n, [...(byName.get(n) ?? []), c]);

// The town somebody typed on a form ("Sydney, NSW", "perth wa"), or null when it
// isn't on the list or could be two places. Never a guess: a fan put in the wrong
// country is worse than a fan left off.
export function cityFrom(typed: string | null | undefined, country?: string | null): Town | null {
  const whole = (typed ?? "").trim();
  if (!whole || whole.length > 80) return null;
  const [first, ...rest] = whole.split(",");
  const tail = plain(rest.join(" "));
  let name = plain(first);
  let hits = byName.get(name);
  let state = "";
  if (!hits) {
    const m = /^(.+?) (nsw|vic|victoria|qld|queensland|wa|sa|act|tas|tasmania|nt|australia|uk|england|scotland|nz|new zealand|usa|us|canada|ireland|city)$/.exec(name);
    if (!m) return null;
    [, name, state] = m;
    hits = byName.get(name);
    if (!hits) return null;
  }
  const said = /^[A-Z]{2}$/.test(country ?? "") ? country! : inCountry(`${state} ${tail}`.trim());
  if (said) return hits.find((c) => c.country === said) ?? null;
  const more = `${state} ${tail}`.trim();
  if (more && more !== "city") hits = hits.filter((c) => inState(more, c));
  return hits.length === 1 ? hits[0] : null;
}

function inCountry(words: string): string | null {
  if (!words) return null;
  if (/^(nsw|new south wales|vic|qld|queensland|act|tas|tasmania|nt|northern territory|western australia|south australia|australia|aus)( australia)?$/.test(words)) return "AU";
  if (/^(uk|england|scotland|wales|northern ireland|united kingdom|great britain)$/.test(words)) return "GB";
  if (/^(usa|us|united states|united states of america|america)$/.test(words)) return "US";
  if (words === "nz") return "NZ";
  return Object.keys(TOWNS).find((c) => plain(countryName(c)) === words) ?? null;
}
// American towns share names, so a state has to be the right one ("Austin, TX").
const STATES = "new-york ny;los-angeles ca;chicago il;houston tx;phoenix az;philadelphia pa;san-antonio tx;san-diego ca;dallas tx;austin tx;san-francisco ca;san-jose ca;seattle wa;portland or;denver co;las-vegas nv;salt-lake-city ut;nashville tn;memphis tn;atlanta ga;miami fl;orlando fl;tampa fl;jacksonville fl;charlotte nc;raleigh nc;washington dc;baltimore md;boston ma;pittsburgh pa;cleveland oh;columbus oh;cincinnati oh;detroit mi;indianapolis in;milwaukee wi;minneapolis mn;st-louis mo;kansas-city mo;oklahoma-city ok;tulsa ok;new-orleans la;albuquerque nm;tucson az;el-paso tx;sacramento ca;fresno ca;honolulu hi;anchorage ak;boise id;omaha ne;louisville ky;richmond va;buffalo ny;charleston sc;birmingham al;spokane wa;billings mt;fargo nd;little-rock ar";
const stateOf = new Map(STATES.split(";").map((r) => r.split(" ")).map(([id, st]) => [`us-${id}`, st]));
const inState = (words: string, c: Town) => stateOf.get(c.id) === words || (/^(wa|sa)$/.test(words) && c.country === "AU");

// What to offer as a fan types. Towns that start with it first, Australia's before the rest.
export function findCities(typed: string, limit = 6): Town[] {
  const q = plain(typed);
  if (q.length < 2) return [];
  const rank = (c: Town) => {
    const all = [plain(c.name), ...c.also];
    return all.includes(q) ? 0 : all.some((n) => n.startsWith(q)) ? 1 : all.some((n) => n.includes(` ${q}`)) ? 2 : plain(countryName(c.country)).startsWith(q) ? 3 : 9;
  };
  return CITIES.map((c) => ({ c, r: rank(c) }))
    .filter((x) => x.r < 9)
    .sort((a, b) => a.r - b.r || Number(b.c.country === "AU") - Number(a.c.country === "AU"))
    .slice(0, limit)
    .map((x) => x.c);
}
