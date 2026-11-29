import { useEffect, useRef, useState } from 'react';
import { addDays, defaults, forecastTimezone, freshness, localDate, localTime, windowsFor } from './engine';
import { localRecords, stored } from './savedTrips';
import type { ActiveStyle, ForecastSnapshot, SessionWindow, Spot } from './types';

const preferencesKey = 'tidefolk-spot-alerts';
const deliveredKey = 'tidefolk-spot-alert-delivery';
const preferencePrefix = 'tidefolk-alert-pref:';
const deliveryPrefix = 'tidefolk-alert-sent:';
const interval = 15 * 60 * 1000;
const horizon = 7;

type Preferences = Record<string, ActiveStyle>;
type AlertWindow = { start: string; date: string; label: string };
export type AlertStatus = AlertWindow | 'unavailable';
export type DevicePermission = NotificationPermission | 'unavailable';

export function readPreferences(): Preferences {
  const preferences = { ...stored<Record<string, unknown>>(preferencesKey, {}), ...Object.fromEntries(localRecords(preferencePrefix)) };
  return Object.fromEntries(Object.entries(preferences).filter(
    ([, style]) => style === 'surf' || style === 'freeride' || style === 'wave',
  )) as Preferences;
}

function devicePermission(): DevicePermission {
  return globalThis.Notification?.permission ?? 'unavailable';
}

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

async function sendNotification(spot: Spot, window: AlertWindow, active: () => boolean) {
  if (!active()) return false;
  const link = new URL(import.meta.env.BASE_URL, location.origin);
  link.searchParams.set('spot', spot.id);
  link.searchParams.set('at', window.start);
  const options = { body: window.label, tag: ['tidefolk', spot.id, window.date].join(':'), data: { url: link.href } };
  const title = spot.name + ' · Session ahead';
  let timeout: ReturnType<typeof globalThis.setTimeout> | undefined;
  try {
    const registration = await Promise.race([
      navigator.serviceWorker.register(import.meta.env.BASE_URL + 'notifications.js').then(() => navigator.serviceWorker.ready),
      new Promise<never>((_, reject) => { timeout = globalThis.setTimeout(() => reject(new Error('Notification worker timed out')), 5000); }),
    ]);
    if (!active()) return false;
    await registration.showNotification(title, options);
  } catch {
    if (!active()) return false;
    const notification = new Notification(title, options);
    notification.onclick = () => {
      globalThis.focus();
      location.assign(link.href);
      notification.close();
    };
  } finally {
    globalThis.clearTimeout(timeout);
  }
  return true;
}

export function useSpotAlerts(bookmarks: Spot[], style: ActiveStyle, account?: {
  id: string;
  preferences: Preferences;
  set: (spot: Spot, style?: ActiveStyle) => Promise<boolean>;
}) {
  const [localPreferences, setPreferences] = useState(readPreferences);
  const preferences = account?.preferences ?? localPreferences;
  const accountId = account?.id;
  const currentPreferences = useRef<Preferences | null>(preferences);
  const silenced = useRef(new Set<string>());
  currentPreferences.current = preferences;
  useEffect(() => {
    currentPreferences.current = preferences;
    for (const id of silenced.current) if (!preferences[id]) silenced.current.delete(id);
    return () => { currentPreferences.current = null; };
  }, [preferences]);
  const [statuses, setStatuses] = useState<Record<string, AlertStatus | null>>({});
  const [permission, setPermission] = useState(devicePermission);
  const notifying = useRef(new Set<string>());
  const currentStatuses = useRef(statuses);
  currentStatuses.current = statuses;

  async function requestPermission() {
    if (devicePermission() === 'default') {
      try { await Notification.requestPermission(); } catch {}
    }
    setPermission(devicePermission());
  }

  function update(id: string, choice?: ActiveStyle) {
    try {
      localStorage.setItem(preferencePrefix + id, JSON.stringify(choice ?? null));
      setPreferences(readPreferences());
    } catch {
      setPreferences(({ [id]: removed, ...rest }) => choice ? { ...rest, [id]: choice } : rest);
    }
    setStatuses((all) => {
      const { [id]: removed, ...rest } = all;
      return rest;
    });
  }

  async function stopWatching(id: string, save: () => Promise<boolean>) {
    if (silenced.current.has(id)) return;
    silenced.current.add(id);
    try {
      if (await save()) return;
    } catch {}
    silenced.current.delete(id);
  }

  function toggle(spot: Spot) {
    if (preferences[spot.id]) {
      if (account) void stopWatching(spot.id, () => account.set(spot));
      else update(spot.id);
    } else {
      const choice = spot.activities.includes(defaults[style].activity) ? style
        : spot.activities.includes('surf') ? 'surf' : 'freeride';
      if (account) void account.set(spot, choice);
      else update(spot.id, choice);
      void requestPermission();
    }
  }

  useEffect(() => {
    if (accountId) return;
    function sync(event: StorageEvent) {
      if (event.key === null || event.key === preferencesKey || event.key.startsWith(preferencePrefix)) setPreferences(readPreferences());
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [accountId]);

  useEffect(() => {
    const controller = new AbortController();
    const watched = bookmarks.filter((spot) => preferences[spot.id]);
    if (!watched.length) return;
    let lastCheck = 0;
    let running = false;
    async function check() {
      const now = Date.now();
      if (running || now - lastCheck < interval) return;
      lastCheck = now;
      running = true;
      const results: Record<string, AlertStatus | null> = {};
      for (let i = 0; i < watched.length && !controller.signal.aborted; i += 4) {
        await Promise.all(watched.slice(i, i + 4).map(async (spot) => {
          try {
            const response = await fetch('/api/forecast?' + new URLSearchParams({ id: spot.id }), { signal: controller.signal });
            const data: ForecastSnapshot | null = response.ok ? await response.json() : null;
            results[spot.id] = data?.spotId === spot.id && Number.isFinite(Date.parse(data.fetchedAt)) && freshness(data, now) === 'fresh'
              ? nextAlertWindow(spot, preferences[spot.id], data, now) ?? null : 'unavailable';
          } catch {
            results[spot.id] = 'unavailable';
          }
        }));
      }
      if (!controller.signal.aborted) setStatuses(results);
      running = false;
    }
    function refresh() {
      setPermission(devicePermission());
      void check();
    }
    refresh();
    const timer = window.setInterval(refresh, interval);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [bookmarks, preferences]);

  useEffect(() => {
    if (permission !== 'granted') return;
    for (const spot of bookmarks) {
      const upcoming = statuses[spot.id];
      const style = preferences[spot.id];
      if (!style || !upcoming || upcoming === 'unavailable' || Date.parse(upcoming.start) < Date.now() ||
        silenced.current.has(spot.id)) continue;
      const legacyKey = spot.id + ':' + style;
      const key = (accountId ? accountId + ':' : '') + legacyKey + ':' + upcoming.date;
      if (notifying.current.has(key)) continue;
      notifying.current.add(key);
      const deliver = async () => {
        const previous = stored<Record<string, string>>(deliveredKey, {});
        if (stored(deliveryPrefix + key, '') === upcoming.date ||
          (!accountId && (previous[key] === upcoming.date || previous[legacyKey] === upcoming.date))) return;
        const active = () => {
          const latest = currentStatuses.current[spot.id];
          return !silenced.current.has(spot.id) && latest && latest !== 'unavailable' && latest.start === upcoming.start &&
            Date.parse(latest.start) >= Date.now() && currentPreferences.current !== null &&
            (accountId ? currentPreferences.current : readPreferences())[spot.id] === style && devicePermission() === 'granted';
        };
        if (!await sendNotification(spot, upcoming, () => !!active())) return;
        const cutoff = addDays(new Date().toISOString().slice(0, 10), -2);
        try {
          localStorage.setItem(deliveryPrefix + key, JSON.stringify(upcoming.date));
          for (const [id, date] of localRecords(deliveryPrefix)) {
            if (typeof date === 'string' && date < cutoff) localStorage.removeItem(deliveryPrefix + id);
          }
        } catch {}
      };
      const operation = navigator.locks ? navigator.locks.request('tidefolk-spot-alert:' + key, deliver) : deliver();
      void operation.catch(() => {}).finally(() => notifying.current.delete(key));
    }
  }, [accountId, bookmarks, preferences, permission, statuses]);

  return { preferences, statuses, permission, requestPermission, toggle, stopWatching, clear: (id: string) => update(id) };
}
