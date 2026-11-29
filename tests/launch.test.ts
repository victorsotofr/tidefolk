import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearLegacyStarter, consumeLaunchIntent, legacyStarterKey, starterCleanupKey } from '../src/launch.ts';

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

test('the old automatic starter bookmark is removed once and a later save survives', () => {
  const storage = memoryStorage({ [legacyStarterKey]: 'true', 'tidefolk-bookmark:tamri': 'true' });
  assert.equal(clearLegacyStarter(storage), true);
  assert.equal(storage.getItem(legacyStarterKey), null);
  assert.equal(storage.getItem('tidefolk-bookmark:tamri'), 'true');
  storage.setItem(legacyStarterKey, 'true');
  assert.equal(clearLegacyStarter(storage), false);
  assert.equal(storage.getItem(legacyStarterKey), 'true');
});

test('a starter bookmark with an alert choice is treated as the rider’s own save', () => {
  const storage = memoryStorage({ [legacyStarterKey]: 'true', 'tidefolk-alert-pref:cote-des-basques': '"surf"' });
  assert.equal(clearLegacyStarter(storage), false);
  assert.equal(storage.getItem(legacyStarterKey), 'true');
  assert.equal(storage.getItem(starterCleanupKey), '1');
});

test('OAuth return parameters are consumed so a reload cannot replay them', () => {
  const back = consumeLaunchIntent('http://127.0.0.1:5188/?account=1&error=access_denied&spot=tamri');
  assert.deepEqual(back.intent, { account: true, signInError: true });
  assert.equal(back.cleaned, '/?spot=tamri');
  const hash = consumeLaunchIntent('https://tidefolk.test/?account=1&code=abc#error=server_error&error_description=x');
  assert.deepEqual(hash.intent, { account: true, signInError: true });
  assert.equal(hash.cleaned, '/?code=abc');
  const plain = consumeLaunchIntent('http://127.0.0.1:5188/?spot=tamri&at=2026-11-29T10:00Z');
  assert.deepEqual(plain, { intent: { account: false, signInError: false } });
});
