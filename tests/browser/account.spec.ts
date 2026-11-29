import { expect, test } from '@playwright/test';

const host = 'https://accounts.tidefolk.test';
const fixture = process.env.VITE_SUPABASE_URL === host;
const id = '00000000-0000-0000-0000-000000000001';
const table = (url: URL) => url.pathname.split('/').at(-1);

test.skip(!fixture, 'Run with the account fixture environment');

test('account fixture starts Google OAuth using a PKCE challenge', async ({ page }) => {
  await page.route('https://tiles.openfreemap.org/**', (route) => route.abort());
  await page.route(host + '/**', (route) => route.fulfill({ json: {} }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await page.getByRole('button', { name: 'Account', exact: true }).click();
  const redirect = page.waitForRequest(host + '/auth/v1/authorize?**');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  const url = new URL((await redirect).url());
  expect(url.searchParams.get('provider')).toBe('google');
  expect(url.searchParams.get('code_challenge_method')).toBe('s256');
  expect(url.searchParams.get('code_challenge')).toBeTruthy();
  expect(url.searchParams.get('redirect_to')).toContain('/?account=1');
});

test('account fixture keeps private spots isolated, saves a list and signs out', async ({ page }) => {
  await page.addInitScript(({ id }) => {
    if (localStorage.getItem('tidefolk-fixture-loaded')) return;
    localStorage.setItem('tidefolk-fixture-loaded', '1');
    const expires_at = Math.floor(Date.now() / 1000) + 3600;
    const access_token = [btoa('{"alg":"HS256","typ":"JWT"}'),
      btoa(JSON.stringify({ sub: id, role: 'authenticated', exp: expires_at })), 'z'].join('.');
    localStorage.setItem('sb-accounts-auth-token', JSON.stringify({
      access_token, refresh_token: 'test-refresh', token_type: 'bearer',
      expires_at, expires_in: 3600, user: { id, aud: 'authenticated', user_metadata: {}, app_metadata: {} },
    }));
    localStorage.setItem('tidefolk-favourites', JSON.stringify(['tamri']));
  }, { id });
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { value: 'granted' });
    const waiting = new Promise((resolve) => document.addEventListener('finish-account-alert-worker', resolve, { once: true }));
    Object.defineProperty(navigator.serviceWorker, 'register', { value: () => {
      document.body.dataset.waitingWorker = 'true';
      return waiting;
    } });
    Object.defineProperty(navigator.serviceWorker, 'ready', { value: Promise.resolve({
      showNotification: async () => { document.body.dataset.sentAlert = 'true'; },
    }) });
  });
  let releaseAlertWrite!: () => void;
  const delayedWrite = new Promise<void>((resolve) => { releaseAlertWrite = resolve; });
  const lists: { id: string; name: string; private_list_spots: { spot_id: string }[] }[] = [];
  const saved = [{ spot_id: 'biarritz', alert_style: null as string | null }];
  await page.route('https://tiles.openfreemap.org/**', (route) => route.abort());
  await page.route(host + '/**', async (route) => {
    const req = route.request(), url = new URL(req.url());
    const method = req.method(), name = table(url);
    if (url.pathname.startsWith('/auth/')) return route.fulfill({ status: 204 });
    if (method === 'GET') {
      if (name === 'private_lists') return route.fulfill({ json: lists });
      if (name === 'saved_spots') return route.fulfill({ json: saved });
      return route.fulfill({ json: [] });
    }
    const body = req.postDataJSON();
    if (name === 'private_lists' && method === 'POST') {
      expect(body).toEqual({ user_id: id, name: 'Weekends' });
      lists.push({ id: 'weekends', name: body.name, private_list_spots: [] });
    } else if (name === 'private_list_spots' && method === 'POST') {
      expect(body).toEqual({ user_id: id, list_id: 'weekends', spot_id: 'biarritz' });
      lists[0].private_list_spots.push({ spot_id: body.spot_id });
    } else if (name === 'saved_spots' && method === 'PATCH') {
      expect(url.searchParams.get('user_id')).toBe('eq.' + id);
      expect(url.searchParams.get('spot_id')).toBe('eq.biarritz');
      if (body.alert_style === null) await delayedWrite;
      saved[0].alert_style = body.alert_style;
      return route.fulfill({ json: [{ spot_id: 'biarritz' }] });
    } else throw new Error('Unexpected account write: ' + method + ' ' + name);
    return route.fulfill({ status: 201 });
  });

  await page.goto('/?account=1');
  await expect(page.getByText('Signed in', { exact: true })).toBeVisible();
  await page.getByRole('textbox', { name: 'New list name' }).fill('Weekends');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.getByRole('button', { name: 'Weekends 0 spots' }).click();
  await page.getByLabel('Add a saved spot').selectOption('biarritz');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Weekends 1 spot' })).toBeVisible();
  await page.getByRole('button', { name: 'Places', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Library' })).not.toContainText('Tamri');
  const alert = page.getByRole('button', { name: 'Condition alerts for Grande Plage' });
  await alert.click();
  await expect(alert).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('body')).toHaveAttribute('data-waiting-worker', 'true');
  try {
    const offRequest = page.waitForRequest((req) => req.method() === 'PATCH' && req.url().includes('/saved_spots'));
    await alert.click();
    await offRequest;
    await page.evaluate(async () => {
      document.dispatchEvent(new Event('finish-account-alert-worker'));
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    });
    await expect(page.locator('body')).not.toHaveAttribute('data-sent-alert', 'true');
  } finally {
    releaseAlertWrite();
  }
  await expect(alert).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Account', exact: true }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  await page.getByRole('button', { name: 'Places', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Library' })).toContainText('Tamri');
  await expect(page.getByRole('complementary', { name: 'Library' })).not.toContainText('Grande Plage');
});

async function signedIn(page: import('@playwright/test').Page) {
  await page.addInitScript(({ id }) => {
    const expires_at = Math.floor(Date.now() / 1000) + 3600;
    const access_token = [btoa('{"alg":"HS256","typ":"JWT"}'),
      btoa(JSON.stringify({ sub: id, role: 'authenticated', exp: expires_at })), 'z'].join('.');
    localStorage.setItem('sb-accounts-auth-token', JSON.stringify({
      access_token, refresh_token: 'test-refresh', token_type: 'bearer',
      expires_at, expires_in: 3600, user: { id, aud: 'authenticated', user_metadata: {}, app_metadata: {} },
    }));
  }, { id });
  await page.route('https://tiles.openfreemap.org/**', (route) => route.abort());
}

test('a library load failure clears after a successful reload and a failed retry never reports a save', async ({ page }) => {
  await signedIn(page);
  let available = false;
  await page.route(host + '/**', (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.startsWith('/auth/')) return route.fulfill({ status: 204 });
    if (!available && table(url) === 'saved_spots') return route.fulfill({ status: 400, json: { code: 'PGRST000', message: 'down' } });
    return route.fulfill({ json: table(url) === 'saved_spots' ? [{ spot_id: 'biarritz', alert_style: null }] : [] });
  });
  await page.goto('/?account=1');
  const library = page.getByRole('complementary', { name: 'Library' });
  await expect(library.getByRole('alert')).toHaveText(/Could not load your account library/);
  await library.getByRole('button', { name: 'Retry' }).click();
  await expect(library.getByRole('alert')).toHaveText(/Could not load your account library/);
  await expect(library).not.toContainText('Saved.');
  available = true;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(library.getByRole('button', { name: 'Create', exact: true })).toBeVisible();
  await expect(library.getByRole('alert')).toHaveCount(0);
});

test('leaving a personal spot while its account save is pending does not reopen it', async ({ page }) => {
  await signedIn(page);
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  const saved: { spot_id: string; personal_name: string | null; personal_timezone: string | null; alert_style: null }[] = [];
  await page.route(host + '/**', async (route) => {
    const req = route.request(), url = new URL(req.url());
    if (url.pathname.startsWith('/auth/')) return route.fulfill({ status: 204 });
    if (req.method() === 'POST' && table(url) === 'saved_spots') {
      await held;
      saved.push({ ...req.postDataJSON(), alert_style: null });
      return route.fulfill({ status: 201 });
    }
    return route.fulfill({ json: table(url) === 'saved_spots' ? saved : [] });
  });
  await page.goto('/');
  const field = page.getByRole('combobox', { name: 'Search a spot or place' });
  await field.fill('43.66, -1.44');
  await field.press('Enter');
  await page.getByRole('button', { name: 'Add a spot' }).click();
  await page.getByRole('textbox', { name: 'Spot name' }).fill('Secret reef');
  const write = page.waitForRequest((req) => req.method() === 'POST' && req.url().includes('/saved_spots'));
  await page.getByRole('button', { name: 'Save spot', exact: true }).click();
  await write;
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Add a spot' })).toHaveCount(0);
  release();
  await expect(page.getByRole('complementary', { name: 'Library' })).toContainText('Secret reef');
  await expect(page.getByRole('heading', { name: 'Secret reef' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Library', exact: true })).toHaveAttribute('aria-expanded', 'true');
});

test('returning from Google through the back-forward cache can start sign-in again', async ({ page }) => {
  await page.route('https://tiles.openfreemap.org/**', (route) => route.abort());
  await page.route(host + '/**', (route) => route.fulfill({ json: {} }));
  // Cancel the redirect to Google, leaving the page as a back-forward cache restore would find it.
  await page.addInitScript(() => {
    const api = (window as unknown as { navigation: EventTarget }).navigation;
    api.addEventListener('navigate', (event) => {
      const navigate = event as Event & { destination: { url: string } };
      if (navigate.destination.url.includes('/auth/v1/authorize')) {
        navigate.preventDefault();
        document.body.dataset.leftForGoogle = 'true';
      }
    });
  });
  await page.goto('/?account=1');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-left-for-google', 'true');
  const button = () => page.evaluate(() => {
    const start = [...document.querySelectorAll('aside[aria-label="Library"] button')].find((item) => /Google/.test(item.textContent ?? ''));
    return start ? (start.disabled ? 'disabled:' : 'enabled:') + start.textContent : 'missing';
  });
  await expect.poll(button).toBe('disabled:Opening Google…');
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await expect.poll(button).toBe('enabled:Continue with Google');
});

test('deleting the account asks for confirmation, signs out and forgets account data in this browser', async ({ page }) => {
  await signedIn(page);
  await page.addInitScript(({ id }) => {
    localStorage.setItem('tidefolk-account:' + id + ':trip:t1', '{}');
    localStorage.setItem('tidefolk-bookmark:tamri', 'true');
  }, { id });
  let deleted = false;
  await page.route(host + '/**', (route) => {
    const req = route.request(), url = new URL(req.url());
    if (url.pathname === '/rest/v1/rpc/delete_own_account') {
      expect(req.method()).toBe('POST');
      deleted = true;
      return route.fulfill({ status: 204 });
    }
    if (url.pathname.startsWith('/auth/')) return route.fulfill({ status: 204 });
    return route.fulfill({ json: [] });
  });
  await page.goto('/?account=1');
  await page.getByRole('button', { name: 'Delete account…' }).click();
  const confirm = page.getByRole('group', { name: 'Delete account' });
  await expect(confirm).toContainText('cannot be undone');
  await confirm.getByRole('button', { name: 'Delete account', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
  expect(deleted).toBe(true);
  expect(await page.evaluate((id) => Object.keys(localStorage).filter((key) => key.includes(id)), id)).toEqual([]);
  expect(await page.evaluate(() => localStorage.getItem('tidefolk-bookmark:tamri'))).toBe('true');
});

test('guests see a sign-in action and a locked assistant, signed-in riders can ask', async ({ page }) => {
  await page.route('https://tiles.openfreemap.org/**', (route) => route.abort());
  await page.route(host + '/**', (route) => route.fulfill({ json: [] }));
  await page.goto('/?spot=tamri');
  await expect(page.getByRole('navigation', { name: 'Atlas controls' }).getByRole('button', { name: 'Sign in' })).toBeVisible();
  const assistant = page.getByRole('group', { name: 'Tidefolk assistant' });
  await expect(assistant).toContainText('once you sign in');
  await expect(page.getByRole('textbox', { name: 'Ask Tidefolk' })).toHaveCount(0);
  // The endpoint refuses guests even if the interface is bypassed.
  expect((await page.request.post('/api/chat', { data: { messages: [{ role: 'user', content: 'hi' }] } })).status()).toBe(401);
});

test('a signed-in rider has the assistant and an Account button in the header', async ({ page }) => {
  await signedIn(page);
  await page.route(host + '/**', (route) => new URL(route.request().url()).pathname.startsWith('/auth/')
    ? route.fulfill({ status: 204 }) : route.fulfill({ json: [] }));
  await page.goto('/?spot=tamri');
  await expect(page.getByRole('textbox', { name: 'Ask Tidefolk' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Atlas controls' }).getByRole('button', { name: 'Your account' }).click();
  await expect(page.getByText('Signed in', { exact: true })).toBeVisible();
});
