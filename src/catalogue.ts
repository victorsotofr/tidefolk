import type { Spot } from './types.ts';
import { tourBreaks } from './championshipTour.ts';
import { windsurfSpots } from './windsurfSpots.ts';
import { pwaSpots } from './pwaTour.ts';
import mappedSpots from './data/osm-spots.json' with { type: 'json' };
import dataEsSpots from './data/data-es-spots.json' with { type: 'json' };

// Bearings and sea cells are broad model inputs. Notes describe recurring break
// characteristics from the linked guides, never an observation of today's surf.
const basque = {
  region: 'French Basque coast',
  country: 'France',
  timezone: 'Europe/Paris',
  palette: 'atlantic',
} as const;
const landes = {
  region: 'Hossegor & Seignosse', country: 'France', timezone: 'Europe/Paris',
  palette: 'atlantic', breakType: 'Beach break', facing: 280, marineLon: -1.52,
} as const;
const portugal = {
  region: 'Portugal',
  country: 'Portugal',
  timezone: 'Europe/Lisbon',
  palette: 'cliffs',
} as const;
const bali = {
  region: 'Bali',
  country: 'Indonesia',
  timezone: 'Asia/Makassar',
  palette: 'tropical',
} as const;
const california = {
  region: 'Southern California',
  country: 'United States',
  timezone: 'America/Los_Angeles',
  palette: 'cliffs',
  source:
    'https://www.visitcalifornia.com/experience/11-awesome-surfing-spots/',
} as const;
const queensland = {
  region: 'Southeast Queensland',
  country: 'Australia',
  timezone: 'Australia/Brisbane',
  palette: 'lagoon',
  source:
    'https://www.savethewaves.org/wp-content/uploads/2020/07/GoldCoastWSR_SurfManagementPlan.pdf',
} as const;
const cape = {
  region: 'Cape Peninsula',
  country: 'South Africa',
  timezone: 'Africa/Johannesburg',
  palette: 'atlantic',
  source: 'https://www.capetown.travel/top-surf-spots-in-cape-town/',
} as const;

type CatalogueEntry = Omit<Spot, 'validation' | 'activities'> &
  Pick<Partial<Spot>, 'activities'> & { place: string };
const taghazout = {
  country: 'Morocco', region: 'Taghazout & Imsouane', timezone: 'Africa/Casablanca',
  marineLat: 30.545, marineLon: -9.8, palette: 'atlantic',
  source: 'https://explore-agadirsoussmassa.com/en/circuit-surf-trip-in-the-souss-massa/',
} as const;
const moroccoSurfGuide = 'https://www.surfingtaghazout.com/guide.php';
const moroccoReference = (
  swell: [number, number], wind: [number, number], tide: string, source = moroccoSurfGuide,
): Spot['surfReference'] => ({ swell, wind, tide, source });
const moroccoDetails: Record<string, Partial<CatalogueEntry>> = {
  'osm-node-6447811159': { ...taghazout, place: 'Taghazout', breakType: 'Right point break',
    surfReference: moroccoReference([292.5, 337.5], [0, 67.5], 'Low to mid tide', 'https://imsouanesurfguide.com/en/spots/anchor-point/'),
    note: 'A fast right-hand point break. The regional guide describes a steep take-off and better shape before high tide on smaller swell.' },
  'osm-node-6447811169': { ...taghazout, place: 'Imsouane Bay', breakType: 'Point break', marineLat: 30.837, marineLon: -9.9,
    surfReference: moroccoReference([292.5, 315], [90, 135], 'Low to mid tide'),
    note: 'The sheltered bay has a long right and is popular with longboarders. Offshore model waves do not describe the size inside the bay.' },
  'osm-node-9723699628': { ...taghazout, place: 'Imsouane', breakType: 'Beach break', marineLat: 30.837, marineLon: -9.9,
    surfReference: moroccoReference([270, 315], [90, 135], 'Mid tide'),
    note: 'The Cathedral is more exposed than the bay and has several peaks.' },
};
const entries: CatalogueEntry[] = [
  {
    id: 'figari',
    name: 'Figari Bay',
    place: 'Figari',
    country: 'France',
    region: 'Corsica',
    timezone: 'Europe/Paris',
    lat: 41.464,
    lon: 9.058,
    marineLat: 41.44,
    marineLon: 9.025,
    activities: ['windsurf'],
    breakType: 'Sheltered bay',
    facing: 230,
    swellWindow: [190, 270],
    note: 'Summer thermal winds support windsurfing inside the bay. Model wave height describes the sea cell outside it.',
    source: 'https://eole-figari.com/',
    palette: 'lagoon',
  },
  {
    ...basque,
    id: 'biarritz',
    name: 'Grande Plage',
    place: 'Biarritz',
    lat: 43.485,
    lon: -1.558,
    marineLat: 43.5,
    marineLon: -1.6,
    breakType: 'Beach break',
    facing: 300,
    swellWindow: [260, 340],
    note: 'Atlantic swell reaches the city beach directly between the Atalaye and Cap Saint-Martin.',
    source:
      'https://www.biarritz.fr/culture-/-kultura/expo-georges-ancely/la-vie-en-grand',
  },
  {
    ...basque,
    id: 'anglet',
    name: 'Les Cavaliers',
    place: 'Anglet',
    lat: 43.527,
    lon: -1.525,
    marineLat: 43.55,
    marineLon: -1.58,
    breakType: 'Beach break',
    facing: 290,
    swellWindow: [250, 330],
    note: 'Waves at Les Cavaliers can break quickly and powerfully close to shore.',
    source:
      'https://www.anglet-tourisme.com/wp-content/uploads/2024/07/EMOTIONS-2022.pdf',
  },
  {
    ...landes, id: 'hossegor-graviere', name: 'La Gravière', place: 'Hossegor',
    lat: 43.671291, lon: -1.4427, marineLat: 43.67,
    surfReference: { swell: [292.5, 337.5], wind: [67.5, 112.5], source: 'https://www.hossegor.fr/activites/plage-de-la-graviere-ocean/' },
    note: 'A powerful shorebreak that breaks quickly over shallow sand.',
    source: 'https://carte-soorts.hossegor.fr/poi/19813/details',
  },
  {
    ...landes, id: 'hossegor-la-nord', name: 'La Nord', place: 'Hossegor',
    lat: 43.665171, lon: -1.445475, marineLat: 43.67,
    note: 'Hossegor’s exposed big-wave break off the central beach.',
    source: 'https://www.hossegor.fr/activites/hossegor-la-nord/',
  },
  {
    ...landes, id: 'hossegor-la-sud', name: 'La Sud', place: 'Hossegor',
    lat: 43.659702, lon: -1.4453, marineLat: 43.66,
    note: 'The southern Hossegor beach is more sheltered on larger swells.',
    source: 'https://carte-soorts.hossegor.fr/poi/183458/details',
  },
  {
    ...landes, id: 'hossegor-culs-nus', name: 'Les Culs Nus', place: 'Hossegor',
    lat: 43.679855, lon: -1.4415, marineLat: 43.68,
    note: 'An exposed sandy beach north of La Gravière with shifting peaks.',
    source: 'https://carte-soorts.hossegor.fr/poi/19814/details',
  },
  {
    ...landes, id: 'seignosse-estagnots', name: 'Les Estagnots', place: 'Seignosse',
    lat: 43.687190, lon: -1.4412, marineLat: 43.69,
    note: 'An exposed Seignosse beach break just north of Hossegor.',
    source: 'https://www.seignosse-tourisme.com/en/sport-leisure/seignosse-les-estagnots-seignosse-en-3738908/',
  },
  {
    ...portugal,
    id: 'guincho',
    name: 'Guincho',
    place: 'Cascais',
    lat: 38.732,
    lon: -9.473,
    marineLat: 38.74,
    marineLon: -9.52,
    activities: ['surf', 'windsurf'],
    breakType: 'Exposed beach',
    facing: 285,
    swellWindow: [240, 330],
    note: 'Northerly winds make this exposed Atlantic beach a windsurfing destination.',
    source: 'https://www.visitportugal.com/en/content/surfing-0',
  },
  {
    ...portugal,
    id: 'peniche',
    name: 'Baleal',
    place: 'Peniche',
    lat: 39.373,
    lon: -9.337,
    marineLat: 39.4,
    marineLon: -9.38,
    breakType: 'Beach break',
    facing: 315,
    swellWindow: [275, 355],
    note: 'North-northwest swell suits this sheltered stretch of beach, with southeast wind blowing offshore.',
    source: 'https://www.surf-forecast.com/breaks/Praiado-Baleal',
  },
  {
    ...bali,
    id: 'canggu',
    name: 'Batu Bolong',
    place: 'Canggu',
    lat: -8.658,
    lon: 115.13,
    marineLat: -8.7,
    marineLon: 115.1,
    breakType: 'Reef / mixed bottom',
    facing: 225,
    swellWindow: [180, 270],
    note: 'Sand covers parts of the reef, where gentler rolling waves suit longboards.',
    source: 'https://www.balisurf.co/spots/batu-bolong/',
  },
  {
    ...basque,
    id: 'cote-des-basques',
    name: 'Côte des Basques',
    place: 'Biarritz',
    swellGuide: {
      note: 'The local surf school points to moderate swell and low to mid tide when choosing a session.',
      source: 'https://www.jomoraiz.com/faq/',
      label: 'Jo Moraïz Surf School',
    },
    tideGuide: {
      note: 'Aim around low to mid tide. The beach disappears at high tide and getting out can be difficult.',
      source: 'https://www.tourisme64.com/sur-place/activites/biarritz/LOIAQU064FS000BR-spot-de-la-cote-des-basques/',
    },
    lat: 43.476,
    lon: -1.568,
    marineLat: 43.48,
    marineLon: -1.61,
    breakType: 'Beach break',
    facing: 295,
    swellWindow: [250, 335],
    note: 'At higher tides the beach can disappear against the rocks, cutting off the sandy exit.',
    source:
      'https://www.biarritz.fr/cadre-de-vie-bizi-ingurunea/plages/cote-des-basques',
  },
  {
    ...portugal,
    id: 'ribeira-dilhas',
    name: "Ribeira d'Ilhas",
    place: 'Ericeira',
    lat: 38.988,
    lon: -9.42,
    marineLat: 39.0,
    marineLon: -9.46,
    breakType: 'Reef break',
    facing: 295,
    swellWindow: [260, 330],
    note: 'West-northwest swell feeds a right-hand wave over the reef.',
    source: 'https://www.surf-forecast.com/breaks/Ribeira-Dilhas',
  },
  {
    ...bali,
    id: 'uluwatu',
    name: 'Uluwatu',
    place: 'Pecatu',
    lat: -8.815,
    lon: 115.086,
    marineLat: -8.84,
    marineLon: 115.04,
    breakType: 'Reef point',
    facing: 285,
    swellWindow: [190, 260],
    note: 'Southwest groundswell wraps into the exposed left-hand point, where southeast winds are favourable.',
    source: 'https://www.surf-forecast.com/breaks/Uluwatu',
  },
  {
    ...bali,
    id: 'padang-padang',
    name: 'Padang Padang',
    place: 'Pecatu',
    lat: -8.809,
    lon: 115.102,
    marineLat: -8.82,
    marineLon: 115.05,
    breakType: 'Reef break',
    facing: 290,
    swellWindow: [190, 260],
    note: 'Southwest swell and a mid tide favour this reef break.',
    source: 'https://www.surf-forecast.com/breaks/Padang-Padang',
  },
  {
    ...california,
    id: 'malibu',
    name: 'Surfrider Beach',
    place: 'Malibu',
    lat: 34.034,
    lon: -118.678,
    marineLat: 34.0,
    marineLon: -118.68,
    breakType: 'Cobblestone point',
    facing: 175,
    swellWindow: [150, 235],
    note: 'The cobblestone point shapes swell into a right-hand wave beside Malibu Lagoon.',
  },
  {
    ...california,
    id: 'trestles',
    name: 'Lower Trestles',
    place: 'San Clemente',
    lat: 33.383,
    lon: -117.588,
    marineLat: 33.35,
    marineLon: -117.62,
    breakType: 'Point break',
    facing: 225,
    swellWindow: [165, 255],
    note: 'Even moderate swell can form well-shaped waves along the points by San Mateo Creek.',
  },
  {
    ...california,
    id: 'the-wedge',
    name: 'The Wedge',
    place: 'Newport Beach',
    lat: 33.595,
    lon: -117.884,
    marineLat: 33.56,
    marineLon: -117.89,
    breakType: 'Jetty break',
    facing: 190,
    swellWindow: [155, 215],
    note: 'On south swells, the jetty redirects waves into incoming sets and can sharply increase breaking height.',
  },
  {
    ...queensland,
    id: 'snapper-rocks',
    name: 'Snapper Rocks',
    place: 'Coolangatta, Gold Coast',
    lat: -28.163,
    lon: 153.549,
    marineLat: -28.15,
    marineLon: 153.59,
    breakType: 'Sand point',
    facing: 65,
    swellWindow: [70, 150],
    note: 'Sand that collects behind the rocks shapes the first section of the right-hand point.',
  },
  {
    ...queensland,
    id: 'kirra',
    name: 'Kirra Point',
    place: 'Coolangatta, Gold Coast',
    lat: -28.166,
    lon: 153.533,
    marineLat: -28.13,
    marineLon: 153.56,
    breakType: 'Sand point',
    facing: 45,
    swellWindow: [60, 135],
    note: 'The shape of the sandbank alongside the groyne determines how the right-hand wave breaks.',
  },
  {
    ...queensland,
    id: 'burleigh',
    name: 'Burleigh Heads',
    place: 'Burleigh Heads, Gold Coast',
    lat: -28.089,
    lon: 153.459,
    marineLat: -28.08,
    marineLon: 153.5,
    breakType: 'Sand point',
    facing: 85,
    swellWindow: [80, 155],
    note: 'Southeast swell can link several sections along the point when the sandbanks line up.',
  },
  {
    ...cape,
    id: 'muizenberg',
    name: "Surfer's Corner",
    place: 'Muizenberg, Cape Town',
    lat: -34.109,
    lon: 18.471,
    marineLat: -34.14,
    marineLon: 18.5,
    breakType: 'Beach break',
    facing: 140,
    swellWindow: [125, 215],
    note: 'Northwest wind blows offshore over the rolling False Bay waves favoured by longboarders.',
  },
  {
    ...cape,
    id: 'long-beach',
    name: 'Long Beach',
    place: 'Kommetjie, Cape Town',
    lat: -34.137,
    lon: 18.327,
    marineLat: -34.13,
    marineLon: 18.29,
    breakType: 'Beach break',
    facing: 310,
    swellWindow: [220, 300],
    note: 'Solid swell and southwest wind can produce both lefts and rights at Long Beach.',
  },
  {
    ...cape,
    id: 'llandudno',
    name: 'Llandudno',
    place: 'Llandudno, Cape Town',
    lat: -34.008,
    lon: 18.341,
    marineLat: -34.0,
    marineLon: 18.3,
    breakType: 'Beach break',
    facing: 290,
    swellWindow: [220, 300],
    note: 'South to southeast winds suit this hollow Atlantic beach break.',
  },
  {
    ...cape,
    region: 'Garden Route',
    id: 'victoria-bay',
    name: 'Victoria Bay',
    place: 'George, Garden Route',
    lat: -34.009,
    lon: 22.549,
    marineLat: -34.04,
    marineLon: 22.56,
    facing: 150,
    swellWindow: [125, 240],
    breakType: 'Point break',
    note: 'The point at Vic Bay concentrates swell along the edge of a small cove.',
    source:
      'https://www.southafrica.net/uk/en/travel/article/surfing-two-oceans-in-the-western-cape',
  },
  {
    ...cape,
    region: 'Garden Route',
    id: 'mossel-point',
    name: 'The Point',
    place: 'Mossel Bay',
    lat: -34.182,
    lon: 22.157,
    marineLat: -34.19,
    marineLon: 22.19,
    facing: 100,
    swellWindow: [100, 230],
    breakType: 'Point break',
    note: 'This exposed point sits on the ocean side of Mossel Bay.',
    source:
      'https://www.southafrica.net/uk/en/travel/article/surfing-two-oceans-in-the-western-cape',
  },
  {
    ...cape,
    region: 'Eastern Cape',
    id: 'supertubes',
    name: 'Supertubes',
    place: 'Jeffreys Bay, J-Bay',
    lat: -34.032,
    lon: 24.931,
    marineLat: -34.05,
    marineLon: 24.96,
    facing: 120,
    swellWindow: [135, 240],
    breakType: 'Reef point',
    note: 'Swell wraps along the reef to form a long, fast right-hand wave for experienced surfers.',
    source:
      'https://www.southafrica.net/gl/en/travel/article/some-of-the-world-s-best-surfing-jeffreys-bay',
  },
  {
    ...cape,
    region: 'Eastern Cape',
    id: 'seal-point',
    name: 'Seal Point',
    place: 'Cape St Francis',
    lat: -34.211,
    lon: 24.838,
    marineLat: -34.23,
    marineLon: 24.86,
    facing: 130,
    swellWindow: [130, 230],
    breakType: 'Point break',
    note: 'Cape St Francis is known for right-hand point waves.',
    source:
      'https://saspecialist.southafrica.net/bw/en/topics/entry/en-surfing-in-j-bay',
  },
  {
    id: 'piantarella',
    name: 'Piantarella',
    place: 'Bonifacio',
    country: 'France',
    region: 'Corsica',
    timezone: 'Europe/Paris',
    lat: 41.371,
    lon: 9.223,
    marineLat: 41.36,
    marineLon: 9.25,
    activities: ['windsurf'],
    palette: 'lagoon',
    facing: 100,
    swellWindow: [45, 150],
    breakType: 'Sheltered bay',
    note: 'A shallow sandbank shelters the lagoon. Wind and current can strengthen in the channel to Piana.',
    source:
      'https://www.visit-corsica.com/en/Mon-sejour/Patrimoine-naturel/Tout-le-patrimoine-naturel/PLAGE-DE-PIANTARELLA',
  },
  {
    id: 'tonnara',
    name: 'La Tonnara',
    place: 'Bonifacio',
    country: 'France',
    region: 'Corsica',
    timezone: 'Europe/Paris',
    lat: 41.437,
    lon: 9.1,
    marineLat: 41.44,
    marineLon: 9.08,
    activities: ['windsurf'],
    palette: 'lagoon',
    facing: 295,
    swellWindow: [230, 330],
    breakType: 'Bay',
    note: 'This west-facing bay is one of southern Corsica’s established sailing spots.',
    source:
      'https://www.visit-corsica.com/en/Explore-Corsica/Our-inspirations/Inspirations-Sea-and-rivers/Water-Sports',
  },
  ...tourBreaks.map((spot) => ({ ...spot, palette: 'atlantic' as const })),
  ...windsurfSpots,
  ...pwaSpots,
  {
    ...taghazout, id: 'killer-point', name: 'Killer Point', place: 'Taghazout',
    lat: 30.550172, lon: -9.738047, breakType: 'Point break',
    surfReference: moroccoReference([292.5, 315], [45, 90], 'Low to mid tide'),
    note: 'An exposed point that picks up northwest swell, with a long paddle to the main peak.',
  },
  {
    ...taghazout, id: 'la-source-taghazout', name: 'La Source', place: 'Taghazout',
    lat: 30.549251, lon: -9.733203, breakType: 'Reef break',
    surfReference: moroccoReference([292.5, 315], [45, 90], 'Mid tide'),
    note: 'A reef break north of Anchor Point, by the La Source access.',
  },
  {
    ...taghazout, id: 'panoramas-taghazout', name: 'Panoramas', place: 'Taghazout, Panorama Beach',
    lat: 30.542208, lon: -9.707594, breakType: 'Right point break',
    surfReference: moroccoReference([292.5, 315], [45, 90], 'Mid tide'),
    note: "A quick right at the south end of Taghazout. The regional guide notes that the current can be strong.",
  },
  {
    ...taghazout, id: 'devils-rock', name: "Devil’s Rock", place: 'Tamraght, Taghazout',
    lat: 30.506100, lon: -9.688030, breakType: 'Sand-bottom break',
    surfReference: moroccoReference([270, 315], [90, 135], 'Mid tide'),
    note: 'A mainly sandy break near Tamraght.',
  },
  {
    ...taghazout, id: 'banana-point', name: 'Banana Point', place: 'Aourir, Banana Beach, Taghazout',
    lat: 30.501460, lon: -9.683057, breakType: 'Right point break',
    surfReference: moroccoReference([270, 315], [90, 135], 'Low to mid tide'),
    note: 'The point near the Aourir river mouth has a right and is sheltered from northerly wind by the headland.',
  },
  {
    ...taghazout, id: 'tamri', name: 'Tamri', place: 'Tamri Beach, Cap Ghir',
    lat: 30.709663, lon: -9.858859, marineLat: 30.71, marineLon: -9.94, breakType: 'Exposed beach break',
    surfReference: moroccoReference([270, 315], [90, 135], 'Low to mid tide'),
    note: 'An exposed beach with more direct swell than the bays around Taghazout.',
  },
];

export const curatedSpots: Spot[] = entries.map(({ place, ...entry }) => ({
  activities: ['surf'],
  validation: 'provisional',
  ...entry,
}));
const foldName = (name: string) => name.normalize('NFD').replace(/\p{Diacritic}/gu, '')
  .toLowerCase().replace(/\b(?:beach|praia|plage|de|do|da)\b/g, '').replace(/[^\p{L}\p{N}]/gu, '');
const imported: CatalogueEntry[] = mappedSpots.spots.flatMap((row) => {
  const [osmId, name, place, countryName, timezone, lat, lon, sport, breakType, aliases, inland] = row as
    [string, string, string, string, string, number, number, string, string, string[], boolean];
  const activities: Spot['activities'] = sport === 'sw' ? ['surf', 'windsurf']
    : sport === 's' ? ['surf'] : ['windsurf'];
  const names = [name, ...aliases].map(foldName);
  const country = countryName === 'United States of America' ? 'United States' : countryName;
  const distance = (spot: Pick<Spot, 'lat' | 'lon'>) => Math.hypot(spot.lat - lat, spot.lon - lon);
  const nearby = entries.filter((entry) => entry.country === country && distance(entry) < 0.65)
    .sort((a, b) => distance(a) - distance(b));
  if (nearby.some((entry) => Math.abs(entry.lat - lat) < 0.02 && Math.abs(entry.lon - lon) < 0.02 &&
    names.includes(foldName(entry.name)) && activities.every((activity) =>
      (entry.activities ?? ['surf']).includes(activity)))) return [];
  const region = nearby[0]?.region ?? country;
  const spotId = 'osm-' + osmId.replace('/', '-');
  const facility = /\bsurf\s*(?:camp|school|center|centre|shop|rental)\b|\bécole de surf\b/i.test(name) &&
    breakType === 'Mapped spot';
  return [{
    id: spotId,
    name, country, region, timezone, lat, lon, marineLat: lat, marineLon: lon,
    place: [place, ...aliases].filter(Boolean).join(', ') || region,
    activities, breakType: facility ? 'Surf accommodation or school' : breakType, inland, facility, origin: 'osm',
    note: 'Mapped in OpenStreetMap. Local swell exposure and access details are unverified.',
    source: 'https://www.openstreetmap.org/' + osmId,
    palette: 'atlantic',
    ...moroccoDetails[spotId],
  }];
});
const publishedSites = [...entries, ...imported];
const registered: CatalogueEntry[] = dataEsSpots.spots.flatMap((row) => {
  const [number, name, place, country, region, timezone, lat, lon, sport, inland] = row as
    [string, string, string, string, string, string, number, number, string, boolean];
  const activities: Spot['activities'] = sport === 'sw' ? ['surf', 'windsurf']
    : sport === 's' ? ['surf'] : ['windsurf'];
  const key = foldName(name);
  if (publishedSites.some((spot) => Math.hypot(spot.lat - lat, spot.lon - lon) < 0.008 &&
    foldName(spot.name) === key && activities.every((a) => (spot.activities ?? ['surf']).includes(a)))) return [];
  const entry: CatalogueEntry = {
    id: 'data-es-' + number, name, place, country, region, timezone, lat, lon,
    marineLat: lat, marineLon: lon, activities, inland, origin: 'data-es',
    breakType: inland ? 'Inland practice area' : 'Registered practice area',
    note: 'Registered in Data ES by the French Ministry of Sports. Local break details are unverified.',
    source: dataEsSpots.source + 'explore/dataset/data-es/table/?q=' + encodeURIComponent(number),
    palette: inland ? 'lagoon' : 'atlantic',
  };
  publishedSites.push(entry);
  return [entry];
});
export const spots: Spot[] = [
  ...curatedSpots,
  ...[...imported, ...registered].map(({ place, ...entry }): Spot => ({
    ...entry, activities: entry.activities!, validation: 'provisional',
  })),
];
export const spotPlaces: Record<string, string> = Object.fromEntries(
  publishedSites.map((entry) => [entry.id, entry.place]),
);
