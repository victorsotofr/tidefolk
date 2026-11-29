import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { makeSignature } from 'better-auth/crypto';
import { localAuth } from '../server/local-auth.ts';
import { fetchLocalAccount } from '../server/local-account.ts';
import { assistantAllowed } from '../server/assistant-access.ts';

test('local Google OAuth protects its callback and keeps libraries isolated by session', async () => {
  const origin = 'http://127.0.0.1:5188';
  process.env.GOOGLE_CLIENT_ID = 'tidefolk-fixture.apps.googleusercontent.com';
  process.env.GOOGLE_CLIENT_SECRET = 'fixture-local-only';
  process.env.TIDEFOLK_AUTH_ORIGIN = origin;
  process.env.TIDEFOLK_LOCAL_DATA_DIR = mkdtempSync(join(tmpdir(), 'tidefolk-account-test-'));
  const post = (path: string, body: unknown, cookie?: string, from = origin) =>
    fetchLocalAccount(new Request(origin + path, {
      method: 'POST', headers: { origin: from, 'content-type': 'application/json', ...(cookie && { cookie }) },
      body: JSON.stringify(body),
    }));
  const get = (path: string, cookie?: string) => fetchLocalAccount(new Request(origin + path, {
    headers: cookie ? { cookie } : {},
  }));
  assert.deepEqual(await (await get('/api/account/session')).json(), { configured: true });
  assert.equal((await get('/api/account/library')).status, 401);
  const redirect = await post('/api/auth/sign-in/social', {
    provider: 'google', callbackURL: '/?account=1', disableRedirect: true,
  });
  assert.equal(redirect.status, 200);
  const target = new URL((await redirect.json()).url);
  assert.equal(target.hostname, 'accounts.google.com');
  assert.equal(target.searchParams.get('redirect_uri'), origin + '/api/auth/callback/google');
  assert.ok(target.searchParams.get('state'));
  assert.ok(redirect.headers.getSetCookie().length);

  const { auth, database } = await localAuth(origin);
  try {
    const context = await auth.$context;
    async function session(email: string) {
      const now = new Date();
      const user = await context.internalAdapter.createUser({
        email, name: 'Rider', emailVerified: true, createdAt: now, updatedAt: now,
      });
      const session = await context.internalAdapter.createSession(user.id, false);
      return context.authCookies.sessionToken.name + '=' +
        encodeURIComponent(session.token + '.' + await makeSignature(session.token, context.secret));
    }
    const a = await session('rider-a@example.test');
    const b = await session('rider-b@example.test');
    // The assistant requires a signed-in session when local accounts are configured.
    assert.equal(await assistantAllowed(new Request(origin + '/api/chat', { method: 'POST' })), false);
    assert.equal(await assistantAllowed(new Request(origin + '/api/chat', { method: 'POST', headers: { cookie: a } })), true);
    const library = '/api/account/library';
    assert.equal((await post(library, { action: 'create-list', name: 'Coast trip' }, a, 'http://bad.test')).status, 403);
    assert.equal((await post(library, { action: 'create-list', name: 'Coast trip' }, a)).status, 200);
    assert.equal((await post(library, { action: 'create-list', name: 'Coast trip' }, a)).status, 409);
    const list = (await (await get(library, a)).json()).lists[0];
    assert.equal(list.name, 'Coast trip');
    assert.deepEqual((await (await get(library, b)).json()).lists, []);
    assert.equal((await post(library, { action: 'rename-list', listId: list.id, name: 'Guessed id' }, b)).status, 409);
    const bookmark = { spot_id: 'tamri', personal_name: null, personal_timezone: null };
    assert.equal((await post(library, { action: 'import', places: [bookmark] }, a)).status, 200);
    assert.equal((await post(library, { action: 'list-spot', listId: list.id, spotId: 'tamri', included: true }, a)).status, 200);
    assert.equal((await (await get(library, a)).json()).lists[0].private_list_spots[0].spot_id, 'tamri');
    assert.equal((await post('/api/auth/sign-out', {}, a)).status, 200);
    assert.equal((await get(library, a)).status, 401);

    // Deleting an account removes its user, sessions and library, and leaves other riders untouched.
    assert.equal((await post('/api/account/delete', {}, b, 'http://bad.test')).status, 403);
    assert.equal((await post(library, { action: 'import', places: [bookmark] }, b)).status, 200);
    const userB = (await (await get('/api/account/session', b)).json()).id;
    const deleted = await post('/api/account/delete', {}, b);
    assert.equal(deleted.status, 200);
    assert.ok(deleted.headers.getSetCookie().some((cookie) => cookie.includes('Max-Age=0')));
    assert.equal((await get(library, b)).status, 401);
    assert.equal(database.prepare('SELECT count(*) AS n FROM local_libraries WHERE user_id = ?').get(userB)?.n, 0);
    assert.equal(database.prepare('SELECT count(*) AS n FROM user WHERE id = ?').get(userB)?.n, 0);
    assert.equal(database.prepare('SELECT count(*) AS n FROM local_libraries').get()?.n, 1);
  } finally { database.close(); }
});
