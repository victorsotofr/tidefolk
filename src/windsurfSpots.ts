import type { Spot } from './types.ts';

// Established windsurf spots. Coordinates are broad launch references and `facing` is the
// direction from the launch to open water; both are provisional model inputs, not surveys.
// The marine cell sits a few kilometres out along `facing` unless set explicitly (lagoons).
type WindsurfEntry = Omit<Spot, 'validation' | 'activities' | 'palette' | 'marineLat' | 'marineLon'> &
  Partial<Pick<Spot, 'marineLat' | 'marineLon' | 'palette' | 'activities'>> & { place: string; facing: number };

const occitanie = { region: 'Occitanie coast', country: 'France', timezone: 'Europe/Paris' } as const;
const provence = { region: 'Provence coast', country: 'France', timezone: 'Europe/Paris' } as const;
const brittany = { region: 'Brittany', country: 'France', timezone: 'Europe/Paris' } as const;
const canaries = { region: 'Canary Islands', country: 'Spain', timezone: 'Atlantic/Canary' } as const;
const crete = { region: 'Crete', country: 'Greece', timezone: 'Europe/Athens' } as const;
const wiki = (page: string) => 'https://en.wikipedia.org/wiki/' + page;

const entries: WindsurfEntry[] = [
  {
    ...crete, id: 'elafonisi', name: 'Elafonisi', place: 'Elafonissi, Elafonissos, Kissamos, Chania',
    lat: 35.273, lon: 23.539, facing: 180, breakType: 'Lagoon',
    note: 'A lagoon and a separate beach on the southwest coast of Crete. The local windsurf club describes northwesterly wind here.',
    source: 'https://www.surfisland.gr/windsurfen-kreta/',
  },
  {
    ...crete, id: 'falasarna', name: 'Falasarna', place: 'Falassarna, Phalasarna, Kissamos, Chania',
    lat: 35.493, lon: 23.58, facing: 270, breakType: 'Exposed beach', activities: ['surf', 'windsurf'],
    note: 'The exposed main beach and the sheltered launch by Limeniskos harbour are distinct.',
    source: 'https://www.iwind.at/en/spotguide/falasarna',
  },
  {
    ...crete, id: 'kouremenos', name: 'Kouremenos Beach', place: 'Palekastro, Palaikastro, Sitia',
    lat: 35.212, lon: 26.268, facing: 90, breakType: 'Bay',
    note: 'Windsurf launch at Kouremenos Beach on the east coast of Crete.',
    source: 'https://gonesurfing.gr/en/contact',
  },
  {
    ...occitanie, id: 'gruissan-chalets', name: 'Gruissan Les Chalets', place: 'Gruissan',
    lat: 43.093, lon: 3.115, facing: 125, swellWindow: [70, 180], breakType: 'Beach',
    note: 'Open beach exposed to the marin (SE) and side-off in the Tramontane, which needs care offshore.',
    source: wiki('Gruissan'),
  },
  {
    ...occitanie, id: 'gruissan-etang', name: 'Étang de Gruissan', place: 'Gruissan',
    lat: 43.106, lon: 3.096, marineLat: 43.07, marineLon: 3.16, facing: 140, swellWindow: [0, 0],
    breakType: 'Lagoon',
    note: 'Shallow flat-water lagoon used in the Tramontane (NW). Sea-state readings describe the open sea, not the lagoon.',
    source: wiki('Gruissan'),
  },
  {
    ...occitanie, id: 'la-franqui', name: 'La Franqui', place: 'Leucate',
    lat: 42.943, lon: 3.033, facing: 100, swellWindow: [45, 170], breakType: 'Beach',
    note: 'Home of the Mondial du Vent. The Tramontane blows cross-offshore here: stay close to shore.',
    source: wiki('Leucate'),
  },
  {
    ...occitanie, id: 'etang-leucate', name: 'Étang de Leucate', place: 'Leucate',
    lat: 42.86, lon: 3.015, marineLat: 42.86, marineLon: 3.1, facing: 120, swellWindow: [0, 0],
    breakType: 'Lagoon',
    note: 'Large, shallow lagoon with flat water in the Tramontane. Sea-state readings describe the open sea.',
    source: wiki('Étang_de_Salses-Leucate'),
  },
  {
    ...occitanie, id: 'sete-lido', name: 'Sète Lido', place: 'Sète, Marseillan',
    lat: 43.37, lon: 3.61, facing: 145, swellWindow: [90, 200], breakType: 'Beach',
    note: 'Long open beach on the lido between Sète and Marseillan, best in onshore marin or side-shore winds.',
    source: wiki('Sète'),
  },
  {
    ...occitanie, id: 'carnon', name: 'Carnon', place: 'Carnon-Plage, Mauguio, Montpellier, Palavas-les-Flots',
    lat: 43.546, lon: 3.98, facing: 165, swellWindow: [100, 220], breakType: 'Beach',
    note: 'Beach east of Palavas. Northerly winds are offshore; easterly and southerly winds are on or side-shore.',
    source: wiki('Carnon-Plage'),
  },
  {
    ...provence, id: 'beauduc', name: 'Beauduc', place: 'Saintes-Maries-de-la-Mer, Camargue, Arles',
    lat: 43.37, lon: 4.58, facing: 200, swellWindow: [140, 250], breakType: 'Bay',
    note: 'Remote Camargue sandspit reached by track; works in the Mistral and in easterly winds.',
    source: wiki('Beauduc'),
  },
  {
    ...provence, id: 'carro', name: 'Carro', place: 'Martigues, Marseille',
    lat: 43.331, lon: 5.04, facing: 215, swellWindow: [160, 270], breakType: 'Rocky point',
    note: 'Wave-sailing spot on the Côte Bleue, sailed in the Mistral and in westerlies. Rocks at the launch.',
    source: wiki('Martigues'),
  },
  {
    ...provence, id: 'pointe-rouge', name: 'Pointe Rouge', place: 'Marseille',
    lat: 43.243, lon: 5.37, facing: 255, swellWindow: [200, 290], breakType: 'Bay',
    note: 'Marseille’s windsurf beach inside the bay. Busy summer bathing zones restrict launches.',
    source: wiki('Marseille'),
  },
  {
    ...provence, id: 'almanarre', name: 'L’Almanarre', place: 'Hyères, Giens, Toulon',
    lat: 43.065, lon: 6.128, facing: 250, swellWindow: [190, 290], breakType: 'Beach',
    note: 'One of France’s best-known windsurf beaches, on the west side of the Giens tombolo; the Mistral blows side-shore.',
    source: wiki('Almanarre'),
  },
  {
    ...brittany, id: 'la-torche', name: 'La Torche', place: 'Plomeur, Quimper',
    lat: 47.838, lon: -4.349, facing: 260, swellWindow: [200, 320], breakType: 'Exposed beach',
    note: 'Exposed Atlantic beach used for wave sailing; currents and shorebreak need assessment.',
    source: wiki('Pointe_de_la_Torche'), palette: 'atlantic',
  },
  {
    ...brittany, id: 'penthievre', name: 'Penthièvre', place: 'Quiberon, Saint-Pierre-Quiberon',
    lat: 47.545, lon: -3.135, facing: 250, swellWindow: [200, 300], breakType: 'Exposed beach',
    note: 'West-facing beach at the neck of the Quiberon peninsula, sailed in westerly winds.',
    source: wiki('Quiberon_Peninsula'), palette: 'atlantic',
  },
  {
    id: 'wissant', name: 'Wissant', place: 'Wissant, Calais, Boulogne-sur-Mer',
    region: 'Opal Coast', country: 'France', timezone: 'Europe/Paris',
    lat: 50.887, lon: 1.66, facing: 315, swellWindow: [250, 30], breakType: 'Beach',
    note: 'Channel beach between the two capes, sailed in southwesterly to northerly winds. Strong tidal currents.',
    source: wiki('Wissant'), palette: 'atlantic',
  },
  {
    id: 'valdevaqueros', name: 'Valdevaqueros', place: 'Tarifa',
    region: 'Strait of Gibraltar', country: 'Spain', timezone: 'Europe/Madrid',
    lat: 36.07, lon: -5.69, facing: 215, swellWindow: [180, 270], breakType: 'Bay',
    note: 'Tarifa’s main windsurf bay, sailed in the Levante (E) and Poniente (W). Levante can be gusty.',
    source: wiki('Tarifa'),
  },
  {
    ...canaries, id: 'sotavento', name: 'Sotavento', place: 'Costa Calma, Fuerteventura',
    lat: 28.118, lon: -14.235, facing: 130, swellWindow: [90, 200], breakType: 'Lagoon',
    marineLat: 28.09, marineLon: -14.2,
    note: 'Tidal lagoon and beach on the south coast; the northeast trades blow side-shore from left.',
    source: wiki('Playa_de_Sotavento_de_Jandía'),
  },
  {
    ...canaries, id: 'pozo-izquierdo', name: 'Pozo Izquierdo', place: 'Gran Canaria',
    lat: 27.822, lon: -15.422, facing: 100, swellWindow: [40, 170], breakType: 'Rocky beach',
    note: 'World Cup wave-sailing spot with very strong summer trades; experts only.',
    source: wiki('Pozo_Izquierdo'),
  },
  {
    id: 'porto-pollo', name: 'Porto Pollo', place: 'Palau, Santa Teresa Gallura',
    region: 'Sardinia', country: 'Italy', timezone: 'Europe/Rome',
    lat: 41.19, lon: 9.325, facing: 300, swellWindow: [250, 340], breakType: 'Bay',
    note: 'Bay facing the Strait of Bonifacio, sailed in the westerly Maestrale funnelled through the strait.',
    source: wiki('Porto_Pollo'),
  },
  {
    id: 'klitmoller', name: 'Klitmøller', place: 'Thisted',
    region: 'North Jutland', country: 'Denmark', timezone: 'Europe/Copenhagen',
    lat: 57.04, lon: 8.48, facing: 300, swellWindow: [240, 20], breakType: 'Reef break',
    note: '“Cold Hawaii”: North Sea wave sailing over reef and stone, sailed in westerly winds.',
    source: wiki('Klitmøller'), palette: 'atlantic',
  },
  {
    id: 'westerland', name: 'Westerland', place: 'Sylt',
    region: 'North Frisian Islands', country: 'Germany', timezone: 'Europe/Berlin',
    lat: 54.91, lon: 8.295, facing: 275, swellWindow: [220, 340], breakType: 'Exposed beach',
    note: 'Exposed North Sea beach that hosts the Sylt windsurf World Cup.',
    source: wiki('Westerland'), palette: 'atlantic',
  },
  {
    id: 'essaouira', name: 'Essaouira Bay', place: 'Essaouira',
    region: 'Atlantic Morocco', country: 'Morocco', timezone: 'Africa/Casablanca',
    lat: 31.5, lon: -9.765, facing: 260, swellWindow: [200, 320], breakType: 'Bay',
    note: 'Town bay with reliable northerly trade winds blowing side-shore.',
    source: wiki('Essaouira'), palette: 'atlantic',
  },
  {
    id: 'dakhla', name: 'Dakhla Lagoon', place: 'Dakhla',
    region: 'Dakhla', country: 'Morocco', timezone: 'Africa/El_Aaiun',
    lat: 23.78, lon: -15.93, marineLat: 23.7, marineLon: -16.05, facing: 90, swellWindow: [0, 0],
    breakType: 'Lagoon',
    note: 'Large flat-water lagoon with steady northerly trades. Sea-state readings describe the open Atlantic.',
    source: wiki('Dakhla,_Western_Sahara'),
  },
  {
    id: 'el-gouna', name: 'El Gouna', place: 'Hurghada',
    region: 'Red Sea', country: 'Egypt', timezone: 'Africa/Cairo',
    lat: 27.4, lon: 33.69, facing: 85, swellWindow: [30, 150], breakType: 'Shallow beach',
    note: 'Shallow, flat-water Red Sea spot with steady northerly winds.',
    source: wiki('El_Gouna'), palette: 'tropical',
  },
  {
    id: 'hookipa', name: 'Ho’okipa', place: 'Paia, Maui',
    region: 'Maui', country: 'United States', timezone: 'Pacific/Honolulu',
    lat: 20.936, lon: -156.356, facing: 5, swellWindow: [300, 70], breakType: 'Reef break',
    note: 'Iconic reef wave-sailing spot in the northeast trades; local rules give surfers priority in the morning.',
    source: wiki('Hoʻokipa_Beach_Park'), palette: 'tropical',
  },
  {
    id: 'cabarete', name: 'Cabarete', place: 'Cabarete, Sosúa, Puerto Plata',
    region: 'Dominican north coast', country: 'Dominican Republic', timezone: 'America/Santo_Domingo',
    lat: 19.76, lon: -70.415, facing: 10, swellWindow: [300, 80], breakType: 'Bay with reef',
    note: 'Bay protected by an outer reef, with afternoon thermal-boosted easterly trades.',
    source: wiki('Cabarete'), palette: 'tropical',
  },
  {
    id: 'jericoacoara', name: 'Jericoacoara', place: 'Jijoca de Jericoacoara',
    region: 'Ceará', country: 'Brazil', timezone: 'America/Fortaleza',
    lat: -2.795, lon: -40.513, facing: 0, swellWindow: [300, 60], breakType: 'Beach',
    note: 'Steady side-shore easterly trades in the second half of the year.',
    source: wiki('Jericoacoara'), palette: 'tropical',
  },
  {
    id: 'big-bay', name: 'Big Bay', place: 'Bloubergstrand, Cape Town',
    region: 'Cape Peninsula', country: 'South Africa', timezone: 'Africa/Johannesburg',
    lat: -33.795, lon: 18.457, facing: 245, swellWindow: [200, 300], breakType: 'Exposed beach',
    note: 'Wave-sailing beach in the summer southeaster (the “Cape Doctor”), with cold water and waves.',
    source: wiki('Bloubergstrand'), palette: 'atlantic',
  },
];

/** Marine cell ~5 km seaward along `facing`. */
function seaward(lat: number, lon: number, facing: number) {
  const rad = (facing * Math.PI) / 180, km = 5 / 111;
  return {
    marineLat: Number((lat + km * Math.cos(rad)).toFixed(3)),
    marineLon: Number((lon + (km * Math.sin(rad)) / Math.cos((lat * Math.PI) / 180)).toFixed(3)),
  };
}

export const windsurfSpots = entries.map((e) => ({
  palette: 'lagoon' as const,
  activities: ['windsurf' as const],
  ...seaward(e.lat, e.lon, e.facing),
  ...e,
}));
