import type { Activity, Spot } from './types.ts';

const pinPattern = /^pin-(surf|windsurf):(-?\d{1,2}\.\d{5}):(-?\d{1,3}\.\d{5})$/;

export function personalSpotId(lat: number, lon: number, activity: Activity) {
  const lng = ((lon + 180) % 360 + 360) % 360 - 180;
  return 'pin-' + activity + ':' + lat.toFixed(5) + ':' + lng.toFixed(5);
}

export function personalSpot(id: string, name = 'Saved pin', timezone = 'UTC'): Spot | undefined {
  const match = pinPattern.exec(id);
  if (!match) return;
  const [, mode, latitude, longitude] = match;
  const lat = Number(latitude), lon = Number(longitude);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return;
  try { new Intl.DateTimeFormat('en', { timeZone: timezone }); } catch { timezone = 'UTC'; }
  return {
    id, name: name.trim().slice(0, 100) || 'Saved pin', country: '', region: 'Personal spot',
    lat, lon, marineLat: lat, marineLon: lon, activities: [mode as Activity], timezone,
    breakType: 'Saved pin', validation: 'provisional', origin: 'personal', palette: 'atlantic',
    note: 'Saved from your map. Local access and conditions are unverified.', source: '',
  };
}
