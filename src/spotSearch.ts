import { spotPlaces } from './catalogue.ts';
import { typo } from './fuzzy.ts';
import type { Activity, Spot } from './types.ts';

export function normalize(value: string) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

export function searchSpots(spots: readonly Spot[], needle: string, activity?: Activity) {
  if (!needle) return [];
  return spots.flatMap((spot) => {
    const name = normalize(spot.name);
    const places = [spot.region, spotPlaces[spot.id] ?? '', spot.country].map(normalize);
    const labels = [name, ...places];
    const rank = name === needle ? 0 : name.startsWith(needle) ? 1
      : places.some((label) => label.startsWith(needle)) ? 2
      : labels.some((label) => label.includes(needle)) ? 3
      : labels.some((label) => typo(label, needle)) ? 4 : undefined;
    return rank === undefined ? [] : [{ spot, rank }];
  }).sort((a, b) => a.rank - b.rank ||
    (needle.length < 4 ? Number(!!a.spot.origin) - Number(!!b.spot.origin) : 0) ||
    (activity ? Number(b.spot.activities.includes(activity)) - Number(a.spot.activities.includes(activity)) : 0))
    .map(({ spot }) => spot);
}
