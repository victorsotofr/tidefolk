export type Activity = 'surf' | 'windsurf';
export type Style = 'surf' | 'mellow' | 'powerful' | 'freeride' | 'wave';
export interface Spot {
  id: string; name: string; country: string; region: string; timezone: string;
  lat: number; lon: number; marineLat: number; marineLon: number;
  activities: Activity[]; breakType: string; facing?: number; swellWindow?: [number, number];
  origin?: 'osm' | 'data-es' | 'personal';
  inland?: boolean;
  facility?: boolean;
  validation: 'provisional' | 'validated'; note: string; source: string;
  swellGuide?: { note: string; source: string; label: string };
  tideGuide?: { note: string; source: string };
  surfReference?: { swell: [number, number]; wind: [number, number]; tide?: string; source: string };
  palette: 'atlantic' | 'lagoon' | 'tropical' | 'cliffs';
}
export interface RidingPreferences {
  activity: Activity; style: Style; waveMin: number; waveMax: number;
  windMin: number; windMax: number; minPeriod: number;
}
export interface ForecastHour {
  time: string; daylight: boolean | null;
  wind: number | null; gust: number | null; windDirection: number | null;
  waveHeight: number | null; swellHeight: number | null; swellPeriod: number | null;
  swellDirection: number | null; secondaryHeight: number | null;
  seaLevel?: number | null;
  airTemperature?: number | null;
  waterTemperature?: number | null;
  secondaryPeriod: number | null; secondaryDirection: number | null;
}
export interface ForecastSnapshot {
  schemaVersion: 1; spotId: string; fetchedAt: string; kind: 'live' | 'demo'; timezone?: string;
  source: { weather: string; marine: string; attribution: string };
  coverage: Record<string, { start: string; end: string } | null>;
  hours: ForecastHour[];
}
export interface ForecastBundle {
  schemaVersion: 1; generatedAt: string; snapshots: ForecastSnapshot[];
  failures: { spotId: string; message: string }[];
}
export interface SessionWindow {
  start: string; end: string; hours: ForecastHour[]; score: number;
  reasons: string[]; warnings: string[];
}
export interface DateRange { start: string; end: string }
export type ActiveStyle = 'surf' | 'freeride' | 'wave';
