import { tool } from 'ai';
import { forecastMetrics, type ChatView, type ForecastAnswer } from '../src/chatContext.ts';
import { z } from 'zod';
import { spots, spotPlaces } from '../src/catalogue.ts';
import { typo } from '../src/fuzzy.ts';
import {
  addDays,
  angularDistance,
  assessHour,
  compassPoint,
  defaults,
  localDate,
  localTime,
  presetRange,
  windowsFor,
} from '../src/engine.ts';
import { conditions, type Selection, type Stop } from '../src/conditions.ts';
import type {
  Spot,
  RidingPreferences,
  ForecastSnapshot,
  ForecastHour,
} from '../src/types.ts';
import { tideTrend } from '../src/tide.ts';
import { snapshot } from './forecast.ts';

const catalogueById = new Map(spots.map((s) => [s.id, s]));
const ridingSpots = spots.filter((s) => !s.facility);
const id = z.string().refine((key) => catalogueById.has(key), 'Use an ID returned by findBreaks.');
const period = z.enum(['weekend', 'next month', 'custom']);
const dates = {
  startDate: z.iso.date().optional(),
  days: z.number().int().min(1).max(31).optional(),
};
function reading(h: ForecastHour, spot: Spot) {
  return {
    localTime: localTime(h.time, spot.timezone),
    date: localDate(h.time, spot.timezone),
    waveM: h.waveHeight,
    swellSeconds: h.swellPeriod,
    windKn: h.wind,
    gustKn: h.gust,
  };
}
function assessStay(
  s: Spot,
  p: RidingPreferences,
  data: ForecastSnapshot | undefined,
  start: string,
  end: string,
  now: number,
) {
  if (!data || now - Date.parse(data.fetchedAt) >= 21600000)
    return {
      score: 0,
      window: 'Forecast pending',
      reason: 'Updated readings are pending for these dates.',
    };
  const window = windowsFor(data, s, p, { start, end }, now)[0];
  if (window) {
    const h = window.hours[0];
    return {
      score: window.score,
      date: localDate(h.time, s.timezone),
      window:
        localTime(window.start, s.timezone) +
        '–' +
        localTime(window.end, s.timezone),
      reason: summary(h),
      reading: reading(h, s),
    };
  }
  const options = data.hours.filter(
    (h) =>
      Date.parse(h.time) >= now &&
      h.daylight &&
      localDate(h.time, s.timezone) >= start &&
      localDate(h.time, s.timezone) <= end &&
      h.wind !== null &&
      (p.style === 'freeride' ||
        [h.waveHeight, h.swellHeight, h.swellPeriod, h.swellDirection].every(
          (v) => v !== null,
        )),
  );
  const h = options[0];
  if (!h)
    return {
      score: 0,
      window: 'Forecast pending',
      reason: 'Daylight readings are pending for these dates.',
    };
  return {
    score: 0,
    date: localDate(h.time, s.timezone),
    window: 'No matching session',
    reason:
      localTime(h.time, s.timezone) +
      ' local · ' +
      summary(h) +
      '. ' +
      conditions(s, p, 'now', data, now, h).reason,
    reading: reading(h, s),
  };
}
function summary(h: ForecastHour) {
  return [
    h.waveHeight == null ? '' : h.waveHeight.toFixed(1) + ' m waves',
    h.swellPeriod == null ? '' : h.swellPeriod.toFixed(0) + ' s swell',
    h.wind == null ? '' : h.wind.toFixed(1) + ' kn wind',
  ]
    .filter(Boolean)
    .join(' · ');
}

const fold = (v: string) => v.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lon - a.lon) * r) / 2) ** 2;
  return Math.round(12742 * Math.asin(Math.sqrt(Math.min(1, h))));
}
/** Wind direction relative to the launch: what a sailor needs before any number. */
export function shoreRelation(spot: Spot, windDirection: number) {
  if (spot.facing === undefined) return 'unknown';
  const angle = angularDistance(windDirection, spot.facing);
  return angle <= 45 ? 'onshore' : angle >= 135 ? 'offshore' : angle <= 80 ? 'cross-onshore' : angle >= 110 ? 'cross-offshore' : 'cross-shore';
}
type Geocoder = (name: string) => Promise<{ name: string; lat: number; lon: number } | undefined>;
const geocode: Geocoder = async (name) => {
  try {
    const r = await fetch('https://geocoding-api.open-meteo.com/v1/search?count=1&name=' + encodeURIComponent(name),
      { signal: AbortSignal.timeout(4000) });
    const hit = (await r.json()).results?.[0];
    return hit ? { name: hit.name + (hit.country ? ', ' + hit.country : ''), lat: hit.latitude, lon: hit.longitude } : undefined;
  } catch {
    return undefined;
  }
};
/** "Mon 2026-11-30": weekday given explicitly so the model never has to compute it. */
const withWeekday = (date: string) =>
  new Date(date + 'T12:00Z').toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }) + ' ' + date;
export const mentionsWeekend = (text: string) => /\bweek[ -]?end\b/i.test(text);

function weekendDates(today: string, request: string) {
  const { start, end } = presetRange('weekend', today);
  if (/\bnext week[ -]?end\b/i.test(request))
    return { start: addDays(start, 7), end: addDays(end, 7) };
  return { start, end };
}

export function planner(
  spot: Spot | undefined,
  profile: RidingPreferences,
  when: Selection,
  previous: Stop[],
  request = '',
  loadSnapshot: typeof snapshot = snapshot,
  now = Date.now(),
  forecastTime?: string,
  view: ChatView = {},
  findPlace: Geocoder = geocode,
) {
  const today = localDate(new Date(now).toISOString(), spot?.timezone ?? 'UTC');
  const needsDestination = { needsDestination: 'Ask which coast or arrival city the rider has in mind.' };
  const byId = (value: string) => (value === spot?.id ? spot : catalogueById.get(value))!;
  function riders(activity?: 'surf' | 'windsurf') {
    return !activity || profile.activity === activity
      ? profile
      : defaults[activity === 'surf' ? 'surf' : 'freeride'];
  }
  async function readBreak(id: string, at?: Selection, clock?: { date: string; hour: string }) {
    const s = byId(id);
    const data = await loadSnapshot(s);
    const displayed = clock
      ? data?.hours.find((h) => localDate(h.time, s.timezone) === clock.date &&
          localTime(h.time, s.timezone) === clock.hour) ?? null
      : !at && id === spot?.id && forecastTime
        ? data?.hours.find((h) => h.time === forecastTime) ?? null
        : undefined;
    const reading = conditions(s, profile, at ?? when, data, now, displayed);
    const wind = reading.hour?.windDirection, swell = reading.hour?.swellDirection;
    const trend = tideTrend(data?.hours ?? [], reading.hour?.time);
    return {
      ...reading,
      spotId: s.id,
      spotName: s.name,
      activities: s.activities,
      breakGuide: s.note,
      windFrom: wind == null ? undefined : compassPoint(wind),
      swellFrom: swell == null ? undefined : compassPoint(swell),
      swellWindow: s.swellWindow,
      surfReference: s.surfReference,
      tideTrend: ['Rising', 'Falling', 'Little change'].includes(trend) ? trend : undefined,
      tideGuide: s.tideGuide,
      swellGuide: s.swellGuide,
      seaLevelDatum: 'Modelled sea level relative to mean sea level. Coastal timing is approximate.',
    };
  }
  return {
    readBreak,
    tools: {
      findBreaks: tool({
        description:
          'Discover catalogue IDs by break, town, region or country (typos tolerated). When nothing in the catalogue matches, the query is geocoded and the nearest breaks are returned with distances. Results for the current activity come first. Empty query lists worldwide coverage.',
        inputSchema: z.object({ query: z.string(), activity: z.enum(['surf', 'windsurf']).optional() }),
        execute: async ({ query, activity = profile.activity }) => {
          const q = fold(query.trim());
          const row = (s: Spot, distanceKm?: number) => ({
            id: s.id, name: s.name, place: spotPlaces[s.id], region: s.region, country: s.country,
            activities: s.activities, ...(distanceKm === undefined ? {} : { distanceKm }),
          });
          const matches = ridingSpots
            .filter((s) => {
              const hay = fold([s.id, s.name, s.country, s.region, spotPlaces[s.id]].join(' '));
              return hay.includes(q) || typo(hay, q);
            })
            .sort((a, b) => Number(b.activities.includes(activity)) - Number(a.activities.includes(activity)));
          if (matches.some((s) => s.activities.includes(activity)) || !q) return matches.slice(0, 25).map((s) => row(s));
          const place = await findPlace(query);
          if (!place) return matches.map((s) => row(s));
          const nearest = ridingSpots
            .filter((s) => s.activities.includes(activity))
            .map((s) => ({ s, d: km(place, s) }))
            .sort((a, b) => a.d - b.d)
            .slice(0, 6);
          return {
            place: place.name,
            note: 'No catalogue break is named like this; these are the nearest ' + activity + ' breaks.',
            nearest: nearest.map(({ s, d }) => row(s, d)),
            otherActivities: matches.map((s) => row(s)),
          };
        },
      }),
      scanDays: tool({
        description:
          'Scan the whole forecast horizon (up to 16 days) for the next sessions that match the rider, plus the strongest daylight reading of each day. Use it for "when will it be good/windy", "next week", "any wind soon" and similar open-ended timing questions. Defaults to the open break and its region for the current activity.',
        inputSchema: z.object({
          spotIds: z.array(id).max(8).optional(),
          scope: z.enum(['spot', 'region', 'country']).optional(),
          activity: z.enum(['surf', 'windsurf']).optional(),
          ...dates,
        }),
        execute: async ({ spotIds, scope, activity, startDate, days }) => {
          const p = riders(activity);
          const anchor = spotIds?.length ? byId(spotIds[0]) : spot;
          if (!anchor) return needsDestination;
          const pool = (spotIds?.length
            ? [...new Set(spotIds)].map(byId)
            : scope === 'spot'
              ? [anchor]
              : ridingSpots
                  .filter((s) => (scope === 'country' ? s.country === anchor.country : s.region === anchor.region))
                  .sort((a, b) => km(anchor, a) - km(anchor, b))
          ).filter((s) => s.activities.includes(p.activity)).slice(0, 8);
          if (!pool.length) return { noCoverage: true, area: anchor.region, activity: p.activity };
          const start = startDate ?? localDate(new Date(now).toISOString(), anchor.timezone);
          const end = addDays(start, (days ?? 16) - 1);
          const results = await Promise.all(pool.map(async (s) => {
            const data = await loadSnapshot(s);
            if (!data || now - Date.parse(data.fetchedAt) >= 21600000)
              return { break: s.name, id: s.id, status: 'Forecast pending' };
            const sessions = windowsFor(data, s, p, { start, end }, now).slice(0, 4).map((w) => ({
              date: withWeekday(localDate(w.start, s.timezone)),
              startTime: w.start,
              localHours: localTime(w.start, s.timezone) + '–' + localTime(w.end, s.timezone),
              sample: {
                ...reading(w.hours[0], s),
                windFrom: w.hours[0].windDirection == null ? undefined : compassPoint(w.hours[0].windDirection),
                swellFrom: w.hours[0].swellDirection == null ? undefined : compassPoint(w.hours[0].swellDirection),
              },
              reasons: w.reasons,
              warnings: w.warnings,
            }));
            const byDay = new Map<string, ForecastHour>();
            for (const h of data.hours) {
              const date = localDate(h.time, s.timezone);
              if (Date.parse(h.time) < now || !h.daylight || date < start || date > end ||
                ((p.activity === 'surf' || p.style === 'wave') && (h.waveHeight == null || h.swellPeriod == null))) continue;
              const prev = byDay.get(date);
              const key = (x: ForecastHour) => p.activity === 'windsurf'
                ? (x.wind ?? -1) + (assessHour(x, s, p) ? 100 : 0)
                : (assessHour(x, s, p)?.score ?? 0) * 10 + (x.waveHeight ?? 0);
              if (!prev || key(h) > key(prev)) byDay.set(date, h);
            }
            const daily = [...byDay].map(([date, h]) => [
              withWeekday(date),
              localTime(h.time, s.timezone),
              h.wind == null ? '' : h.wind.toFixed(0) + ' kn' + (h.gust == null ? '' : ' (gusts ' + h.gust.toFixed(0) + ')'),
              h.windDirection == null ? '' : 'from ' + compassPoint(h.windDirection) + ', ' + shoreRelation(s, h.windDirection),
              h.waveHeight == null ? '' : h.waveHeight.toFixed(1) + ' m waves' + (h.swellPeriod == null ? '' : ' / ' + h.swellPeriod.toFixed(0) + ' s'),
              assessHour(h, s, p) ? 'MATCH' : '',
            ].filter(Boolean).join(' · '));
            const lastDay = data.hours.length ? localDate(data.hours.at(-1)!.time, s.timezone) : undefined;
            const marineEnd = data.hours.findLast((h) => h.waveHeight != null && h.swellPeriod != null);
            return {
              break: s.name, id: s.id, breakType: s.breakType, guide: s.note, sessions,
              surfReference: p.activity === 'surf' ? s.surfReference : undefined,
              daily: sessions.length && pool.length > 1 ? [] : daily,
              forecastEnds: lastDay,
              surfForecastEnds: marineEnd
                ? withWeekday(localDate(marineEnd.time, s.timezone)) + ' ' + localTime(marineEnd.time, s.timezone) : null,
            };
          }));
          return {
            activity: p.activity,
            style: p.style,
            limits: p.activity === 'windsurf'
              ? { windKn: [p.windMin, p.windMax], ...(p.style === 'wave' ? { waveM: [p.waveMin, p.waveMax] } : {}) }
              : { waveM: [p.waveMin, p.waveMax], minPeriodS: p.minPeriod, maxWindKn: p.windMax },
            range: { start: withWeekday(start), end: withWeekday(end) },
            today: withWeekday(localDate(new Date(now).toISOString(), anchor.timezone)),
            dailyNote: 'daily = strongest daylight hour per day (local time). MATCH = inside the rider limits.',
            breaks: results,
          };
        },
      }),
      readConditions: tool({
        description:
          'Read a break forecast and its sourced guidance. By default use the displayed hour for the open break. Set at for now or tomorrow 09:00, or localClock for an exact local date and hour. Choose focus for the forecast topic being discussed and its linked card.',
        inputSchema: z.object({
          id: z.string().refine((key) => catalogueById.has(key) || key === spot?.id, 'Use the open spot ID or an ID returned by findBreaks.'),
          focus: z.enum(forecastMetrics).optional(),
          at: z.enum(['now', 'tomorrow']).optional(),
          localClock: z.object({
            date: z.iso.date(),
            hour: z.string().regex(/^(?:[01]\d|2[0-3]):00$/),
          }).optional(),
        }),
        execute: async ({ id, at, localClock, focus }) => {
          const result = await readBreak(id, at, localClock);
          const h = result.hour;
          const metric = focus ?? (id === spot?.id ? view.metric : undefined);
          if (!metric) return result;
          const units = (value: number | null | undefined, unit: string, digits = 1) =>
            value == null ? undefined : Number(value.toFixed(digits)) + ' ' + unit;
          const direction = (from?: string) => from ? 'From ' + from : undefined;
          const source = metric === 'Swell' && result.swellGuide
            ? { url: result.swellGuide.source, label: result.swellGuide.label }
            : metric === 'Tide' && result.tideGuide
              ? { url: result.tideGuide.source, label: 'Local tide guidance' }
              : undefined;
          const card: ForecastAnswer = {
            kind: 'forecast',
            metric,
            spotId: result.spotId,
            spotName: result.spotName,
            value: metric === 'Swell' ? units(h?.swellPeriod, 's') : metric === 'Wind'
              ? units(h?.wind, 'kn') : metric === 'Tide' ? units(h?.seaLevel, 'm', 2) : units(h?.waveHeight, 'm'),
            detail: metric === 'Swell' ? direction(result.swellFrom) : metric === 'Wind'
              ? direction(result.windFrom) : metric === 'Tide' && h?.seaLevel != null ? 'Relative to mean sea level' : undefined,
            time: h?.time,
            localTime: result.localForecastTime ?? undefined,
            stale: result.label === 'Stale forecast',
            source,
          };
          return { ...result, card };
        },
      }),
      compareWindows: tool({
        description:
          'Compare today and tomorrow morning, or rank the best local weekend windows and broader options. Use scope spot for only the current break. Wind in knots.',
        inputSchema: z.object({
          spotIds: z.array(id).max(12).optional(),
          period: z.enum(['weekend']).optional(),
          scope: z.enum(['spot', 'region', 'country']).optional(),
          activity: z.enum(['surf', 'windsurf']).optional(),
          ...dates,
        }),
        execute: async ({ spotIds, startDate, days, activity, period, scope }) => {
          const requestedActivity = /\bwindsurf/i.test(request)
            ? 'windsurf'
            : /\bsurf/i.test(request)
              ? 'surf'
              : undefined;
          const p = riders(activity ?? requestedActivity);
          if (period === 'weekend' || mentionsWeekend(request)) {
            const text = request.toLowerCase();
            const country = spots.find((s) => text.includes(s.country.toLowerCase()))?.country;
            const named = spots.find((s) => text.includes(s.name.toLowerCase()));
            const explicit = spotIds?.length ? [...new Set(spotIds)].map(byId) : undefined;
            const place = spots.find((s) => (!country || s.country === country) &&
              spotPlaces[s.id].split(', ').some((name) => text.includes(name.toLowerCase())));
            const destination = country ? spots.find((s) => s.country === country) : undefined;
            const anchor = named ?? place ?? explicit?.[0] ?? destination ?? spot;
            if (!anchor) return needsDestination;
            const tz = anchor.timezone;
            const range = weekendDates(localDate(new Date(now).toISOString(), tz), request);
            const pool = (scope === 'spot' || named || /\b(here|at this break|at this spot)\b/i.test(request)
              ? [anchor]
              : ridingSpots.filter((s) => country || scope === 'country'
                  ? s.country === (country ?? anchor.country)
                  : s.region === anchor.region))
              .filter((s) => s.activities.includes(p.activity))
              .sort((a, b) => Number(!!a.origin) - Number(!!b.origin) || km(anchor, a) - km(anchor, b))
              .slice(0, 16);
            const data = await Promise.all(pool.map(loadSnapshot));
            const rank = (rule: RidingPreferences) =>
              pool.map((s, i) => ({ id: s.id, name: s.name, timezone: s.timezone,
                ...assessStay(s, rule, data[i], range.start, range.end, now),
              })).sort((a, b) => b.score - a.score);
            const results = rank(p);
            const matches = results.filter((x) => x.score > 0).slice(0, 4);
            const alternatives = !matches.length && p.activity === 'surf' && (
              p.style !== 'surf' || JSON.stringify(p) !== JSON.stringify(defaults.surf)
            ) ? rank(defaults.surf).filter((x) => x.score > 0).slice(0, 3) : [];
            return {
              period: range,
              area: country ?? anchor.region,
              checked: pool.map((s) => s.name),
              preferences: p,
              matches,
              alternatives,
              alternativeNote: 'Other surf windows outside your selected limits. Assess size and ability before choosing.',
              observedLimit: results.find((x) => x.window === 'No matching session'),
            };
          }
          if (!spotIds && !startDate && !days) {
            if (!spot) return needsDestination;
            const data = await loadSnapshot(spot);
            return ['now', 'tomorrow'].map((k) => {
              const date = k === 'now' ? today : addDays(today, 1);
              const morning =
                k === 'tomorrow' && data
                  ? {
                      ...data,
                      hours: data.hours.filter(
                        (h) => localTime(h.time, spot.timezone) < '12:00',
                      ),
                    }
                  : data;
              return {
                date,
                reading: conditions(spot, p, k as Selection, data, now),
                ...{ best: assessStay(spot, p, morning, date, date, now) },
              };
            });
          }
          const candidateIds = spotIds ?? (spot ? [spot.id] : []);
          if (!candidateIds.length) return needsDestination;
          const start = startDate ?? localDate(new Date(now).toISOString(), byId(candidateIds[0]).timezone),
            end = addDays(start, (days ?? 2) - 1);
          const rows = await Promise.all(
            [...new Set(candidateIds)].map(async (key) => {
              const s = byId(key);
              return {
                id: key,
                name: s.name,
                ...assessStay(s, p, await loadSnapshot(s), start, end, now),
              };
            }),
          );
          return rows.sort((a, b) => b.score - a.score);
        },
      }),
      buildItinerary: tool({
        description:
          'Draw or revise a trip. For named destinations choose arrivalId and scope; country scope includes other regions. Use custom and days for a fortnight or any duration. For an open request such as when the conditions are best, set flexible to true. Optional ordered spotIds override automatic geographic order. For skip supply only skip.',
        inputSchema: z.object({
          period: period.optional(),
          ...dates,
          arrivalId: id.optional(),
          scope: z.enum(['region', 'country']).optional(),
          flexible: z.boolean().optional(),
          spotIds: z.array(id).min(1).max(12).optional(),
          activity: z.enum(['surf', 'windsurf']).optional(),
          skip: z.number().int().min(1).max(31).optional(),
        }),
        toModelOutput: ({ output }) => {
          if (!output || typeof output !== 'object' || !('stops' in output) || !Array.isArray(output.stops)) {
            return { type: 'text', value: JSON.stringify(output) };
          }
          const { stops, ...summary } = output;
          return {
            type: 'text',
            value: JSON.stringify({
              ...summary,
              stays: stops.map(({ id, date, endDate, sessionDate, window, reason }: Stop) => ({
                break: byId(id).name,
                stayDates: { start: date, end: endDate ?? date },
                bestForecastSession: sessionDate && /^\d/.test(window)
                  ? { localDate: sessionDate, localHours: window, conditionsAtStart: reason }
                  : undefined,
                forecastStatus: /^\d/.test(window) ? undefined : window,
              })),
            }),
          };
        },
        execute: async (args) => {
          if (args.skip)
            return {
              stops: previous.filter((_, i) => i !== args.skip! - 1),
              removed: args.skip,
            };
          const namedCountry = spots.find((s) =>
            request.toLowerCase().includes(s.country.toLowerCase()),
          )?.country;
          const namedBase = spots.find(
            (s) =>
              (!namedCountry || s.country === namedCountry) &&
              spotPlaces[s.id]
                .split(', ')
                .some((place) =>
                  request.toLowerCase().includes(place.toLowerCase()),
                ),
          );
          const weekend =
            mentionsWeekend(request) || args.period === 'weekend';
          const anchorId = args.arrivalId ?? previous[0]?.id ?? args.spotIds?.[0];
          const anchor = namedBase ?? (anchorId ? byId(anchorId) : undefined) ??
            (namedCountry ? spots.find((item) => item.country === namedCountry) : undefined) ?? spot;
          if (!anchor) return needsDestination;
          const p = riders(args.activity);
          const localToday = localDate(
              new Date(now).toISOString(),
              anchor.timezone,
            ),
            length = weekend ? 2 : (args.days ?? 2);
          const hasDate =
            /\b(?:20\d{2}|next week|from tomorrow|starting tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|january|february|march|april|may|june|july|august|september|october|november|december)\b/i.test(
              request,
            );
          let start =
            (hasDate ? args.startDate : undefined) ??
            (args.period === 'next month'
              ? addDays(localToday.slice(0, 7) + '-01', 32).slice(0, 7) + '-01'
              : weekend
                ? weekendDates(localToday, request).start
                : localToday);
          const specifiedStops =
            spots.filter((s) =>
              request.toLowerCase().includes(s.name.toLowerCase()),
            ).length >= 2;
          const broad = !!namedCountry && length > 3 && !specifiedStops;
          const localTrip = args.scope === 'region' && args.flexible && !broad;
          const requestedIds =
            broad || (weekend && !specifiedStops) ? undefined : args.spotIds;
          const pool = (requestedIds
            ? [...new Set(requestedIds)].map(byId)
            : ridingSpots.filter(
                (s) =>
                  (localTrip ? s.country === anchor.country && km(anchor, s) <= 150
                    : broad || (!weekend && args.scope === 'country')
                    ? s.country === (namedCountry ?? anchor.country)
                    : s.region === anchor.region),
              )).filter((s) => s.activities.includes(p.activity));
          if (!pool.length) {
            return { noCoverage: true, area: namedCountry ?? anchor.region, activity: p.activity };
          }
          const distance = (s: Spot) =>
            (s.lat - anchor.lat) ** 2 +
            ((s.lon - anchor.lon) * Math.cos((anchor.lat * Math.PI) / 180)) **
              2;
          const ordered = requestedIds
            ? pool
            : pool.sort((a, b) => (localTrip ? 0 : Number(!!a.origin) - Number(!!b.origin)) || distance(a) - distance(b))
              .slice(0, 16).sort((a, b) => distance(a) - distance(b));
          const data = await Promise.all(
            ordered.map((s) =>
              args.period === 'next month' || start > addDays(localToday, 16)
                ? undefined
                : loadSnapshot(s),
            ),
          );
          if (args.flexible && !hasDate && !weekend && args.period !== 'next month' && length < 16) {
            const horizon = addDays(localToday, 15);
            const daily = new Map<string, number>();
            for (const [i, s] of ordered.entries()) {
              const forecast = data[i];
              if (!forecast || forecast.kind !== 'live' || now - Date.parse(forecast.fetchedAt) >= 21600000) continue;
              for (const window of windowsFor(forecast, s, p, { start: localToday, end: horizon }, now)) {
                const day = localDate(window.start, s.timezone);
                daily.set(day, Math.max(daily.get(day) ?? 0, window.score));
              }
            }
            let best = 0;
            for (let offset = 0; offset <= 16 - length; offset++) {
              let score = 0;
              for (let day = 0; day < length; day++) score += daily.get(addDays(localToday, offset + day)) ?? 0;
              if (score > best) {
                best = score;
                start = addDays(localToday, offset);
              }
            }
          }
          // Compare nearby alternatives in each part of a long route; a short local trip can visit multiple breaks in a day.
          const count = Math.min(
            ordered.length,
            length > 3 ? Math.ceil(length / 2) : length + 1,
          );
          let stops = Array.from({ length: count }, (_, i) => {
            const from = Math.floor((i * ordered.length) / count),
              to = Math.floor(((i + 1) * ordered.length) / count);
            const dayOffset =
              length < count
                ? Math.round((i * (length - 1)) / (count - 1))
                : Math.floor((i * length) / count);
            const first = addDays(start, dayOffset),
              last = addDays(
                start,
                Math.max(dayOffset, Math.floor(((i + 1) * length) / count) - 1),
              );
            const ranked = ordered
              .slice(from, to)
              .map((s, j) => ({
                s,
                result: assessStay(s, p, data[from + j], first, last, now),
              }))
              .sort((a, b) => b.result.score - a.result.score);
            const { s, result } = ranked[0];
            return {
              id: s.id,
              date: first,
              endDate: last,
              sessionDate: result.date,
              window: result.window,
              reason: result.reason,
            };
          });
          const end = addDays(start, length - 1);
          const rankedWindows = ordered
            .map((s, i) => ({
              id: s.id,
              name: s.name,
              ...assessStay(s, p, data[i], start, end, now),
            }))
            .filter((r) => r.score > 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, 4);
          if (
            !requestedIds &&
            !localTrip &&
            length > 3 &&
            rankedWindows.length &&
            ordered.length
          ) {
            // Keep the arrival base, then move in coast order on days with verified windows.
            const visits = [{ index: 0, date: start }];
            for (const candidate of rankedWindows) {
              const index = ordered.findIndex((s) => s.id === candidate.id);
              const day = candidate.date;
              if (index <= 0 || !day || day <= start) continue;
              if (
                visits.some(
                  (v) =>
                    v.date === day ||
                    (v.index - index) * v.date.localeCompare(day) < 0,
                )
              )
                continue;
              visits.push({ index, date: day });
            }
            visits.sort((a, b) => a.date.localeCompare(b.date));
            stops = visits.map((visit, i) => {
              const last = visits[i + 1]
                ? addDays(visits[i + 1].date, -1)
                : end;
              const s = ordered[visit.index];
              const result = assessStay(
                s,
                p,
                data[visit.index],
                visit.date,
                last,
                now,
              );
              return {
                id: s.id,
                date: visit.date,
                endDate: last,
                window: result.window,
                reason: result.reason,
                sessionDate: result.date,
              };
            });
          }
          return {
            stops,
            rankedWindows,
            period: { start, end },
            evaluatedBreaks: ordered.map((s) => s.name),
            profile: p,
            coverage:
              'Catalogue breaks only. Pending dates have no verified matching session. A zero-match date does not imply the whole trip is unsuitable.',
          };
        },
      }),
    },
  };
}
