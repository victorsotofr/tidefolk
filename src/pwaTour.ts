import type { Spot } from './types.ts';

export const pwaVenues: Record<string, string> = {
  'margaret-river': 'margaret-river',
  'maui-pro': 'hookipa',
  'fiji-pro': 'cloudbreak',
  'gran-canaria': 'pozo-izquierdo',
  'fuerteventura': 'sotavento',
  'tenerife': 'el-cabezo',
  'wissant': 'wissant',
  'cold-hawaii': 'klitmoller',
  'sylt': 'westerland',
  'aloha-classic': 'hookipa',
  'yokosuka': 'tsukuihama',
  'chile-world-cup': 'matanzas',
};
export const pwaCalendar = 'https://www.pwaworldtour.com/events/';

type Entry = Omit<Spot, 'validation'> & { place: string };
export const pwaSpots: Entry[] = [
  {
    id: 'matanzas', name: 'Matanzas', place: 'Matanzas, Navidad', region: 'O’Higgins coast', country: 'Chile',
    timezone: 'America/Santiago', lat: -33.9607453, lon: -71.8733159, marineLat: -33.96, marineLon: -71.94,
    activities: ['surf', 'windsurf'], breakType: 'Exposed beach', palette: 'atlantic',
    note: 'Matanzas hosts wave windsurfing competition on an exposed Pacific coast.',
    source: 'https://www.worldwindsurftour.com/events/chile-world-cup-grand-final-wave-final-chile?tab=live',
  },
  {
    id: 'el-cabezo', name: 'El Cabezo', place: 'El Médano, Tenerife', region: 'Canary Islands', country: 'Spain',
    timezone: 'Atlantic/Canary', lat: 28.045708, lon: -16.533286, marineLat: 28.047, marineLon: -16.49,
    activities: ['windsurf'], breakType: 'Beach launch', palette: 'atlantic',
    note: 'A windsurfing beach in El Médano used for international competition.',
    source: 'https://www.webtenerife.com/que-visitar/playas/playa-de-el-cabezo/',
  },
  {
    id: 'tsukuihama', name: 'Tsukuihama Beach', place: 'Yokosuka, Miura Peninsula', region: 'Miura Peninsula', country: 'Japan',
    timezone: 'Asia/Tokyo', lat: 35.197, lon: 139.663, marineLat: 35.2, marineLon: 139.71,
    activities: ['windsurf'], breakType: 'Beach launch', palette: 'atlantic',
    note: 'Tsukuihama is the venue for the PWA foil slalom event in Yokosuka.',
    source: 'https://www.pwaworldtour.com/events/detail/2026-yokosuka-japan-world-cup-1/',
  },
];
