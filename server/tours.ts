import { load } from 'cheerio';
import { championshipSeason, championshipStops } from '../src/championshipTour.ts';
import { pwaCalendar, pwaVenues } from '../src/pwaTour.ts';
import { localDate } from '../src/engine.ts';
import type { TourEvent, TourId, TourRank, TourResults, TourSeason, TourTable } from '../src/tours.ts';

const wsl = 'https://www.worldsurfleague.com';
const pwa = 'https://www.pwaworldtour.com';
const wwt = 'https://worldwindsurftour.com';
const wwtApi = 'https://api.worldwindsurftour.com/api/v1/events/';
const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const clean = (value: string) => value.trim().replace(/\s+/g, ' ');
const points = (value: string) => Number(value.replaceAll(',', '').trim()) || undefined;

function linked(href: string | undefined, base: string) {
  if (!href) return;
  const url = new URL(href, base);
  return url.origin === new URL(base).origin ? url.href : undefined;
}

function dateRange(value: string, year: number) {
  const match = clean(value).match(/([a-z]{3})\s+(\d{1,2})(?:\s*[-–]\s*(?:([a-z]{3})\s+)?(\d{1,2}))?/i);
  if (!match) return;
  const [, firstMonth, firstDay, lastMonth = firstMonth, lastDay = firstDay] = match;
  const first = [months.indexOf(firstMonth.toLowerCase()) + 1, Number(firstDay)];
  const last = [months.indexOf(lastMonth.toLowerCase()) + 1, Number(lastDay)];
  if ([first, last].some(([month, day]) => !month || day < 1 || day > 31)) return;
  const day = ([month, date]: number[], y: number) =>
    new Date(Date.UTC(y, month - 1, date)).toISOString().slice(0, 10);
  return { start: day(first, year), end: day(last, year + Number(last[0] < first[0])) };
}

const pages = new Map<string, { until: number; pending: Promise<string> }>();
async function text(url: string) {
  const now = Date.now();
  const cached = pages.get(url);
  if (cached && cached.until > now) return cached.pending;
  for (const [key, entry] of pages) if (entry.until <= now) pages.delete(key);
  const pending = fetch(url, { signal: AbortSignal.timeout(7000) }).then((response) => {
    if (!response.ok) throw new Error('Tour source unavailable');
    return response.text();
  }).catch(() => {
    pages.delete(url);
    return '';
  });
  pages.set(url, { until: now + 4 * 60_000, pending });
  return pending;
}

async function wslEvents(source: string, year: number, today: string) {
  const initial = load(await text(source));
  const otherMonths = initial('.events-schedule-month-nav__item:not(.selected) a').toArray()
    .flatMap((link) => linked(initial(link).attr('href'), wsl) ?? []);
  const pages = [initial, ...(await Promise.all(otherMonths.map(text))).map((html) => load(html))];
  const byEvent = new Map<string, TourEvent>();
  for (const $ of pages) {
    $('.events-schedule-table table tbody tr').each((_, el) => {
      const row = $(el);
      const link = row.find('.event-schedule-details__event-name').first();
      const source = linked(link.attr('href'), wsl);
      const dates = dateRange(row.find('.event-date-range').text(), year);
      const number = Number(row.find('.event-tour-details__secondary').text().match(/Event\s+(\d+)/i)?.[1]);
      if (!source || !dates || !number) return;
      const id = new URL(source).pathname.replace(/\/(main|live)\/?$/, '');
      const state = clean(row.find('.event-status').text()).toLowerCase();
      const name = clean(link.clone().children().remove().end().text());
      byEvent.set(id, { id, name, ...dates, number, source,
        location: clean(row.find('.event-schedule-details__location').text()),
        spotId: year === championshipSeason ? championshipStops[number - 1] : undefined,
        status: /cancelled|canceled/.test(state) ? 'Cancelled' : state === 'completed' || dates.end < today ? 'Completed'
          : /^(live|on)$/.test(state) ? 'Live' : dates.start <= today ? 'Event window' : 'Upcoming',
      });
    });
  }
  return [...byEvent.values()];
}

type WaveEvent = {
  status?: string;
  timezone?: string;
  location?: string;
  results_public?: boolean;
  results?: { division_name: string; rankings: { rank: number; athlete_name: string; total_points?: number }[] }[];
};

async function waveEvent(source: string) {
  const $ = load(await text(source));
  const id = $('[data-wwt-embed]').first().attr('data-wwt-embed');
  if (!id || !/^E\d+$/.test(id)) return;
  const page = $('a[href*="worldwindsurftour.com/events/"]').first().attr('href');
  const details = await text(wwtApi + id);
  if (!details) return;
  try {
    return { data: JSON.parse(details) as WaveEvent, source: page ?? wwt + '/events/' + id };
  } catch { return; }
}

async function pwaEvents(source: string, year: number, today: string) {
  const $ = load(await text(source));
  const events = $('.event-calendar-item').toArray().flatMap((el): TourEvent[] => {
    const row = $(el);
    const url = linked(row.find('.event-calendar-link').attr('href'), pwa);
    const dates = dateRange(row.find('.event-date').text(), year);
    if (!url || !dates) return [];
    const id = new URL(url).pathname;
    const venue = Object.keys(pwaVenues).find((key) => id.includes(key));
    const group = clean(row.closest('.event-calendar-grid').find('h3').text()).toLowerCase();
    return [{ id, ...dates, name: clean(row.find('.event-title').text().replace(/^\d{4}\s+|\s+\*+$/g, '')),
      source: url, spotId: venue ? pwaVenues[venue] : undefined,
      status: /cancel/.test(group) ? 'Cancelled' : /completed/.test(group) || dates.end < today
        ? 'Completed' : dates.start > today ? 'Upcoming' : 'Event window',
    }];
  });
  await Promise.all(events.filter((event) => event.start <= today && event.end >= today && event.status !== 'Cancelled').map(async (event) => {
    const wave = await waveEvent(event.source);
    if (!wave) return;
    const day = localDate(new Date().toISOString(), wave.data.timezone ?? 'UTC');
    event.location = wave.data.location;
    if (wave.data.status === 'ongoing' && day >= event.start && day <= event.end) event.status = 'Event window';
    if (wave.data.status === 'completed') event.status = 'Completed';
  }));
  return events;
}

type RankingRow = TourRank & { events: { points?: number; rank?: number }[] };
type Ranking = { name: string; source: string; rows: RankingRow[]; eventNames: string[] };

async function readRanking(source: string, name: string, tour: TourId): Promise<Ranking> {
  const $ = load(await text(source));
  const table = $(tour === 'wsl' ? 'table.tableType-athlete' : '.overall-ranking table').first();
  const eventNames = tour === 'pwa' ? table.find('tr').first().children().toArray()
    .map((el) => clean($(el).text())).slice(3, -1) : [];
  const rows = table.find('tbody tr').toArray().flatMap((el): RankingRow[] => {
    const row = $(el);
    const athlete = clean(row.find(tour === 'wsl' ? '.athlete-name' : '.rank-name').first().text());
    const rank = Number(clean(row.find(tour === 'wsl' ? '.athlete-rank' : '.rank-no').first().text()));
    if (!athlete || !rank) return [];
    const events = row.find(tour === 'wsl' ? '.athlete-event-place' : '.rank-score').toArray().map((el) => {
      const value = clean($(el).text());
      const [score, place] = value.split(' (');
      return { points: points(score), rank: parseInt(place, 10) || undefined };
    });
    return [{ rank, name: athlete, points: points(row.find(tour === 'wsl' ? '.athlete-points' : '.rank-total-points').last().text()), events }];
  });
  return { name, source, rows, eventNames };
}

async function rankings(tour: TourId, year: number) {
  if (tour === 'wsl') return Promise.all([
    readRanking(wsl + '/athletes/tour/mct?year=' + year, 'Men', tour),
    readRanking(wsl + '/athletes/tour/wct?year=' + year, 'Women', tour),
  ]);
  const source = pwa + '/rankings/' + year + '/slalom-foil-men/';
  const $ = load(await text(source));
  return Promise.all($('.nav-sub2 a').toArray().flatMap((element) => {
    const name = clean($(element).text());
    const link = linked($(element).attr('href'), pwa);
    return link && /^(Slalom|Freestyle)/i.test(name) ? [readRanking(link, name, tour)] : [];
  }));
}

function tablePreview({ name, source, rows }: Ranking): TourTable {
  return { name, source, rows: rows.slice(0, 5).map(({ rank, name, points }) => ({ rank, name, points })) };
}

async function waveRankings(source: string): Promise<TourTable | undefined> {
  const $ = load(await text(source));
  try {
    const data = JSON.parse($('#__NEXT_DATA__').text()).props.pageProps;
    return { name: 'Wave · ' + data.initialDivisionName, source,
      rows: data.initialRankings.slice(0, 5).map((row: { position: number; athlete_name: string; total_points?: number }) =>
        ({ rank: row.position, name: row.athlete_name, points: row.total_points })) };
  } catch { return; }
}

const seasons = new Map<TourId, Promise<{ season: TourSeason; rankings: Ranking[] } | undefined>>();
const seasonTimes = new Map<TourId, number>();
const lastSeasons = new Map<TourId, { season: TourSeason; rankings: Ranking[] }>();
function readSeason(tour: TourId) {
  const now = new Date();
  const existing = seasons.get(tour);
  if (existing && now.getTime() - (seasonTimes.get(tour) ?? 0) < 4 * 60_000) return existing;
  seasonTimes.set(tour, now.getTime());
  const next = (async () => {
    const today = now.toISOString().slice(0, 10);
    const year = now.getUTCFullYear();
    const source = tour === 'wsl' ? wsl + '/events/' + year + '/ct' : pwaCalendar + year + '/';
    const events = await (tour === 'wsl' ? wslEvents : pwaEvents)(source, year, today);
    if (!events.length) return lastSeasons.get(tour);
    events.sort((a, b) => a.start.localeCompare(b.start));
    const tables = await rankings(tour, year);
    const standings = tables.map(tablePreview);
    if (tour === 'pwa') {
      const $ = load(await text(source));
      const waveSource = $('a[href*="worldwindsurftour.com/rankings/"]').first().attr('href');
      if (waveSource && /^https:\/\/(www\.)?worldwindsurftour\.com\/rankings\//.test(waveSource)) {
        const waves = await Promise.all(['Men', 'Women'].map((division) => {
          const url = new URL(waveSource);
          url.searchParams.set('division', division);
          return waveRankings(url.href);
        }));
        standings.unshift(...waves.filter((table): table is TourTable => !!table));
      }
    }
    const result = { season: { year, source, fetchedAt: now.toISOString(), events, standings }, rankings: tables };
    lastSeasons.set(tour, result);
    return result;
  })().catch(() => lastSeasons.get(tour));
  seasons.set(tour, next);
  return next;
}

export async function loadTour(tour: TourId) {
  return (await readSeason(tour))?.season;
}

export async function loadTourEvent(tour: TourId, id: string): Promise<TourResults | undefined> {
  const data = await readSeason(tour);
  const event = data?.season.events.find((entry) => entry.id === id);
  if (!data || !event) return;
  const source = tour === 'wsl' ? wsl + id + '/results' : event.source;
  if (tour === 'pwa') {
    const wave = await waveEvent(source);
    if (wave?.data.results_public && Array.isArray(wave.data.results)) {
      const tables = wave.data.results.filter((division) => division.rankings.length > 0).map((division) => ({
        name: division.division_name, source: wave.source,
        rows: division.rankings.slice(0, 5).map((row) => ({ rank: row.rank, name: clean(row.athlete_name), points: row.total_points })),
      }));
      const priority = (name: string) => name === 'Men' ? 0 : name === 'Women' ? 1 : 2;
      tables.sort((a, b) => priority(a.name) - priority(b.name));
      return { source: wave.source, tables };
    }
  }
  const alias = Object.keys(pwaVenues).find((key) => id.includes(key))?.replaceAll('-', ' ');
  const tables = data.rankings.flatMap(({ name, rows, eventNames }): TourTable[] => {
    const index = tour === 'wsl' ? (event.number ?? 0) - 1
      : alias ? eventNames.findIndex((title) => title.toLowerCase().includes(alias)) : -1;
    if (index < 0) return [];
    const result = rows.flatMap((athlete) => athlete.events[index]?.points
      ? [{ name: athlete.name, ...athlete.events[index], points: athlete.events[index].points! }] : []);
    result.sort((a, b) => a.points === b.points ? a.name.localeCompare(b.name)
      : tour === 'pwa' && a.rank && b.rank ? a.rank - b.rank : b.points - a.points);
    const ranked = result.slice(0, 5).map((value, i) => ({
      ...value, rank: value.rank ?? result.findIndex((row) => row.points === result[i].points) + 1,
    }));
    return ranked.length ? [{ name, source, rows: ranked }] : [];
  });
  return { source, tables };
}
