import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { pushStore, runPushAlerts, type PushMessage, type PushSubscription } from '../server/push.ts';
import type { ForecastSnapshot } from '../src/types.ts';

const now = Date.parse('2026-11-29T08:00:00Z');
const subscription = (name: string): PushSubscription =>
  ({ endpoint: 'https://push.example.test/' + name, keys: { p256dh: 'key', auth: 'auth' } });
const snapshot = (spotId: string, fetchedAt = new Date(now - 600000).toISOString()) =>
  ({ spotId, kind: 'live', fetchedAt, hours: [] }) as unknown as ForecastSnapshot;
const window = { start: '2026-11-30T09:00:00Z', date: '2026-11-30', label: 'Mon 30 Nov · 10:00–12:00 local' };

function setup() {
  const database = new DatabaseSync(':memory:');
  database.exec(`PRAGMA foreign_keys=ON; CREATE TABLE user (id TEXT PRIMARY KEY);
    CREATE TABLE local_libraries (user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE, library TEXT NOT NULL);
    INSERT INTO user VALUES ('a'), ('b');`);
  const library = (alerts: Record<string, string | null>) => JSON.stringify({ places: Object.entries(alerts).map(([spot_id, alert_style]) =>
    ({ spot_id, personal_name: null, personal_timezone: null, alert_style })), lists: [], follows: [], joined: [] });
  database.prepare('INSERT INTO local_libraries VALUES (?, ?)').run('a', library({ tamri: 'surf', biarritz: null }));
  database.prepare('INSERT INTO local_libraries VALUES (?, ?)').run('b', library({ tamri: 'surf' }));
  const push = pushStore(database);
  push.save('a', subscription('a-phone'));
  push.save('a', subscription('a-laptop'));
  return { database, push };
}

test('closed-app alerts reach each device once per spot, style and day and skip stale data', async () => {
  const { database } = setup();
  const sent: [string, PushMessage][] = [];
  const send = async (target: PushSubscription, message: PushMessage) => { sent.push([target.endpoint, message]); };
  assert.equal(await runPushAlerts(database, send, async (spot) => snapshot(spot.id), now, () => window), 1);
  assert.deepEqual(sent.map(([endpoint]) => endpoint).sort(), ['https://push.example.test/a-laptop', 'https://push.example.test/a-phone']);
  assert.equal(sent[0][1].tag, 'tidefolk:tamri:2026-11-30');
  assert.equal(sent[0][1].url, '/?spot=tamri&at=2026-11-30T09%3A00%3A00Z');
  // A second pass, or an overlapping one, finds the delivery already claimed.
  assert.equal(await runPushAlerts(database, send, async (spot) => snapshot(spot.id), now, () => window), 0);
  assert.equal(sent.length, 2);

  const stale = setup();
  assert.equal(await runPushAlerts(stale.database, send, async (spot) => snapshot(spot.id, '2026-11-28T00:00:00Z'), now, () => window), 0);
});

test('an expired subscription is removed and a failed delivery is retried on the next pass', async () => {
  const { database, push } = setup();
  let attempts = 0;
  const failing = async (target: PushSubscription) => {
    attempts++;
    throw Object.assign(new Error('gone'), { statusCode: target.endpoint.endsWith('a-phone') ? 410 : 503 });
  };
  assert.equal(await runPushAlerts(database, failing, async (spot) => snapshot(spot.id), now, () => window), 0);
  assert.equal(attempts, 2);
  assert.equal(push.count('a'), 1);
  const sent: string[] = [];
  assert.equal(await runPushAlerts(database, async (target) => { sent.push(target.endpoint); }, async (spot) => snapshot(spot.id), now, () => window), 1);
  assert.deepEqual(sent, ['https://push.example.test/a-laptop']);
  // Deleting the account removes its devices.
  database.prepare("DELETE FROM user WHERE id = 'a'").run();
  assert.equal(push.count('a'), 0);
});
