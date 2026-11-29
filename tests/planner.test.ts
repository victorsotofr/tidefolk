import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planner } from '../server/planner.ts';
import { defaults } from '../src/engine.ts';
import type { ForecastSnapshot } from '../src/types.ts';
import { spots } from '../src/catalogue.ts';

test('Cape Town fortnight spans the coast; a weekend revision keeps the arrival city', async () => {
  const paris = spots.find((s) => s.id === 'biarritz')!;
  const now = Date.parse('2026-11-28T08:00Z'),
    missing = async () => undefined;
  const full = planner(
    paris,
    defaults.mellow,
    'now',
    [],
    'Plan a surf trip in South Africa for two weeks arriving in Cape Town',
    missing,
    now,
  );
  const trip = await full.tools.buildItinerary.execute!(
    { days: 14, period: 'custom', arrivalId: 'muizenberg', scope: 'country' },
    { toolCallId: 'test', messages: [] },
  );
  assert.ok('stops' in trip);
  assert.equal(trip.stops[0].date, '2026-11-28');
  assert.equal(trip.stops.at(-1)!.endDate, '2026-12-11');
  assert.ok(trip.stops.some((s) => s.id === 'supertubes'));
  assert.ok(trip.stops.some((s) => s.id === 'victoria-bay'));
  assert.ok(trip.stops.every((s) => s.window === 'Forecast pending'));
  const revised = planner(
    paris,
    defaults.mellow,
    'now',
    trip.stops,
    'Make it a weekend trip',
    missing,
    now,
  );
  const weekend = await revised.tools.buildItinerary.execute!(
    { period: 'weekend' },
    { toolCallId: 'test', messages: [] },
  );
  assert.ok('stops' in weekend);
  assert.equal(weekend.stops.at(-1)!.endDate, '2026-11-29');
  assert.ok(
    weekend.stops.every(
      (x) => spots.find((s) => s.id === x.id)?.region === 'Cape Peninsula',
    ),
  );
});

test('week-end comparisons rank alternatives without changing the selected limits', async () => {
  const guincho = spots.find((s) => s.id === 'guincho')!;
  const now = Date.parse('2026-11-28T15:00:00Z');
  const time = '2026-11-29T09:00:00.000Z';
  const load = async (s: typeof guincho): Promise<ForecastSnapshot> => ({
    spotId: s.id,
    schemaVersion: 1,
    kind: 'live',
    fetchedAt: new Date(now).toISOString(),
    source: { weather: 'fixture', marine: 'fixture', attribution: 'fixture' },
    coverage: {},
    hours: [9, 10, 11].map((hour) => ({
      time: `2026-11-29T${String(hour).padStart(2, '0')}:00:00.000Z`,
      daylight: true, wind: 6, gust: 8, windDirection: (s.facing + 180) % 360,
      waveHeight: 2.7, swellHeight: 2.2, swellPeriod: 12, swellDirection: s.facing,
      secondaryHeight: null, secondaryPeriod: null, secondaryDirection: null,
    })),
  });
  const { tools } = planner(guincho, defaults.mellow, 'now', [],
    'What are the best conditions during this week-end?', load, now, time);
  const context = { toolCallId: 'test', messages: [] };
  const result = await tools.compareWindows.execute!({}, context);
  assert.ok('period' in result);
  assert.deepEqual(result.period, { start: '2026-11-28', end: '2026-11-29' });
  assert.equal(result.preferences.waveMax, 1.5);
  assert.ok(result.checked.includes('Guincho'));
  assert.ok(result.checked.includes('Praia de Carcavelos'));
  assert.ok(result.checked.length <= 16);
  assert.equal(result.matches.length, 0);
  assert.ok(result.alternatives.some((x) => x.id === 'guincho' && x.date === '2026-11-29' && x.window === '09:00–12:00'));
  const displayed = await tools.readConditions.execute!({ id: guincho.id }, context);
  assert.equal(displayed.hour?.time, time);
});
