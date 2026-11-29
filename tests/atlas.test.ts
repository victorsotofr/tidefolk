import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, inSector, localDate, presetRange, swellWindowGeometry } from '../src/engine.ts';
test('Friday evening in California and Saturday in Bali produce spot-local plans across the date line', () => {
  const instant = '2026-11-28T05:00:00Z';
  const california = localDate(instant, 'America/Los_Angeles'),
    bali = localDate(instant, 'Asia/Makassar');
  assert.equal(addDays(california, 1), '2026-11-28');
  assert.equal(addDays(bali, 1), '2026-11-29');
  assert.deepEqual(presetRange('weekend', california), {
    start: '2026-11-28',
    end: '2026-11-29',
  });
  assert.deepEqual(presetRange('weekend', bali), {
    start: '2026-11-28',
    end: '2026-11-29',
  });
});

import { conditions } from '../src/conditions.ts';
import { spots } from '../src/catalogue.ts';
import { defaults } from '../src/engine.ts';
import type { ForecastSnapshot, ForecastHour } from '../src/types.ts';
test('the label identifies the limiting reading, local time, and selected threshold', () => {
  const time = '2026-11-28T08:00:00.000Z',
    now = Date.parse(time);
  const hour: ForecastHour = {
    time,
    daylight: true,
    wind: 7,
    gust: 10,
    windDirection: 110,
    waveHeight: 2.7,
    swellHeight: 2.2,
    swellDirection: 290,
    swellPeriod: 12,
    secondaryHeight: null,
    secondaryDirection: null,
    secondaryPeriod: null,
  };
  const snapshot: ForecastSnapshot = {
    schemaVersion: 1,
    kind: 'live',
    spotId: 'biarritz',
    hours: [hour],
    fetchedAt: time,
    source: { weather: 'fixture', marine: 'fixture', attribution: 'fixture' },
    coverage: {},
  };
  const spot = spots.find((s) => s.id === 'biarritz')!;
  const reading = conditions(spot, defaults.mellow, 'now', snapshot, now);
  assert.equal(reading.label, '2.7 m waves');
  assert.match(reading.reason, /1.2 m above the 1.5 m maximum/);
  assert.equal(reading.localForecastTime, '2026-11-28 09:00');
  assert.equal(
    conditions(
      spot,
      defaults.mellow,
      'now',
      { ...snapshot, hours: [{ ...hour, daylight: false }] },
      now,
    ).label,
    'After dark',
  );
});

test('the mapped swell window uses the center of the accepted bearings across north', () => {
  assert.deepEqual(swellWindowGeometry([315, 45]), { start: 315, span: 90, center: 0 });
  assert.equal(inSector(0, [275, 360]), true);
  assert.equal(inSector(90, [315, 45]), false);
});

test('forecast presets work on hourly grids in fractional-offset timezones', () => {
  const india = { ...spots[1], timezone: 'Asia/Kolkata' };
  const forecast = {
    schemaVersion: 1 as const, spotId: india.id, fetchedAt: '2026-10-02T04:00:00Z', kind: 'live' as const,
    source: { weather: '', marine: '', attribution: '' }, coverage: {},
    hours: [
      { time: '2026-10-02T03:30:00Z', daylight: true, wind: 6, gust: 8, windDirection: 120,
        waveHeight: 1, swellHeight: 0.9, swellPeriod: 12, swellDirection: 300,
        secondaryHeight: null, secondaryPeriod: null, secondaryDirection: null },
      { time: '2026-10-03T04:00:00Z', daylight: true, wind: 6, gust: 8, windDirection: 120,
        waveHeight: 1, swellHeight: 0.9, swellPeriod: 12, swellDirection: 300,
        secondaryHeight: null, secondaryPeriod: null, secondaryDirection: null },
    ],
  };
  const now = Date.parse(forecast.fetchedAt);
  assert.equal(conditions(india, defaults.surf, 'now', forecast, now).localForecastTime, '2026-10-02 09:00');
  assert.equal(conditions(india, defaults.surf, 'tomorrow', forecast, now).localForecastTime, '2026-10-03 09:30');
  assert.equal(conditions(india, defaults.surf, 'now', forecast, now + 3600000).hour, undefined);
  if (conditions(india, defaults.surf, 'now', forecast, now).judgement === undefined) assert.fail('Expected a daylight rating');
  const dark = { ...forecast, hours: forecast.hours.map((h) => ({ ...h, daylight: false })) };
  assert.equal(conditions(india, defaults.surf, 'now', dark, now).judgement, undefined);
  assert.equal(conditions(india, defaults.surf, 'now', forecast, now, null).judgement, undefined);
});

test('shared catalogue routes expose spot links and only the two public lists', async () => {
  const { GET } = await import('../api/catalogue.ts');
  const call = (path: string) => GET(new Request('https://tidefolk.test/api/catalogue' + path));
  const search = await call('?q=Taghazout&activity=surf').json();
  assert.ok(search.spots.some((spot: { path: string }) => spot.path === '/?spot=osm-node-6447811159'));
  const index = await call('').json();
  assert.deepEqual(index.publicLists.map(({ id }: { id: string }) => id), ['wsl-championship-tour', 'pwa-world-tour']);
  assert.equal(call('?list=saved').status, 404);
  assert.equal(call('?id=pin-surf:30.00000:20.00000').status, 404);
  assert.equal(call('?q=Berlin&id=tamri').status, 400);
});
