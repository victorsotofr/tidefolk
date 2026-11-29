import { championshipSeason, championshipSource, championshipStops } from './championshipTour.ts';
import { pwaCalendar, pwaVenues } from './pwaTour.ts';
import type { TourId } from './tours.ts';

export interface FollowedList {
  id: string;
  name: string;
  byline: string;
  spotIds: readonly string[];
  source?: { url: string; label: string };
  center?: [number, number];
  tour?: TourId;
}

export const tourList: FollowedList = {
  id: 'wsl-championship-tour',
  name: 'WSL Championship Tour',
  byline: 'World Surf League · ' + championshipSeason,
  spotIds: championshipStops,
  source: { url: championshipSource, label: 'Championship Tour calendar' },
  center: [-155, -5],
  tour: 'wsl',
};

export const pwaList: FollowedList = {
  id: 'pwa-world-tour', name: 'PWA World Tour', byline: 'Professional Windsurfers Association',
  spotIds: [...new Set(Object.values(pwaVenues))],
  source: { url: pwaCalendar, label: 'PWA calendar' }, center: [-20, 10], tour: 'pwa',
};

export const followedLists: FollowedList[] = [tourList, pwaList];
