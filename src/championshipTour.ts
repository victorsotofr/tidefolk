import type { Spot } from './types.ts';

export const championshipSeason = 2026;
export const championshipSource = 'https://shop-eat-surf-outdoor.com/press-releases/world-surf-league-announces-cloud-9-philippines-as-new-stop-on-2026-championship-tour/620885/';
export const championshipStops = [
  'bells-beach', 'margaret-river', 'snapper-rocks', 'manu-bay', 'punta-roca',
  'itauna', 'teahupoo', 'cloudbreak', 'trestles', 'supertubos', 'cloud-9', 'pipeline',
] as const;

type TourBreak = Omit<Spot, 'activities' | 'palette' | 'validation'> & { place: string };
export const tourBreaks: TourBreak[] = [
  {
    id: 'bells-beach', name: 'Bells Beach', place: 'Torquay', region: 'Surf Coast', country: 'Australia',
    timezone: 'Australia/Melbourne', lat: -38.371, lon: 144.283, marineLat: -38.415, marineLon: 144.30,
    facing: 165, swellWindow: [145, 250], breakType: 'Reef break',
    note: 'The Bowl at Bells breaks over a rock shelf. Lower tide can suit that section.',
    source: 'https://www.griffith.edu.au/__data/assets/pdf_file/0017/2215070/Surfrider-Report-Final-Climate-Change-Impacts-on-Aust.-Beaches-and-Surf.pdf',
  },
  {
    id: 'margaret-river', name: 'Margaret River Main Break', place: 'Prevelly', region: 'Margaret River', country: 'Australia',
    timezone: 'Australia/Perth', lat: -33.977, lon: 114.978, marineLat: -33.979, marineLon: 114.93,
    facing: 265, swellWindow: [210, 295], breakType: 'Reef break',
    note: 'The exposed reef at Main Break receives Southern Ocean swell from the southwest and west.',
    source: 'https://www.surfline.com/surf-news/mechanics-margaret-river-main-break-western-australia/22525',
  },
  {
    id: 'manu-bay', name: 'Manu Bay', place: 'Raglan', region: 'Raglan', country: 'New Zealand',
    timezone: 'Pacific/Auckland', lat: -37.824, lon: 174.796, marineLat: -37.821, marineLon: 174.745,
    facing: 275, swellWindow: [215, 320], breakType: 'Left point break',
    note: 'The long left at Manu Bay wraps around Raglan’s rocky point.',
    source: 'https://www.youtube.com/watch?v=EFpWgVfbnHo',
  },
  {
    id: 'punta-roca', name: 'Punta Roca', place: 'La Libertad', region: 'La Libertad', country: 'El Salvador',
    timezone: 'America/El_Salvador', lat: 13.482, lon: -89.332, marineLat: 13.44, marineLon: -89.347,
    facing: 200, swellWindow: [155, 235], breakType: 'Right point break',
    note: 'South Pacific swell reaches the exposed point at La Libertad.',
    source: championshipSource,
  },
  {
    id: 'itauna', name: 'Praia de Itaúna', place: 'Saquarema', region: 'Saquarema', country: 'Brazil',
    timezone: 'America/Sao_Paulo', lat: -22.935, lon: -42.477, marineLat: -22.984, marineLon: -42.468,
    facing: 175, swellWindow: [115, 230], breakType: 'Beach break',
    note: 'Itaúna is an exposed beach break with several peaks along the shore.',
    source: 'https://wsllatinamerica.com/yago-dora-e-sawyer-lindblad-vencem-o-vivo-rio-pro-apresentado-por-corona-cero/',
  },
  {
    id: 'teahupoo', name: 'Teahupoʻo', place: 'Teahupoo, Tahiti', region: 'Tahiti', country: 'French Polynesia',
    timezone: 'Pacific/Tahiti', lat: -17.8656, lon: -149.2533, marineLat: -17.913, marineLon: -149.280,
    facing: 215, swellWindow: [165, 255], breakType: 'Left reef break',
    note: 'Teahupoʻo breaks over a shallow outer reef on Tahiti’s southwest coast.',
    source: 'https://manoa.hawaii.edu/exploringourfluidearth/sites/default/files/M1U5-Table5.1-GPS%20coordinates%20of%20popular%20surf%20spots%20in%20the%20Pacific%20ocean%20basin.pdf',
  },
  {
    id: 'cloudbreak', name: 'Cloudbreak', place: 'Tavarua', region: 'Mamanuca Islands', country: 'Fiji',
    timezone: 'Pacific/Fiji', lat: -17.8537, lon: 177.2009, marineLat: -17.899, marineLon: 177.17,
    facing: 225, swellWindow: [175, 275], breakType: 'Left reef break',
    note: 'Cloudbreak is an offshore reef break southwest of Tavarua.',
    source: 'https://manoa.hawaii.edu/exploringourfluidearth/sites/default/files/M1U5-Table5.1-GPS%20coordinates%20of%20popular%20surf%20spots%20in%20the%20Pacific%20ocean%20basin.pdf',
  },
  {
    id: 'supertubos', name: 'Supertubos', place: 'Peniche', region: 'Portugal', country: 'Portugal',
    timezone: 'Europe/Lisbon', lat: 39.338, lon: -9.356, marineLat: 39.303, marineLon: -9.392,
    facing: 245, swellWindow: [200, 305], breakType: 'Beach break',
    note: 'The sandy banks at Praia do Medão can produce fast barrels. The harbour wall gives some shelter from northerly wind.',
    source: 'https://apambiente.pt/sites/default/files/_SNIAMB_A_APA/Comunicacao/Epoca_balnear/PerfisAB/ARH_TejoOeste/PerfisAguasBalneares/PENICHE/MedaoSupertubos_PTCF2K.pdf',
  },
  {
    id: 'cloud-9', name: 'Cloud 9', place: 'General Luna, Siargao', region: 'Siargao', country: 'Philippines',
    timezone: 'Asia/Manila', lat: 9.813, lon: 126.169, marineLat: 9.817, marineLon: 126.218,
    facing: 75, swellWindow: [25, 130], breakType: 'Right reef break',
    note: 'Cloud 9 pitches and barrels over a shallow reef shelf off General Luna.',
    source: 'https://www.surfline.com/surf-report/cloud-9/5842041f4e65fad6a7708d7a',
  },
  {
    id: 'pipeline', name: 'Banzai Pipeline', place: 'Pūpūkea, Oʻahu', region: 'Oʻahu North Shore', country: 'United States',
    timezone: 'Pacific/Honolulu', lat: 21.6653, lon: -158.0519, marineLat: 21.707, marineLon: -158.083,
    facing: 315, swellWindow: [275, 360], breakType: 'Reef break',
    note: 'Pipeline is the reef break off ʻEhukai Beach on Oʻahu’s north-facing coast.',
    source: 'https://manoa.hawaii.edu/exploringourfluidearth/sites/default/files/M1U5-Table5.1-GPS%20coordinates%20of%20popular%20surf%20spots%20in%20the%20Pacific%20ocean%20basin.pdf',
  },
];
