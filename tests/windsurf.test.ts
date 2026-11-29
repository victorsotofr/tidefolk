import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planner } from '../server/planner.ts';
import { assessHour, defaults } from '../src/engine.ts';
import { spots } from '../src/catalogue.ts';
import { typo } from '../src/fuzzy.ts';
import type { ForecastHour, ForecastSnapshot } from '../src/types.ts';

const byId = (id: string) => spots.find((s) => s.id === id)!;
const opts = { toolCallId: 't', messages: [] };
const hour = (time: string, wind: number, windDirection: number): ForecastHour => ({
  time, daylight: true, wind, gust: wind + 5, windDirection, waveHeight: 0.4, swellHeight: 0.3,
  swellPeriod: 4, swellDirection: 120, secondaryHeight: null, secondaryPeriod: null, secondaryDirection: null,
});

test('search tolerates small typos', () => {
  assert.ok(typo('gruissan', 'gruissant'));
  assert.ok(typo('carnon-plage, mauguio', 'carnnon'));
  assert.equal(typo('biarritz', 'gruissant'), false);
});

test('the French Mediterranean has windsurf coverage', () => {
  for (const id of ['gruissan-etang', 'la-franqui', 'carnon', 'pointe-rouge', 'almanarre'])
    assert.ok(byId(id).activities.includes('windsurf'), id);
});

test('offshore Tramontane is sailable on a lagoon but not at an open beach', () => {
  const h = hour('2026-11-30T10:00:00Z', 18, 315);
  assert.ok(assessHour(h, byId('gruissan-etang'), defaults.freeride));
  assert.equal(assessHour({ ...h, windDirection: 330 }, byId('carnon'), defaults.freeride), null);
});

test('findBreaks geocodes unknown places to the nearest windsurf spots', async () => {
  const lagoon = byId('gruissan-etang');
  const pl = planner(undefined, defaults.freeride, 'now', [], '', async () => undefined, Date.now(),
    undefined, {}, async () => ({ name: 'Uncatalogued launch', lat: lagoon.lat, lon: lagoon.lon }));
  const out = await pl.tools.findBreaks.execute!({ query: 'Uncatalogued launch' }, opts);
  assert.ok(!Array.isArray(out) && 'nearest' in out);
  assert.equal(out.nearest[0].id, 'gruissan-etang');
  assert.ok(out.nearest.every((s) => s.activities.includes('windsurf')));
});

test('scanDays covers the whole horizon, with weekdays', async () => {
  const now = Date.parse('2026-11-28T08:00Z');
  const data: ForecastSnapshot = {
    schemaVersion: 1, spotId: 'gruissan-etang', fetchedAt: '2026-11-28T07:00Z', kind: 'live',
    source: { weather: '', marine: '', attribution: '' }, coverage: { seaLevel: null },
    hours: [hour('2026-12-09T10:00:00Z', 6, 315), hour('2026-12-10T10:00:00Z', 18, 315), hour('2026-12-10T11:00:00Z', 19, 315)],
  };
  const pl = planner(byId('gruissan-etang'), defaults.freeride, 'now', [], '', async () => data, now);
  const out = await pl.tools.scanDays.execute!({ scope: 'spot' }, opts);
  assert.ok('breaks' in out);
  const b = out.breaks[0];
  assert.ok('sessions' in b && b.sessions[0].date === 'Thu 2026-12-10');
  assert.ok(b.daily.some((d) => d.startsWith('Wed 2026-12-09') && d.includes('6 kn')));
});
