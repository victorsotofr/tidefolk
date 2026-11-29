import type { Stop } from './conditions';
import type { Message } from './Planner';
import type { ActiveStyle } from './types';
import { spots } from './catalogue';
import { localDate } from './engine';

export interface SavedTrip {
  id: string;
  stops: Stop[];
  title: string;
  style?: ActiveStyle;
  savedAt?: string;
}

export interface TripSession {
  route: Stop[];
  messages: Message[];
  draft: string;
  tripId?: string;
  style?: ActiveStyle;
}

export function isTripStyle(value: unknown): value is ActiveStyle {
  return value === 'surf' || value === 'freeride' || value === 'wave';
}

export function stored<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
}

export function localRecords(prefix: string): [string, unknown][] {
  const entries: [string, unknown][] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(prefix)) entries.push([key.slice(prefix.length), stored(key, null)]);
    }
  } catch {}
  return entries;
}

export function readTrips(account?: string): SavedTrip[] {
  const data = account ? [] : stored<unknown>('tidefolk-trips', []);
  const trips = new Map<string, SavedTrip>();
  for (const trip of Array.isArray(data) ? data : []) if (validTrip(trip)) trips.set(trip.id, trip);
  for (const [id, trip] of localRecords(tripStoragePrefix(account))) if (validTrip(trip) && id === trip.id) trips.set(id, trip);
  return [...trips.values()].sort((a, b) => (b.savedAt ?? '').localeCompare(a.savedAt ?? ''));
}

export const tripStoragePrefix = (account?: string) =>
  account ? 'tidefolk-account:' + account + ':trip:' : 'tidefolk-trip-record:';
export function persistTrip(trip: SavedTrip, account?: string) {
  try { localStorage.setItem(tripStoragePrefix(account) + trip.id, JSON.stringify(trip)); } catch {}
}

function validTrip(value: unknown): value is SavedTrip {
  if (!value || typeof value !== 'object') return false;
  const trip = value as SavedTrip;
  return typeof trip.id === 'string' && typeof trip.title === 'string' &&
    (trip.savedAt === undefined || typeof trip.savedAt === 'string') &&
    Array.isArray(trip.stops) && trip.stops.length > 0 && trip.stops.every(validStop);
}

export const tripConversationsKey = 'tidefolk-trip-conversations';
const conversationPrefix = (account?: string) =>
  account ? 'tidefolk-account:' + account + ':conversation:' : 'tidefolk-conversation-record:';
export function persistConversation(key: string, session: TripSession, account?: string) {
  try {
    localStorage.setItem(conversationPrefix(account) + key, JSON.stringify(hasTripConversation(key, session) ? session : null));
  } catch {}
}
export function hasTripConversation(key: string, session: TripSession) {
  return session.route.length > 0 ||
    ((session.tripId || key.startsWith('trip:')) && (session.messages.length > 0 || !!session.draft.trim()));
}

export function readTripConversations(account?: string): Record<string, TripSession> {
  const legacy = account ? {} : stored<Record<string, TripSession>>(tripConversationsKey, {});
  const data = { ...legacy, ...Object.fromEntries(localRecords(conversationPrefix(account))) } as Record<string, TripSession>;
  return Object.fromEntries(Object.entries(data).filter(([key, value]) =>
    value && Array.isArray(value.route) && value.route.every(validStop) &&
    Array.isArray(value.messages) && value.messages.every((m) =>
      m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string',
    ) && typeof value.draft === 'string' && hasTripConversation(key, value),
  ));
}

function validStop(s: Stop) {
  return s && spots.some((b) => b.id === s.id) && validDate(s.date) &&
    (s.endDate == null || validDate(s.endDate)) &&
    (s.sessionDate == null || validDate(s.sessionDate)) &&
    typeof s.reason === 'string' && typeof s.window === 'string';
}

function validDate(date: unknown) {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date));
}

const displayDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', timeZone: 'UTC',
});
export const dateLabel = (date: string) => displayDate.format(new Date(date + 'T12:00Z'));

export function tripTitle(stops: Stop[]) {
  const route = stops.map((stop) => spots.find((s) => s.id === stop.id)!);
  if (new Set(route.map((s) => s.region)).size === 1) return route[0].region + ' trip';
  if (new Set(route.map((s) => s.country)).size === 1) return route[0].country + ' trip';
  const first = route[0].country, last = route.at(-1)!.country;
  return first === last ? 'Coastal trip' : first + ' to ' + last + ' trip';
}

export function tripDates(stops: Stop[]) {
  const start = stops.map((s) => s.date).sort()[0];
  const end = stops.map((s) => s.endDate ?? s.date).sort().at(-1)!;
  const year = start.slice(0, 4), endYear = end.slice(0, 4);
  if (start === end) return dateLabel(start) + ' ' + year;
  return dateLabel(start) + (year === endYear ? '' : ' ' + year) +
    ' – ' + dateLabel(end) + ' ' + endYear;
}

export function isPast(stops: Stop[], now = new Date().toISOString()) {
  return stops.every((s) => (s.endDate ?? s.date) <
    localDate(now, spots.find((b) => b.id === s.id)!.timezone));
}
