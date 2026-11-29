export type TourId = 'wsl' | 'pwa';
export interface TourEvent {
  id: string;
  name: string;
  start: string;
  end: string;
  status: 'Upcoming' | 'Event window' | 'Live' | 'Completed' | 'Cancelled';
  spotId?: string;
  location?: string;
  source: string;
  number?: number;
}
export interface TourRank {
  rank: number;
  name: string;
  points?: number;
}
export interface TourTable {
  name: string;
  source: string;
  rows: TourRank[];
}
export interface TourSeason {
  year: number;
  source: string;
  fetchedAt: string;
  events: TourEvent[];
  standings: TourTable[];
}
export interface TourResults {
  source: string;
  tables: TourTable[];
}

export function featuredEvent(events: TourEvent[]) {
  return events.find((event) => event.status === 'Live') ??
    events.find((event) => event.status === 'Event window') ??
    events.find((event) => event.status === 'Upcoming') ??
    events.findLast((event) => event.status === 'Completed');
}
