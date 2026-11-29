export const forecastMetrics = ['Waves', 'Swell', 'Wind', 'Tide'] as const;
export type Metric = (typeof forecastMetrics)[number];

export interface ChatView {
  metric?: Metric;
  followedListId?: string;
}

export interface ForecastAnswer {
  kind: 'forecast';
  metric: Metric;
  spotId: string;
  spotName: string;
  value?: string;
  detail?: string;
  time?: string;
  localTime?: string;
  stale: boolean;
  source?: { url: string; label: string };
}

export interface SessionRecommendation {
  spotId: string;
  spotName: string;
  date: string;
  localHours: string;
  startTime: string;
  sample: {
    waveM: number | null;
    swellSeconds: number | null;
    swellFrom?: string;
    windKn: number | null;
    gustKn: number | null;
    windFrom?: string;
  };
}

export interface SessionRecommendations {
  locale: 'fr-FR' | 'en-GB';
  style: import('./types.ts').Style;
  windows: SessionRecommendation[];
}

export const chatStages = {
  findBreaks: 'Finding breaks',
  scanDays: 'Scanning the next days',
  readConditions: 'Reading the forecast',
  compareWindows: 'Comparing session windows',
  buildItinerary: 'Building the route',
} as const;
export type ChatStage = (typeof chatStages)[keyof typeof chatStages];
