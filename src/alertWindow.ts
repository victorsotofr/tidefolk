import { addDays, defaults, forecastTimezone, localDate, localTime, windowsFor } from './engine.ts';
import type { ActiveStyle, ForecastSnapshot, SessionWindow, Spot } from './types.ts';

export type AlertWindow = { start: string; date: string; label: string };
const horizon = 7;

export function nextAlertWindow(spot: Spot, style: ActiveStyle, data: ForecastSnapshot, now: number): AlertWindow | undefined {
  const zone = spot.origin === 'personal' && data.timezone ? data.timezone : spot.timezone;
  const start = localDate(new Date(now).toISOString(), zone);
  const window = windowsFor(data, { ...spot, timezone: zone }, defaults[style], { start, end: addDays(start, horizon - 1) }, now)
    .reduce<SessionWindow | undefined>((earliest, candidate) =>
      !earliest || Date.parse(candidate.start) < Date.parse(earliest.start) ? candidate : earliest, undefined);
  if (!window) return;
  const date = localDate(window.start, zone);
  const day = new Intl.DateTimeFormat('en-GB', {
    weekday: 'short', day: 'numeric', month: 'short', timeZone: forecastTimezone(window.start, zone),
  }).format(new Date(window.start));
  return { start: window.start, date,
    label: day + ' · ' + localTime(window.start, zone) + '–' + localTime(window.end, zone) + ' local' };
}
