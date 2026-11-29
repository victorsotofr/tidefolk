import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { spots } from '../src/catalogue.ts';
import { personalSpot } from '../src/personalSpots.ts';
import { freshness } from '../src/engine.ts';
import { nextAlertWindow } from '../src/alertWindow.ts';
import type { ActiveStyle, ForecastSnapshot, Spot } from '../src/types.ts';

export const pushSubscription = z.object({
  endpoint: z.string().url().max(1000).refine((value) => value.startsWith('https://')),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});
export type PushSubscription = z.infer<typeof pushSubscription>;
export type PushMessage = { title: string; body: string; tag: string; url: string };
/** Resolves on delivery. Rejects with `statusCode` 404 or 410 when the subscription no longer exists. */
export type PushSender = (subscription: PushSubscription, message: PushMessage) => Promise<unknown>;

export function pushConfig() {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return;
  return { publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY, subject: VAPID_SUBJECT || 'https://tidefolk.app' };
}

export function pushStore(database: DatabaseSync) {
  database.exec(`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
      subscription TEXT NOT NULL CHECK(json_valid(subscription))
    );
    CREATE TABLE IF NOT EXISTS push_deliveries (
      user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
      spot_id TEXT NOT NULL,
      style TEXT NOT NULL,
      date TEXT NOT NULL,
      PRIMARY KEY (user_id, spot_id, style, date)
    );
  `);
  return {
    // An endpoint belongs to one browser profile. The latest account to subscribe on it owns it.
    save(userId: string, subscription: PushSubscription) {
      database.prepare(`INSERT INTO push_subscriptions VALUES (?, ?, ?)
        ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, subscription = excluded.subscription`)
        .run(subscription.endpoint, userId, JSON.stringify(subscription));
    },
    remove(userId: string, endpoint: string) {
      database.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND user_id = ?').run(endpoint, userId);
    },
    count(userId: string) {
      return Number(database.prepare('SELECT count(*) AS n FROM push_subscriptions WHERE user_id = ?').get(userId)?.n ?? 0);
    },
  };
}

type Place = { spot_id: string; personal_name: string | null; personal_timezone: string | null; alert_style: ActiveStyle | null };

/** One pass of closed-app alerts. Sends at most one notification per rider, spot, style and local date. */
export async function runPushAlerts(database: DatabaseSync, send: PushSender,
  forecast: (spot: Spot) => Promise<ForecastSnapshot | undefined | null>, now = Date.now(), windowFor = nextAlertWindow) {
  pushStore(database);
  const rows = database.prepare(`SELECT s.user_id, s.endpoint, s.subscription, l.library FROM push_subscriptions s
    JOIN local_libraries l ON l.user_id = s.user_id`).all();
  const riders = new Map<string, { subscriptions: PushSubscription[]; places: Place[] }>();
  for (const row of rows) {
    const userId = String(row.user_id);
    const rider = riders.get(userId) ?? { subscriptions: [], places: (JSON.parse(String(row.library)).places ?? []) as Place[] };
    rider.subscriptions.push(JSON.parse(String(row.subscription)));
    riders.set(userId, rider);
  }
  const forecasts = new Map<string, Promise<ForecastSnapshot | undefined | null>>();
  let sent = 0;
  for (const [userId, rider] of riders) {
    for (const place of rider.places) {
      const style = place.alert_style;
      if (!style) continue;
      const spot = place.personal_name
        ? personalSpot(place.spot_id, place.personal_name, place.personal_timezone ?? undefined)
        : spots.find((entry) => entry.id === place.spot_id);
      if (!spot) continue;
      if (!forecasts.has(spot.id)) forecasts.set(spot.id, forecast(spot).catch(() => undefined));
      const data = await forecasts.get(spot.id);
      // Stale, demo or mismatched data never triggers an alert.
      if (!data || data.spotId !== spot.id || freshness(data, now) !== 'fresh') continue;
      const window = windowFor(spot, style, data, now);
      if (!window || Date.parse(window.start) < now) continue;
      const claimed = database.prepare(`INSERT OR IGNORE INTO push_deliveries VALUES (?, ?, ?, ?)`)
        .run(userId, spot.id, style, window.date).changes > 0;
      if (!claimed) continue;
      const url = new URL('/', 'http://tidefolk.local');
      url.searchParams.set('spot', spot.id);
      url.searchParams.set('at', window.start);
      const message = { title: spot.name + ' · Session ahead', body: window.label,
        tag: ['tidefolk', spot.id, window.date].join(':'), url: url.pathname + url.search };
      let delivered = false;
      for (const subscription of rider.subscriptions) {
        try {
          await send(subscription, message);
          delivered = true;
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            database.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(subscription.endpoint);
          }
        }
      }
      // Release the claim so the next pass retries when no device accepted the message.
      if (delivered) sent++;
      else database.prepare('DELETE FROM push_deliveries WHERE user_id = ? AND spot_id = ? AND style = ? AND date = ?')
        .run(userId, spot.id, style, window.date);
    }
  }
  const cutoff = new Date(now - 3 * 86400000).toISOString().slice(0, 10);
  database.prepare('DELETE FROM push_deliveries WHERE date < ?').run(cutoff);
  return sent;
}
