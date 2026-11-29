import { spots } from './catalogue';
import type { Activity, Spot } from './types';

const radiusKm = 90;

export function distanceKm(from: Pick<Spot, 'lat' | 'lon'>, to: Pick<Spot, 'lat' | 'lon'>) {
  const rad = Math.PI / 180;
  const haversine = Math.sin(((to.lat - from.lat) * rad) / 2) ** 2 +
    Math.cos(from.lat * rad) * Math.cos(to.lat * rad) *
    Math.sin(((to.lon - from.lon) * rad) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(Math.min(1, haversine)));
}

export function nearbyBreaks(origin: Pick<Spot, 'lat' | 'lon'>, activity: Activity, excludeId?: string) {
  return spots
    .filter((spot) => spot.id !== excludeId && !spot.facility && spot.activities.includes(activity))
    .map((spot) => ({ spot, distance: distanceKm(origin, spot) }))
    .filter(({ distance }) => distance <= radiusKm)
    .sort((a, b) => a.distance - b.distance);
}

export function distanceLabel(distance: number) {
  return distance < 1 ? Math.round(distance * 1000 / 50) * 50 + ' m' : Math.round(distance) + ' km';
}
