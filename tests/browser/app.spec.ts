import { test, expect, type Page } from '@playwright/test';
async function find(page: Page, q: string) {
  const field = page.getByRole('combobox', { name: 'Search a spot or place' });
  await field.fill(q);
  await field.press('Enter');
}
test.beforeEach(async ({ page }, testInfo) => {
  if (!/starts with an empty library|leftover starter/.test(testInfo.title)) await page.addInitScript(() => {
    if (localStorage.getItem('tidefolk-fixture-bookmark-added')) return;
    localStorage.setItem('tidefolk-starter-cleanup', '1');
    localStorage.setItem('tidefolk-bookmark:cote-des-basques', 'true');
    localStorage.setItem('tidefolk-map-mode', JSON.stringify('saved'));
    localStorage.setItem('tidefolk-fixture-bookmark-added', 'true');
  });
  await page.route('**/api/chat', (route) => route.continue({
    headers: { ...route.request().headers(), 'x-tidefolk-test-client': 'playwright-' + testInfo.testId },
  }));
  await page.route('https://tiles.openfreemap.org/**', (r) => r.abort());
  await page.route('**/api/tours?**', (route) => {
    const url = new URL(route.request().url());
    const pwa = url.searchParams.get('series') === 'pwa';
    const source = pwa ? 'https://www.pwaworldtour.com/events/2026/' : 'https://www.worldsurfleague.com/events/2026/ct';
    const event = { id: 'test-event', name: pwa ? 'Chile World Cup' : 'Lexus Pipe Masters',
      start: '2026-11-28', end: '2026-11-30', status: pwa ? 'Event window' : 'Upcoming',
      spotId: pwa ? 'matanzas' : 'pipeline', source };
    const tables = [{ name: 'Men', source, rows: [{ rank: 1, name: 'Event Leader', points: 10000 }] }];
    return route.fulfill({ json: url.searchParams.has('event') ? { source, tables } : {
      year: 2026, fetchedAt: '2026-11-29T00:00:00Z', source, events: [event],
      standings: [{ ...tables[0], rows: [{ rank: 1, name: 'Season Leader', points: 35000 }] }],
    } });
  });
  await page.goto('/');
});
test('a new guest starts with an empty library and can discover Hossegor', async ({ page }) => {
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await expect(page.getByText('Keep your favourite breaks here')).toBeVisible();
  await page.getByRole('button', { name: 'Close library' }).click();
  const search = page.getByRole('combobox', { name: 'Search a spot or place' });
  await search.fill('Hossegor');
  const results = page.getByRole('listbox', { name: 'Search results' });
  for (const name of ['La Gravière', 'La Nord', 'La Sud', 'Les Culs Nus']) {
    await expect(results.getByRole('option', { name: new RegExp('^' + name) })).toBeVisible();
  }
  await results.getByRole('option', { name: /^La Gravière/ }).click();
  await expect(page.getByRole('heading', { name: 'La Gravière' })).toBeVisible();
  await page.getByRole('button', { name: 'Save spot', exact: true }).click();
  await page.getByRole('button', { name: 'Close spot' }).click();
  await expect(page.getByRole('button', { name: 'Explore', exact: true })).toHaveAttribute('aria-pressed', 'true');
});
test('a leftover starter bookmark from an earlier build is removed once', async ({ page }) => {
  await page.evaluate(() => {
    localStorage.removeItem('tidefolk-starter-cleanup');
    localStorage.setItem('tidefolk-bookmark:cote-des-basques', 'true');
  });
  await page.reload();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await expect(page.getByText('Keep your favourite breaks here')).toBeVisible();
  await page.getByRole('button', { name: 'Close library' }).click();
  await find(page, 'Côte des Basques');
  await page.getByRole('button', { name: 'Save spot', exact: true }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Library' })).toContainText('Côte des Basques');
});
test('a Google sign-in return opens Account once and its error does not replay on reload', async ({ page }) => {
  await page.goto('/?account=1&error=access_denied');
  await expect(page.getByRole('alert')).toContainText('Google sign-in could not finish');
  await expect(page.getByRole('complementary', { name: 'Library' })).toBeVisible();
  await expect(page).toHaveURL(/\/$/);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Library', exact: true })).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText('Google sign-in could not finish')).toHaveCount(0);
});
test('discover with keyboard and denied location, save and close on the same map', async ({
  page,
}) => {
  await page.evaluate(() =>
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition: (_: unknown, deny: () => void) => deny() },
    }),
  );
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.getByRole('status')).toContainText('Location unavailable');
  await expect(page.locator('.cluster').first()).toBeAttached();
  await page.screenshot({ path: test.info().outputPath('atlas.png') });
  const canvas = await page.locator('.canvas').elementHandle();
  await find(page, 'Biarritz');
  await expect(
    page.getByRole('heading', { name: 'Grande Plage' }),
  ).toBeVisible();
  await expect(page.locator('.metrics')).toContainText('1.2 m');
  await page.getByRole('button', { name: 'Save spot', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.panel')).toHaveCount(0);
  expect(
    await canvas!.evaluate((el) => el === document.querySelector('.canvas')),
  ).toBe(true);
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await expect(page.locator('.rows')).toContainText('Grande Plage');
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test('regional summary, panel and planner use the same local morning', async ({
  page,
}) => {
  await find(page, 'Biarritz');
  await page.getByRole('group', { name: 'Forecast day' }).getByRole('button', { name: 'Tomorrow' }).click();
  await expect(page.locator('.panel')).toContainText('Offshore wind');
  await expect(
    page.locator('.pin').filter({ hasText: 'Grande Plage · Offshore wind' }),
  ).toHaveCount(1);
  await page
    .getByRole('button', { name: 'Would tomorrow morning be better?' })
    .click();
  await expect(page.locator('.planner')).toContainText('Offshore wind · 1.2 m');
  await expect(page.locator('.assistant')).not.toContainText('I will check the forecast tool now.');
  await page.keyboard.press('Escape');
  await find(page, 'Les Cavaliers');
  await expect(page.locator('.panel')).toContainText('Stale forecast');
  await page.keyboard.press('Escape');
  await find(page, 'Côte des Basques');
  await expect(page.locator('.panel')).toContainText('No reading');
});
test('weekend route supports revision and future travel', async ({ page }) => {
  await find(page, 'Biarritz');
  await page
    .getByRole('button', { name: 'Would tomorrow morning be better?' })
    .click();
  await expect(page.locator('.planner')).toContainText('1.2 m');
  await page.getByRole('button', { name: 'Make it a weekend trip' }).click();
  const stops = page.locator('.planner li');
  await expect(stops).toHaveCount(3);
  await expect(
    page.locator('.pin').filter({ hasText: '2 · Côte des Basques' }),
  ).toHaveCount(1);
  const field = page.getByLabel('Ask Tidefolk');
  await expect(page.getByLabel('Send', { exact: true })).toBeEnabled();
  await field.fill('Skip the second stop');
  await field.press('Enter');
  await expect(stops).toHaveCount(2);
  await expect(stops.nth(1)).toContainText('Les Cavaliers');
  await expect(page.getByLabel('Send', { exact: true })).toBeEnabled();
  await field.fill('Make it a trip next month');
  await field.press('Enter');
  await expect(stops.filter({ hasText: 'Forecast pending' })).toHaveCount(3);
});
test('location at an uncovered coast works when WebGL is unavailable', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 50.82, longitude: -0.14 });
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      type: string,
      ...args: unknown[]
    ) {
      return type.startsWith('webgl')
        ? null
        : get.apply(this, [type, ...args] as Parameters<typeof get>);
    } as typeof get;
  });
  await page.reload();
  await page.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.getByRole('complementary', { name: 'Explore breaks' })).toContainText('Your location');
  await page.locator('.rows button').first().click();
  await expect(page.locator('.panel')).toBeVisible();
});
test('interrupted replies can be retried while the forecast stays visible', async ({
  page,
}) => {
  await find(page, 'Biarritz');
  await page.route(
    '**/api/chat',
    (route) =>
      route.fulfill({
        contentType: 'application/x-ndjson',
        body: '{"text":"Checking"}\n',
      }),
    { times: 1 },
  );
  await page
    .getByRole('button', { name: 'Would tomorrow morning be better?' })
    .click();
  await expect(page.getByRole('alert')).toContainText('Reply interrupted');
  await expect(page.locator('.metrics')).toContainText('1.2 m');
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.locator('.planner')).toContainText('1.2 m');
});
test('Figari search shows nearby sailing and opens a readable local wind forecast', async ({
  page,
}) => {
  const search = page.getByLabel('Search a spot or place');
  await search.fill('fi');
  await expect(page.locator('.results')).toContainText('Figari Bay');
  await expect(page.locator('.results')).toContainText('Nearby in Corsica');
  await expect(page.locator('.results')).toContainText('Piantarella');
  await search.press('Enter');
  await page.getByRole('button', { name: 'Wind hourly forecast' }).click();
  const forecast = page.getByRole('region', { name: 'Wind forecast' });
  await expect(forecast.getByRole('img', { name: 'Hourly wind chart' })).toBeVisible();
  await expect(forecast.locator('.forecast-values')).toContainText('Gusts');
  await expect(forecast.locator('.forecast-values')).toContainText('9 kn');
  await page.getByRole('button', { name: 'Next forecast day' }).click();
  expect(
    await page
      .locator('.mapcol')
      .evaluate(
        (el) =>
          el.getBoundingClientRect().width === innerWidth &&
          el.getBoundingClientRect().height === innerHeight,
      ),
  ).toBe(true);
});
test('a trip and draft stay with the conversation that created them', async ({
  page,
}) => {
  await find(page, 'Biarritz');
  const composer = page.getByLabel('Ask Tidefolk');
  await composer.fill('Make it a weekend trip');
  await composer.press('Enter');
  await expect(page.locator('.trip li')).toHaveCount(3);
  await expect(page.getByLabel('Send', { exact: true })).toBeEnabled();
  await composer.fill('What about Sunday?');
  await page.keyboard.press('Escape');
  await find(page, 'Figari');
  await expect(page.locator('.trip')).toHaveCount(0);
  await expect(composer).toHaveValue('');
  await expect(page.locator('.routepin')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await find(page, 'Biarritz');
  await expect(composer).toHaveValue('What about Sunday?');
  await expect(page.locator('.trip li')).toHaveCount(3);
  await page.getByRole('button', { name: 'New conversation' }).click();
  await expect(page.locator('.trip')).toHaveCount(0);
  await expect(composer).toHaveValue('');
});

test('bookmark map and trip library survive reload and reopen the route', async ({ page }) => {
  await find(page, 'Biarritz');
  await page.getByRole('button', { name: 'Save spot', exact: true }).click();
  await page.getByLabel('Ask Tidefolk').fill('Make it a weekend trip');
  await page.getByLabel('Ask Tidefolk').press('Enter');
  await expect(page.locator('.routepin')).toHaveCount(3);
  await page.getByRole('button', { name: 'Save trip', exact: true }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Lists', exact: true })).toHaveAttribute('data-active', 'true');
  await expect(page.locator('.saved-cluster')).toHaveCount(1);
  await expect(page.locator('.cluster:not(.saved-cluster)')).toHaveCount(0);
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Library' }).locator('.library-row').filter({ hasText: 'Grande Plage' })).toBeVisible();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await page.getByRole('region', { name: 'Upcoming' }).getByRole('button', { name: /French Basque coast trip/ }).click();
  await expect(page.locator('.trip li')).toHaveCount(3);
  await expect(page.locator('.routepin')).toHaveCount(3);
  await page.getByLabel('Ask Tidefolk').fill('Skip the second stop');
  await page.getByLabel('Ask Tidefolk').press('Enter');
  await expect(page.locator('.routepin')).toHaveCount(2);
  await page.getByRole('button', { name: 'Update saved trip' }).click();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Upcoming' })).toContainText('2 stops');
});

test('the riding picker drops old wave filters and preserves the current forecast and draft', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('tidefolk-profile', JSON.stringify({
    activity: 'surf', style: 'mellow', waveMin: 2, waveMax: 3, windMin: 0, windMax: 10, minPeriod: 8,
  })));
  await page.reload();
  await find(page, 'Biarritz');
  await page.getByRole('group', { name: 'Forecast day' }).getByRole('button', { name: 'Tomorrow' }).click();
  const composer = page.getByLabel('Ask Tidefolk');
  await composer.fill('Could I go earlier?');
  await page.getByRole('button', { name: /Riding profile: Surf/ }).click();
  await expect(page.getByRole('group', { name: 'Activity', exact: true })).toBeVisible();
  await expect(page.getByLabel('Min wave (m)')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /limits/i })).toHaveCount(0);
  await page.getByRole('button', { name: 'Close riding profile' }).click();
  await expect(composer).toHaveValue('Could I go earlier?');
  await expect(page.getByRole('group', { name: 'Forecast day' }).getByRole('button', { name: 'Tomorrow' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.outlook')).toContainText('Offshore wind');
});

test('trip library opens past routes and starts planning directly in chat', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('tidefolk-trips', JSON.stringify([{
    id: 'past-fixture',
    title: 'Corsica trip',
    stops: [{ id: 'figari', date: '2025-10-10', window: 'Forecast pending', reason: 'Saved for later.' }],
  }])));
  await page.reload();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await page.getByRole('region', { name: 'Past trips' }).getByRole('button', { name: /Corsica trip/ }).click();
  await expect(page.locator('.trip')).toContainText('Past trip');
  await expect(page.locator('.routepin')).toHaveCount(1);
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await page.getByRole('button', { name: 'Plan a trip', exact: true }).click();
  const planner = page.getByRole('complementary', { name: 'Trip planner' });
  const composer = planner.getByLabel('Ask Tidefolk');
  await expect(composer).toBeFocused();
  await composer.fill('Plan a weekend surf trip in Portugal');
  await composer.press('Enter');
  await expect(planner.locator('.trip')).toContainText('Portugal');
  await expect(page.locator('.routepin')).toHaveCount(3);
});

test('tour contains the 2026 Championship Tour stops and Saved retains the bookmark', async ({ page }) => {
  await expect(page.getByRole('button', { name: 'Lists', exact: true })).toHaveAttribute('data-active', 'true');
  await expect(page.locator('.saved-cluster.saved-single')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Côte des Basques', exact: true })).toBeAttached();
  await expect(page).toHaveTitle('tidefolk');
  await page.getByRole('button', { name: 'Lists', exact: true }).click();
  const lists = page.getByRole('complementary', { name: 'Lists' });
  await expect(lists).toBeVisible();
  await expect(page.locator('.saved-cluster.saved-single')).toHaveCount(1);
  await lists.getByRole('button', { name: /WSL Championship Tour/ }).click();
  const rows = page.locator('.index .rows');
  await expect(rows.locator('.row')).toHaveCount(12);
  await expect(rows).toContainText('Banzai Pipeline');
  await expect(rows).toContainText('Supertubos');
  await expect(rows).toContainText('Cloud 9');
  await expect(rows).not.toContainText('Côte des Basques');
  await expect(rows).not.toContainText('Peniche (Baleal)');
  await expect(page.locator('.saved-cluster')).toHaveCount(0);
  await page.getByRole('button', { name: 'Back to lists' }).click();
  await expect(page.getByRole('complementary', { name: 'Lists' })).toContainText('On map');
  await page.getByRole('button', { name: /^Saved Saved in this browser/ }).click();
  await expect(page.getByRole('complementary', { name: 'Saved', exact: true })).toContainText('Côte des Basques');
  await expect(page.locator('.saved-cluster')).toHaveCount(1);
});

test('near me sorts followed spots without changing the active list', async ({ page, context }) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 39.339, longitude: -9.356 });
  await page.getByRole('button', { name: 'Lists', exact: true }).click();
  await page.getByRole('button', { name: /WSL Championship Tour/ }).click();
  const panel = page.getByRole('complementary', { name: 'WSL Championship Tour' });
  await expect(panel.locator('.row').first()).toContainText('Bells Beach');
  await panel.getByRole('button', { name: 'Near me' }).click();
  await expect(panel.locator('.row').first()).toContainText('Supertubos');
  await expect(panel.locator('.following-distance').first()).toBeVisible();
  await panel.locator('.row').first().click();
  await expect(page.getByRole('heading', { name: 'Supertubos' })).toBeVisible();
  await page.getByRole('button', { name: 'Back to list', exact: true }).click();
  await expect(panel.locator('.row').first()).toContainText('Supertubos');
  await panel.getByRole('button', { name: 'Near me' }).click();
  await expect(panel.locator('.row').first()).toContainText('Bells Beach');
  await expect(panel.locator('.following-distance')).toHaveCount(0);
});

test('choosing an hourly forecast updates the wind and swell arrows', async ({ page }) => {
  await find(page, 'Biarritz');
  const wind = page.locator('.spot-directions .direction-axis:has(.direction-wind)');
  const swell = page.locator('.spot-directions .direction-axis:has(.direction-swell)');
  await expect(page.locator('.direction-dial[data-exposure]')).toHaveCount(1);
  await expect(page.locator('.direction-tick')).toHaveText(['N', 'E', 'S', 'W']);
  await expect(page.getByRole('region', { name: 'Map conditions' })).toHaveCount(0);
  await expect(page.locator('.temperature-readings')).toContainText('17 °C');
  await expect(page.locator('.temperature-readings')).toContainText('14 °C');
  await page.getByRole('group', { name: 'Forecast day' }).getByRole('button', { name: 'Tomorrow' }).click();
  await expect(page.locator('.forecast-judgement')).toContainText(/Good|Fair|Poor/);
  await page.getByRole('button', { name: 'Back to now' }).click();
  await expect(wind).toHaveAttribute('data-bearing', '120');
  await expect(swell).toHaveAttribute('data-bearing', '300');
  const swellHasTwoChevrons = await swell.locator('.map-arrow').evaluate((arrow) =>
    [':before', ':after'].every((element) => getComputedStyle(arrow, element).clipPath !== 'none'));
  const windHasShaft = await wind.locator('.map-arrow').evaluate((arrow) =>
    getComputedStyle(arrow).backgroundColor !== 'rgba(0, 0, 0, 0)' &&
    getComputedStyle(arrow, ':before').content === 'none');
  expect(swellHasTwoChevrons && windHasShaft).toBe(true);
  await page.getByRole('button', { name: 'Wind hourly forecast' }).click();
  const forecast = page.getByRole('region', { name: 'Wind forecast' });
  const oldTime = await forecast.getByLabel('Selected local forecast hour').textContent();
  await forecast.getByRole('button', { name: 'Next forecast hour' }).click();
  await expect(forecast.getByLabel('Selected local forecast hour')).not.toHaveText(oldTime!);
  await expect(wind).toHaveAttribute('data-bearing', '135');
  await expect(swell).toHaveAttribute('data-bearing', '288');
  await expect(page.locator('.metrics')).toContainText('135°');
});

test('weekend suggestion renders a dated comparison without creating a route', async ({ page }) => {
  await find(page, 'Guincho');
  const prompts = page.locator('.suggestions button');
  await expect(prompts).toHaveCount(2);
  const [first, second] = await prompts.evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().top));
  expect(Math.abs(first - second)).toBeLessThan(1);
  await page.getByRole('button', { name: 'Best this weekend?' }).click();
  await expect(page.locator('.assistant')).toContainText(/Portugal · Sat .*–Sun /);
  await expect(page.locator('.trip')).toHaveCount(0);
});

test('a catalogue spot link opens on the map without a bookmark', async ({ page }) => {
  await page.goto('/?spot=tamri');
  await expect(page.getByRole('heading', { name: 'Tamri' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save spot', exact: true })).toBeVisible();
});

test('closing a spot cannot take focus back from the next search', async ({ page }) => {
  await find(page, 'Biarritz');
  const search = page.getByRole('combobox', { name: 'Search a spot or place' });
  await page.getByRole('button', { name: 'Close spot' }).evaluate((button) => new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => {
      if (button.isConnected) return;
      observer.disconnect();
      document.querySelector<HTMLInputElement>('input[role=combobox]')!.focus();
      resolve();
    });
    observer.observe(button.closest('main')!, { childList: true, subtree: true });
    (button as HTMLButtonElement).click();
  }));
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  await expect(search).toBeFocused();
  await find(page, 'Tamri');
  await expect(page.getByRole('heading', { name: 'Tamri' })).toBeVisible();
});

test('Côte des Basques tide curve shows local guidance and selects a forecast hour', async ({ page }) => {
  await find(page, 'Cote des Basques');
  await expect(page.getByRole('button', { name: 'Unsave spot', exact: true })).toBeVisible();
  await page.getByRole('button', { name: /^Tide/ }).click();
  const forecast = page.getByRole('region', { name: 'Tide forecast' });
  await expect(forecast.getByRole('img', { name: 'Hourly modelled sea level curve' })).toBeVisible();
  await expect(forecast).toContainText('Aim around low to mid tide');
  await page.getByRole('button', { name: 'Next forecast day' }).click();
  const turningPoint = forecast.getByRole('button', { name: /^(High|Low) tide/ }).first();
  const eventTime = await turningPoint.locator('strong').textContent();
  await turningPoint.click();
  await expect(turningPoint).toHaveAttribute('aria-pressed', 'true');
  await expect(forecast.getByLabel('Selected local forecast hour')).toContainText(eventTime!);
  await page.getByRole('button', { name: 'Unsave spot', exact: true }).click();
  await page.reload();
  await expect(page.locator('.saved-cluster')).toHaveCount(0);
});

test('local pins and the nearby list are available with Saved selected', async ({ page }) => {
  await find(page, 'Biarritz');
  await expect(page.locator('.nearby-pin').filter({ hasText: 'Les Cavaliers' })).toBeAttached();
  // With a spot open, neighbours are unlabelled dots until hovered, so the open spot stays readable.
  const neighbour = page.locator('.nearby-pin.compact-pin').filter({ hasText: 'Les Cavaliers' });
  await expect(neighbour).toBeAttached();
  expect(await neighbour.locator('.pin-name').evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
  await expect(page.locator('.selected-pin')).not.toHaveClass(/compact-pin/);
  await page.getByRole('button', { name: /Nearby breaks/ }).click();
  const list = page.getByRole('list', { name: 'Nearby breaks' });
  await expect(list).toContainText('Côte des Basques');
  await page.getByRole('button', { name: 'Show nearby on map' }).click();
  await expect(page.getByRole('heading', { name: 'Grande Plage' })).toBeVisible();
  await list.getByRole('button', { name: /Les Cavaliers/ }).click();
  await expect(page.getByRole('heading', { name: 'Les Cavaliers' })).toBeVisible();
});

test('the period question shows swell seconds without a session ranking', async ({ page }) => {
  await find(page, 'Cote des Basques');
  await page.getByLabel('Ask Tidefolk').fill("what's the perfect period for this spot?");
  await page.getByLabel('Ask Tidefolk').press('Enter');
  const answer = page.locator('.assistant');
  await expect(answer).toContainText('no verified ideal swell period');
  await expect(answer).toContainText('low to mid tide');
  await expect(answer).not.toContainText('Score');
  const card = answer.getByRole('region', { name: 'Swell at Côte des Basques' });
  await expect(card).toContainText('Unavailable');
  await expect(card.getByRole('link', { name: /Jo Moraïz/ })).toBeVisible();
  await card.getByRole('button', { name: 'Open hourly swell' }).click();
  await expect(page.getByRole('region', { name: 'Swell forecast' })).toBeVisible();
});

test('Waves chart changes the date and hour used for the spot', async ({ page }) => {
  await find(page, 'Guincho');
  await page.getByRole('button', { name: 'Waves hourly forecast' }).click();
  const forecast = page.getByRole('region', { name: 'Waves forecast' });
  await expect(forecast.getByRole('img', { name: 'Hourly waves chart' })).toBeVisible();
  const old = await page.locator('.time-caption').textContent();
  const chart = forecast.getByRole('img', { name: 'Hourly waves chart' });
  const scale = await chart.getAttribute('data-scale');
  await expect(chart).toHaveAttribute('data-reference', '1.5');
  await forecast.getByRole('button', { name: 'Next forecast day' }).click();
  await expect(page.locator('.time-caption')).not.toHaveText(old!);
  await expect(chart).toHaveAttribute('data-scale', scale!);

  await page.getByRole('button', { name: 'Wind hourly forecast' }).click();
  const wind = page.getByRole('img', { name: 'Hourly wind chart' });
  await expect(wind).toHaveAttribute('data-reference', '15');
  const windScale = await wind.getAttribute('data-scale');
  await page.getByRole('button', { name: 'Next forecast day' }).click();
  await expect(wind).toHaveAttribute('data-scale', windScale!);
});

test('a short chat question uses the selected panel and hour', async ({ page }) => {
  await find(page, 'Biarritz');
  await page.getByRole('button', { name: 'Wind hourly forecast' }).click();
  const forecast = page.getByRole('region', { name: 'Wind forecast' });
  await forecast.getByRole('button', { name: 'Next forecast hour' }).click();
  const hour = (await forecast.getByLabel('Selected local forecast hour').innerText()).slice(0, 5);
  await page.getByLabel('Ask Tidefolk').fill('What about this reading?');
  await page.getByLabel('Ask Tidefolk').press('Enter');
  const card = page.getByRole('region', { name: 'Wind at Grande Plage' });
  await expect(card).toContainText('7 kn');
  await expect(card).toContainText(hour + ' local');
  await card.getByRole('button', { name: 'Open hourly wind' }).click();
  await expect(forecast.getByLabel('Selected local forecast hour')).toContainText(hour);
});

test('Explore reveals surrounding catalogue breaks after zooming into a coast', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await find(page, 'Supertubes');
  await page.getByRole('button', { name: 'Close spot' }).click();
  await page.getByRole('button', { name: 'Explore', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Explore', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('complementary', { name: 'Explore breaks' })).toContainText('Seal Point');
});

test('Elafonisi, a mapped surf beach and a personal pin can be saved from anywhere', async ({ page }) => {
  const search = page.getByRole('combobox', { name: 'Search a spot or place' });
  const open = async (query: string) => { await search.fill(query); await search.press('Enter'); };
  await open('Elafonisi');
  await expect(page.getByRole('heading', { name: 'Elafonisi' })).toBeVisible();
  await expect(page.locator('.maparea')).toHaveAttribute('data-globe', 'false');
  await page.getByRole('button', { name: 'Save spot', exact: true }).click();
  await page.getByRole('button', { name: 'Close spot' }).click();
  await open('Borsh Beach');
  await expect(page.getByRole('heading', { name: 'Borsh Beach' })).toBeVisible();
  await expect(page.locator('.metrics')).toContainText('1.2 m');
  await page.getByRole('button', { name: 'Save spot', exact: true }).click();
  await page.getByRole('button', { name: 'Close spot' }).click();
  await open('35.278, 23.530');
  await page.getByRole('button', { name: 'Add a spot', exact: true }).click();
  const editor = page.getByRole('complementary', { name: 'Add a spot' });
  await editor.getByLabel('Spot name').fill('My Crete launch');
  await editor.getByRole('button', { name: 'Save spot', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'My Crete launch' })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  const library = page.getByRole('complementary', { name: 'Library' });
  await expect(library).toContainText('Elafonisi');
  await expect(library).toContainText('Borsh Beach');
  await library.locator('.library-row').filter({ hasText: 'My Crete launch' }).click();
  await expect(page.getByRole('heading', { name: 'My Crete launch' })).toBeVisible();
});

test('Lists opens beside its trigger and Explore includes the browsable spot list', async ({ page }) => {
  const lists = page.getByRole('button', { name: 'Lists', exact: true });
  await lists.click();
  const panel = page.getByRole('complementary', { name: 'Lists', exact: true });
  await expect(panel.getByRole('button', { name: /WSL Championship Tour/ })).toBeVisible();
  const [menu, trigger] = await Promise.all([panel.boundingBox(), lists.boundingBox()]);
  expect(menu!.x).toBeLessThanOrEqual(trigger!.x);
  expect(menu!.y + menu!.height).toBeLessThan(trigger!.y);
  await page.getByRole('button', { name: 'Explore', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Explore breaks' }).getByRole('button', { name: /Grande Plage/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Browse breaks' })).toHaveCount(0);
});

test('opening a spot keeps search, Explore and Lists anchored', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name === 'mobile', 'The mobile forecast is a bottom sheet.');
  for (const width of [1470, 900]) {
    await page.setViewportSize({ width, height: 830 });
    const search = page.getByRole('combobox', { name: 'Search a spot or place' });
    const actions = page.getByRole('group', { name: 'Map layer' });
    const before = await Promise.all([search.boundingBox(), actions.boundingBox()]);
    await find(page, 'Carnon');
    const panel = page.getByRole('complementary', { name: 'Spot details' });
    await expect(panel.getByRole('heading', { name: 'Carnon' })).toBeVisible();
    expect(await Promise.all([search.boundingBox(), actions.boundingBox()])).toEqual(before);
    const panelBounds = (await panel.boundingBox())!;
    expect(before.every((control) => control && control.x + control.width < panelBounds.x)).toBe(true);
    await panel.getByRole('button', { name: 'Close spot' }).click();
    expect(await Promise.all([search.boundingBox(), actions.boundingBox()])).toEqual(before);
  }
});

test('unstarred trip conversations reopen after reload and new plans have their own thread', async ({ page }) => {
  const library = page.getByRole('button', { name: 'Library', exact: true });
  const plan = page.getByRole('button', { name: 'Plan a trip', exact: true });
  const composer = page.getByLabel('Ask Tidefolk');
  const request = 'Plan a weekend surf trip in Portugal';
  await library.click();
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await plan.click();
  await composer.fill(request);
  await composer.press('Enter');
  await expect(page.locator('.assistant')).toContainText('Your itinerary is on the map.');
  await library.click();
  await plan.click();
  await expect(page.locator('.trip')).toHaveCount(0);
  await page.reload();
  await library.click();
  await page.getByRole('region', { name: 'Drafts' }).getByRole('button', { name: /Portugal trip/ }).click();
  await expect(page.getByRole('complementary', { name: 'Trip planner' })).toBeVisible();
  await expect(page.locator('.thread')).toContainText(request);
  await expect(page.locator('.trip li')).toHaveCount(3);
});

test('Windsurf changes Explore, forecast priority, and the chat activity', async ({ page }) => {
  await page.getByRole('button', { name: /Riding profile: Surf/ }).click();
  await page.getByRole('button', { name: 'Windsurf', exact: true }).click();
  await page.getByRole('button', { name: 'Close riding profile' }).click();
  await page.getByRole('button', { name: 'Explore', exact: true }).click();
  const explore = page.getByRole('complementary', { name: 'Explore breaks' });
  await expect(explore.getByRole('button', { name: /Figari Bay/ })).toBeVisible();
  await expect(explore.getByRole('button', { name: /Grande Plage/ })).toHaveCount(0);
  await explore.getByRole('button', { name: /Guincho/ }).click();
  await expect(page.locator('.metrics button').first()).toHaveAccessibleName('Wind hourly forecast');
  await expect(page.getByRole('button', { name: 'Wind hourly forecast' })).toContainText('Gusts');
  const request = page.waitForRequest((r) => r.url().endsWith('/api/chat') && r.method() === 'POST');
  await page.getByLabel('Ask Tidefolk').fill('Is tomorrow morning better?');
  await page.getByLabel('Ask Tidefolk').press('Enter');
  expect((await request).postDataJSON().profile.activity).toBe('windsurf');
});

test('chat shows an activity signal while the reply is pending', async ({ page }) => {
  await find(page, 'Biarritz');
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/chat', async (route) => {
    await gate;
    await route.fallback();
  }, { times: 1 });
  await page.getByRole('button', { name: 'Would tomorrow morning be better?' }).click();
  try {
    await expect(page.locator('.chat-progress .chat-signal')).toBeVisible();
    await expect(page.locator('.chat-progress')).toContainText('Checking…');
  } finally {
    release();
  }
  await expect(page.locator('.assistant')).toContainText('1.2 m');
});

test('a spot named in the reply opens its forecast and keeps the conversation', async ({ page }) => {
  await find(page, 'Anchor Point');
  const composer = page.getByLabel('Ask Tidefolk');
  await page.route('**/api/chat', (route) => route.fulfill({
    contentType: 'application/x-ndjson',
    body: JSON.stringify({ text: 'Essaie **Cathedral Point** demain matin.' }) + '\n' +
      JSON.stringify({ done: true, spotIds: ['osm-node-9723699628'] }) + '\n',
  }), { times: 1 });
  await composer.fill('Où surfer autour de Taghazout ?');
  await composer.press('Enter');
  await page.locator('.assistant').getByRole('button', { name: 'Cathedral Point', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Cathedral Point' })).toBeVisible();
  await expect(page.locator('.assistant')).toContainText('demain matin');
});

for (const suffix of ['', ' sans résumé']) {
  test(`forecast scan cards open the recommended hour${suffix}`, async ({ page }) => {
    await find(page, 'Anchor Point');
    await page.getByText('Local conditions guide', { exact: true }).click();
    await expect(page.getByRole('region', { name: 'Local conditions' })).toContainText('WNW–NNW');
    await expect(page.locator('.spot-directions .direction-axis')).toHaveCount(2);
    const composer = page.getByLabel('Ask Tidefolk');
    await composer.fill('Où surfer autour de Taghazout dans les 10 prochains jours ?' + suffix);
    await composer.press('Enter');
    const cards = page.getByRole('region', { name: 'Créneaux à regarder' });
    const tamri = cards.getByRole('button', { name: /^Tamri/ });
    await expect(tamri).toContainText('1,8 m');
    await expect(tamri).toContainText('Houle');
    await expect(tamri).toBeInViewport({ ratio: 0.8 });
    const time = (await tamri.locator('.session-card-time strong').innerText()).split('–')[0];
    await tamri.click();
    await expect(page.getByRole('heading', { name: 'Tamri', exact: true })).toBeVisible();
    await expect(page.locator('.time-caption')).toContainText(time);
    await page.getByText('Local conditions guide', { exact: true }).click();
    await expect(page.getByRole('region', { name: 'Local conditions' })).toContainText('E–SE');
    await expect(cards.getByRole('button', { name: /^Anchor Point/ })).toBeVisible();
  });
}

test('saved spot alerts are opt-in and open the forecast window', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { value: 'granted' });
    const registration = { showNotification: async (title: string) => {
      const sent = JSON.parse(localStorage.getItem('test-alert-deliveries') ?? '[]');
      localStorage.setItem('test-alert-deliveries', JSON.stringify([...sent, title]));
    } };
    Object.defineProperty(navigator.serviceWorker, 'register', { value: async () => registration });
    Object.defineProperty(navigator.serviceWorker, 'ready', { value: Promise.resolve(registration) });
  });
  await page.reload();
  await find(page, 'Biarritz');
  await page.getByRole('button', { name: 'Save spot', exact: true }).click();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  const library = page.getByRole('complementary', { name: 'Library' });
  const bell = library.getByRole('button', { name: 'Condition alerts for Grande Plage' });
  await expect(bell).toHaveAttribute('aria-pressed', 'false');
  await bell.click();
  await expect(bell).toHaveAttribute('aria-pressed', 'true');
  const next = library.locator('.library-alert-status button');
  await expect(next).toContainText('local');
  const deliveries = () => page.evaluate(() => JSON.parse(localStorage.getItem('test-alert-deliveries') ?? '[]'));
  await expect.poll(deliveries).toEqual(['Grande Plage · Session ahead']);
  const time = (await next.innerText()).match(/\d{2}:\d{2}/)?.[0];
  await next.click();
  await expect(page.getByRole('heading', { name: 'Grande Plage', exact: true })).toBeVisible();
  await expect(page.locator('.time-caption')).toContainText(time!);
  await page.reload();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await expect(bell).toHaveAttribute('aria-pressed', 'true');
  await expect(next).toContainText('local');
  expect(await deliveries()).toEqual(['Grande Plage · Session ahead']);
  await bell.click();
  await expect(bell).toHaveAttribute('aria-pressed', 'false');
  await expect(next).toHaveCount(0);
});

test('an open regional surtrip request produces a full week on the map', async ({ page }) => {
  await find(page, 'Guincho');
  const composer = page.getByLabel('Ask Tidefolk');
  await composer.fill('can you organize a surtrip around for 1 week when conditions will be good in this region ?');
  await composer.press('Enter');
  await expect(page.getByRole('button', { name: 'Save trip', exact: true })).toBeVisible();
  await expect(page.locator('.assistant')).toContainText('I mapped a trip from');
  await expect(page.locator('.trip-date')).toContainText('–');
  await expect(page.locator('.routepin').first()).toBeAttached();
});

test('PWA list highlights the event and switches from event results to season standings', async ({ page }) => {
  await page.getByRole('button', { name: 'Lists', exact: true }).click();
  await page.getByRole('button', { name: /PWA World Tour/ }).click();
  const list = page.getByRole('complementary', { name: 'PWA World Tour' });
  await expect(list).toContainText('Chile World Cup');
  await expect(list.getByRole('table')).toContainText('Event Leader');
  await list.getByRole('button', { name: 'Season standings' }).click();
  await expect(list.getByRole('table')).toContainText('Season Leader');
  await list.getByRole('button', { name: 'Show on map' }).click();
  await expect(page.locator('.tour-marker')).toHaveText('Event window · Matanzas');
});

test('an interrupted route revision commits nothing and retries from the original route', async ({ page }) => {
  await find(page, 'Biarritz');
  const stops = [{ id: 'cote-des-basques', date: '2026-12-04', window: '08:00–10:00', reason: 'First route' }];
  const revision = [{ id: 'anglet', date: '2026-12-04', window: '10:00–12:00', reason: 'New route' }];
  const encode = (...events: object[]) => events.map((event) => JSON.stringify(event)).join('\n') + '\n';
  const composer = page.getByLabel('Ask Tidefolk');
  const ask = async (q: string) => { await composer.fill(q); await composer.press('Enter'); };
  await page.route('**/api/chat', (route) => route.fulfill({ body: encode({ route: stops }, { text: 'First plan.' }, { done: true }) }), { times: 1 });
  await ask('Plan a trip');
  await expect(page.locator('.trip-stop')).toHaveText('Côte des Basques');

  await page.route('**/api/chat', (route) => route.fulfill({ body: encode({ route: revision }, { text: 'Interrupted' }) }), { times: 1 });
  await ask('Revise the trip');
  await expect(page.getByRole('alert')).toContainText('Reply interrupted');
  await expect(page.locator('.trip-stop')).toHaveText('Côte des Basques');
  await page.reload();
  await find(page, 'Biarritz');
  await expect(page.locator('.trip-stop')).toHaveText('Côte des Basques');
  await page.route('**/api/chat', (route) => {
    expect(route.request().postDataJSON().route).toEqual(stops);
    return route.fulfill({ body: encode({ route: revision }, { text: 'New plan.' }, { done: true }) });
  }, { times: 1 });
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.locator('.trip-stop')).toHaveText('Les Cavaliers');
  await expect(page.locator('.assistant').last()).toHaveText('New plan.');
});

test('retry after reopening a spot keeps the original comparison action', async ({ page }) => {
  await find(page, 'Biarritz');
  await page.route('**/api/chat', (route) => route.fulfill({ body: '{"text":"Interrupted"}\n' }), { times: 1 });
  await page.getByRole('button', { name: 'Best this weekend?' }).click();
  await expect(page.getByRole('alert')).toContainText('Reply interrupted');
  await page.getByRole('button', { name: 'Close spot' }).click();
  await find(page, 'Biarritz');
  await page.route('**/api/chat', (route) => {
    expect(route.request().postDataJSON().action).toBe('compare-weekend');
    return route.fulfill({ body: '{"text":"Comparison ready."}\n{"done":true}\n' });
  }, { times: 1 });
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.locator('.assistant')).toHaveText('Comparison ready.');
});

test('saving routes in two already-open tabs keeps both trips and drafts', async ({ page, context }) => {
  const other = await context.newPage();
  await other.route('https://tiles.openfreemap.org/**', (r) => r.abort());
  await other.goto('/');
  for (const [tab, spot, stopId] of [[page, 'Biarritz', 'cote-des-basques'], [other, 'Guincho', 'guincho']] as const) {
    await find(tab, spot);
    await tab.getByRole('button', { name: 'Save spot', exact: true }).click();
    await tab.route('**/api/chat', (route) => route.fulfill({ body: [
      { route: [{ id: stopId, date: '2026-12-04', window: '08:00–10:00', reason: 'Forecast window' }] },
      { text: 'Trip ready.' }, { done: true },
    ].map((event) => JSON.stringify(event)).join('\n') + '\n' }), { times: 1 });
    await tab.getByLabel('Ask Tidefolk').fill('Plan a trip');
    await tab.getByLabel('Ask Tidefolk').press('Enter');
    await expect(tab.getByRole('button', { name: 'Save trip', exact: true })).toBeVisible();
    await tab.getByRole('button', { name: 'Save trip', exact: true }).click();
  }
  await page.reload();
  const saved = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('tidefolk-trip-record:')));
  const drafts = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('tidefolk-conversation-record:')));
  expect(saved).toHaveLength(2);
  expect(drafts).toHaveLength(2);
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await page.getByRole('button', { name: 'Places', exact: true }).click();
  await expect(page.locator('.library-place')).toHaveCount(3);
  for (const name of ['Grande Plage', 'Côte des Basques', 'Guincho']) {
    await expect(page.locator('.library-place').filter({ hasText: name })).toHaveCount(1);
  }
  await page.getByRole('button', { name: 'Trips', exact: true }).click();
  await expect(page.locator('.library-group .library-row')).toHaveCount(2);
  await other.close();
});

test('an old geolocation callback cannot replace a selected search result', async ({ page }) => {
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'geolocation', { value: {
      getCurrentPosition: (success: PositionCallback) => {
        document.addEventListener('resolve-test-location', () => success({
          coords: { latitude: 50.82, longitude: -0.14 },
        } as GeolocationPosition), { once: true });
      },
    } });
  });
  await page.getByRole('button', { name: 'Use my location' }).click();
  await find(page, 'Biarritz');
  await expect(page.getByRole('heading', { name: 'Grande Plage' })).toBeVisible();
  await page.evaluate(() => document.dispatchEvent(new Event('resolve-test-location')));
  await expect(page.getByRole('heading', { name: 'Grande Plage' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Explore breaks' })).toHaveCount(0);
});

test('an expired alert hour stays unavailable until the user selects a covered hour', async ({ page }) => {
  await page.goto('/?spot=cote-des-basques&at=2030-01-01T13%3A00%3A00.000Z');
  await expect(page.locator('.time-caption')).toContainText('Requested hour unavailable');
  await expect(page.locator('.metrics')).not.toContainText('1.2 m');
  await page.getByRole('button', { name: 'Wind hourly forecast' }).click();
  await expect(page.getByRole('region', { name: 'Wind forecast' })).toContainText('Forecast unavailable for the requested hour');
  await page.getByRole('button', { name: 'Back to now' }).click();
  await expect(page.locator('.metrics')).toContainText('1.2 m');
});

test('disabling a spot alert during worker registration cancels delivery', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Notification, 'permission', { value: 'granted' });
    const waiting = new Promise((resolve) => document.addEventListener('complete-test-registration', () => resolve({}), { once: true }));
    Object.defineProperty(navigator.serviceWorker, 'register', { value: () => {
      document.body.dataset.waitingWorker = 'true';
      return waiting;
    } });
    Object.defineProperty(navigator.serviceWorker, 'ready', { value: Promise.resolve({
      showNotification: async () => { document.body.dataset.sentAlert = 'true'; },
    }) });
  });
  await page.reload();
  await find(page, 'Biarritz');
  await page.getByRole('button', { name: 'Save spot', exact: true }).click();
  const bell = page.getByRole('button', { name: 'Condition alerts for Grande Plage' });
  await bell.click();
  await expect(page.locator('body')).toHaveAttribute('data-waiting-worker', 'true');
  await bell.click();
  await page.evaluate(async () => {
    document.dispatchEvent(new Event('complete-test-registration'));
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  });
  await expect(bell).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('body')).not.toHaveAttribute('data-sent-alert', 'true');
});

test('switching to Library dismisses a pin editor', async ({ page }) => {
  await find(page, '35.278, 23.530');
  await page.getByRole('button', { name: 'Add a spot', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Add a spot' })).toBeVisible();
  await page.getByRole('button', { name: 'Library', exact: true }).click();
  await expect(page.getByRole('complementary', { name: 'Library' })).toBeVisible();
  await expect(page.getByRole('complementary', { name: 'Add a spot' })).toHaveCount(0);
});

test('a failed tour refresh keeps the last successful results', async ({ page }) => {
  await page.clock.install();
  await page.getByRole('button', { name: 'Lists', exact: true }).click();
  await page.getByRole('button', { name: /PWA World Tour/ }).click();
  const board = page.getByRole('complementary', { name: 'PWA World Tour' });
  await expect(board.getByRole('table')).toContainText('Event Leader');
  let requests = 0;
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route('**/api/tours?**', async (route) => {
    if (new URL(route.request().url()).searchParams.has('event')) { requests++; await held; }
    return route.fulfill({ status: 503 });
  });
  try {
    await page.clock.fastForward(5 * 60 * 1000 + 1000);
    await expect.poll(() => requests).toBe(1);
    await page.clock.fastForward(5 * 60 * 1000 + 1000);
    expect(requests).toBe(1);
  } finally { release(); }
  await expect(board.getByRole('table')).toContainText('Event Leader');
});

test('coastal details wait for tiles while the same map keeps displaying the coast', async ({ page }) => {
  const host = 'https://tiles.openfreemap.org';
  let release!: () => void;
  const tilesReady = new Promise<void>((resolve) => { release = resolve; });
  let tileRequests = 0;
  await page.route(host + '/styles/positron', (route) => route.fulfill({ json: {
    version: 8,
    sources: { test: { type: 'vector', maxzoom: 12, tiles: [host + '/test/{z}/{x}/{y}.mvt'] } },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': '#fff' } },
      { id: 'water', type: 'fill', source: 'test', 'source-layer': 'water' },
    ],
  } }));
  await page.route(host + '/test/**', async (route) => {
    tileRequests++;
    await tilesReady;
    // One valid, empty MVT layer named water.
    await route.fulfill({ contentType: 'application/vnd.mapbox-vector-tile',
      body: Buffer.from([26, 12, 10, 5, 119, 97, 116, 101, 114, 40, 128, 32, 120, 2]) });
  });
  const preloaded = page.waitForResponse(host + '/styles/positron');
  await page.reload();
  await preloaded;
  const map = page.getByRole('region', { name: 'Surf atlas map' });
  await expect(map).toHaveAttribute('data-globe', 'true');
  const canvas = await map.locator('.maplibregl-canvas').elementHandle();
  try {
    await find(page, 'Biarritz');
    await expect.poll(() => tileRequests).toBeGreaterThan(0);
    await expect(map).toHaveAttribute('data-globe', 'false');
    await expect(map).toHaveAttribute('data-basemap', 'loading');
    await expect(page.getByRole('heading', { name: 'Grande Plage' })).toBeVisible();
  } finally {
    release();
  }
  await expect(map).toHaveAttribute('data-basemap', 'detailed');
  expect(await canvas!.evaluate((node) => node === document.querySelector('.maplibregl-canvas'))).toBe(true);
  await page.getByRole('button', { name: 'Close spot' }).click();
  await page.getByRole('button', { name: 'Reset globe' }).click();
  await expect(map).toHaveAttribute('data-globe', 'true');
  await expect(map).toHaveAttribute('data-space', 'true');
});
test('the day and hour strip changes the forecast instant without opening a chart', async ({ page }) => {
  await find(page, 'Tamri');
  const days = page.getByRole('group', { name: 'Forecast day' });
  await expect(days.getByRole('button', { name: 'Today' })).toHaveAttribute('aria-pressed', 'true');
  const second = days.getByRole('button').nth(2);
  const dayName = (await second.textContent())!.split(' ')[0];
  await second.click();
  await expect(second).toHaveAttribute('aria-pressed', 'true');
  const hours = page.getByRole('group', { name: 'Forecast hour' });
  await hours.getByRole('button', { name: '15:00 local' }).click();
  await expect(page.locator('.time-caption')).toContainText(dayName + ' ');
  await expect(page.locator('.time-caption')).toContainText('15:00');
  await page.getByRole('button', { name: 'Later hour' }).click();
  await expect(page.locator('.time-caption')).toContainText('16:00');
  await page.getByRole('button', { name: 'Back to now' }).click();
  await expect(page.getByRole('button', { name: 'Back to now' })).toHaveCount(0);
  await expect(days.getByRole('button', { name: 'Today' })).toHaveAttribute('aria-pressed', 'true');
});
