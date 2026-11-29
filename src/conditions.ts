import {
  addDays,
  angularDistance,
  inSector,
  assessHour,
  localDate,
  localTime,
} from './engine.ts';
import type {
  Spot,
  ForecastHour,
  ForecastSnapshot,
  RidingPreferences,
} from './types.ts';
export type Selection = 'now' | 'tomorrow';
const number = (n: number) => Number(n.toFixed(1));
function describe(
  h: ForecastHour,
  s: Spot,
  p: RidingPreferences,
  match: boolean,
) {
  const nt = localTime(h.time, s.timezone);
  if (!h.daylight)
    return ['After dark', nt + ' local time is outside daylight.'];
  if (p.style === 'wave' && s.breakType === 'Sheltered bay')
    return [
      'Sheltered water',
      'This bay is sheltered from the swell needed for wave sailing.',
    ];
  if (h.wind! < p.windMin || h.wind! > p.windMax) {
    const label = h.wind! < p.windMin ? 'Light wind' : 'Strong wind';
    if (p.style !== 'mellow' && p.style !== 'powerful') {
      return [label, number(h.wind!) + ' kn forecast wind. ' +
        (p.activity === 'surf'
          ? 'Wind this strong can make the surface choppy.'
          : h.wind! < p.windMin
            ? 'A light breeze for this sailing style.'
            : 'Expect stronger wind at this hour.')];
    }
    return [
      h.wind! < p.windMin ? 'Light wind' : 'Strong wind',
      number(h.wind!) +
        ' kn of wind. Your ' +
        p.style +
        ' profile is set to ' +
        p.windMin +
        '–' +
        p.windMax +
        ' kn.',
    ];
  }
  if (p.style !== 'freeride') {
    if (h.waveHeight! < p.waveMin)
      return [
        number(h.waveHeight!) + ' m waves',
        p.style === 'surf' ? 'The offshore model shows very small waves.' :
          p.style === 'wave' ? 'Small waves for wave sailing.' :
            'Your ' + p.style + ' setting starts at ' + p.waveMin + ' m.',
      ];
    if (h.waveHeight! > p.waveMax)
      return [
        number(h.waveHeight!) + ' m waves',
        p.style === 'surf' ? 'The offshore model shows very large waves.' :
        p.style === 'wave' ? 'Large waves for wave sailing.' :
          number(h.waveHeight! - p.waveMax) +
          ' m above the ' +
          p.waveMax +
          ' m maximum for your ' +
          p.style +
          ' setting.',
      ];
    if (h.swellPeriod! < p.minPeriod)
      return [
        'Short-period swell',
        number(h.swellPeriod!) + ' seconds between crests.' +
          (p.style === 'mellow' || p.style === 'powerful' ? ' Your minimum is ' + p.minPeriod + ' s.' : ''),
      ];
    if (s.swellWindow && !inSector(h.swellDirection!, s.swellWindow))
      return [
        'Swell misses the break',
        'Swell from ' +
          Math.round(h.swellDirection!) +
          '°. This break picks up swell from ' +
          s.swellWindow.join('–') +
          '°.',
      ];
  }
  if (
    !match &&
    p.activity === 'windsurf' && !/lagoon|lake/i.test(s.breakType) &&
    s.facing !== undefined && angularDistance(h.windDirection!, s.facing) >= 135
  )
    return ['Offshore wind', 'Wind is blowing away from this coast.'];
  if (!match)
    return [
      'Gusty wind',
      'Gusts reach ' +
        number(h.gust!) +
        ' kn over a steady ' +
        number(h.wind!) +
        ' kn.',
    ];
  const angle = s.facing === undefined ? undefined : angularDistance(h.windDirection!, s.facing);
  return [
    angle === undefined ? 'Wind from ' + Math.round(h.windDirection!) + '°' :
    angle >= 135
      ? 'Offshore wind'
      : angle <= 45
        ? 'Onshore wind'
        : 'Cross-shore wind',
    p.style === 'freeride'
      ? number(h.wind!) + ' kn of daylight wind for freeriding.' +
        (angle === undefined ? ' Wind direction relative to shore is unknown.' : '')
      : number(h.waveHeight!) +
        ' m waves with a ' +
        number(h.swellPeriod!) +
        ' s swell period and ' +
        number(h.wind!) +
        ' kn of wind.',
  ];
}
export function conditions(
  s: Spot,
  p: RidingPreferences,
  when: Selection,
  snapshot?: ForecastSnapshot,
  now = Date.now(),
  selectedHour?: ForecastHour | null,
) {
  const today = localDate(new Date(now).toISOString(), s.timezone);
  const tomorrow = addDays(today, 1);
  const hour = selectedHour === null ? undefined :
    selectedHour ?? (when === 'now'
      ? snapshot?.hours.findLast((h) => Date.parse(h.time) <= now && Date.parse(h.time) > now - 3600000)
      : snapshot?.hours.find((h) => localDate(h.time, s.timezone) === tomorrow && localTime(h.time, s.timezone).startsWith('09:')));
  const stale =
    !!snapshot && now - Date.parse(snapshot.fetchedAt) >= 6 * 3600000;
  const missing =
    !hour ||
    [
      hour.wind,
      hour.windDirection,
      hour.gust,
      hour.daylight,
      ...(p.style === 'freeride'
        ? []
        : [
            hour.waveHeight,
            hour.swellPeriod,
            hour.swellHeight,
            hour.swellDirection,
          ]),
    ].includes(null);
  const fit = hour && assessHour(hour, s, p);
  let label = 'No reading',
    reason = 'Model coverage is incomplete for this hour.';
  if (hour && !s.inland && p.style !== 'freeride' && hour.swellPeriod == null) {
    const lastMarineReading = snapshot?.coverage.swellPeriod?.end;
    reason = lastMarineReading && Date.parse(hour.time) > Date.parse(lastMarineReading)
      ? 'This hour is past the swell forecast. Wind coverage may extend further.'
      : 'The marine model has no swell reading for this hour. Wind is forecast separately.';
  }
  const compatible = s.activities.includes(p.activity);
  const judgement = !stale && !missing && compatible && hour?.daylight && snapshot?.kind === 'live'
    ? !fit ? 'Poor' : fit.score >= 75 && s.facing !== undefined && (p.style === 'freeride' || s.swellWindow)
      ? 'Good' : 'Fair'
    : undefined;
  if (stale) {
    label = 'Stale forecast';
    reason = 'The last provider update is over six hours old.';
  } else if (!compatible) {
    label = 'Different activity';
    reason = s.name + ' is listed for ' + s.activities.map((a) => a + 'ing').join(' and ') + '.';
  } else if (!missing && hour) {
    [label, reason] = describe(hour, s, p, !!fit);
  }
  return {
    label,
    reason,
    judgement,
    tone: stale || missing || !compatible ? 'neutral' : fit ? 'good' : 'limited',
    hour,
    localForecastTime: hour
      ? localDate(hour.time, s.timezone) +
        ' ' +
        localTime(hour.time, s.timezone)
      : null,
    fetchedAt: snapshot?.fetchedAt,
    units: {
      waveHeight: 'm',
      wind: 'kn',
      swellPeriod: 's',
      direction: 'degrees from north',
    },
    timezone: s.timezone,
  };
}
export type Reading = ReturnType<typeof conditions>;
export interface Stop {
  id: string;
  date: string;
  endDate?: string;
  sessionDate?: string;
  window: string;
  reason: string;
}
