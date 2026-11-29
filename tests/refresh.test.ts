import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collectForecasts } from '../scripts/refresh-core.ts';
import { spots } from '../src/catalogue.ts';
import type { ForecastBundle, ForecastSnapshot } from '../src/types.ts';
const old:ForecastSnapshot={schemaVersion:1,spotId:'figari',fetchedAt:'2026-10-20T00:00Z',kind:'live',source:{weather:'old',marine:'old',attribution:'test'},coverage:{},hours:[]};
const previous:ForecastBundle={schemaVersion:1,generatedAt:old.fetchedAt,snapshots:[old],failures:[]};
const noPause=async()=>{};
test('provider failures retain exact original live timestamps and no demo fallback',async()=>{
 const b=await collectForecasts(spots.slice(0,2),previous,async()=>{throw new TypeError('network unavailable');},noPause,()=> '2026-10-22T12:00Z');assert.equal(b.failures.length,2);assert.deepEqual(b.snapshots,[old]);assert.equal(b.snapshots[0].fetchedAt,old.fetchedAt);
 const demo=await collectForecasts([spots[0]],{...previous,snapshots:[{...old,kind:'demo'}]},async()=>new Response('{}',{status:429}),noPause);assert.equal(demo.snapshots.length,0);
});
test('quota errors are not retried, transient errors have bounded retries',async()=>{
 let calls=0;await collectForecasts([spots[0]],null,async()=>{calls++;return new Response('{}',{status:429});},noPause);assert.equal(calls,1);
 calls=0;await collectForecasts([spots[0]],null,async()=>{calls++;return new Response('{}',{status:503});},noPause);assert.equal(calls,2);
});
test('live refresh sets source and fresh timestamp only after both providers validate',async()=>{
 const weather={hourly:{time:[1000],wind_speed_10m:[20],wind_gusts_10m:[23],wind_direction_10m:[300],is_day:[1]},hourly_units:{wind_speed_10m:'kn',wind_gusts_10m:'kn'}};
 const marine={hourly:{time:[1000],wave_height:[1],swell_wave_height:[.8],swell_wave_period:[10],swell_wave_direction:[220]},hourly_units:{wave_height:'m',swell_wave_height:'m',swell_wave_period:'s'}};
 const b=await collectForecasts([spots[0]],previous,async input=>Response.json(String(input).includes('marine-api')?marine:weather),noPause,()=> '2026-10-22T12:00Z');assert.equal(b.failures.length,0);assert.equal(b.snapshots[0].kind,'live');assert.equal(b.snapshots[0].fetchedAt,'2026-10-22T12:00Z');assert.equal(b.snapshots[0].hours[0].wind,20);
});

test('a provider timeout retries once, and inland spots avoid the marine provider', async () => {
 const weather={hourly:{time:[1000],wind_speed_10m:[20],wind_gusts_10m:[23],wind_direction_10m:[300],is_day:[1]},hourly_units:{wind_speed_10m:'kn',wind_gusts_10m:'kn'}};
 let calls=0;
 const b=await collectForecasts([{ ...spots[0], inland: true }],null,async input=>{
   assert.ok(!String(input).includes('marine-api'));
   if (++calls===1) throw new DOMException('timeout', 'TimeoutError');
   return Response.json(weather);
 },noPause,()=> '2026-10-22T12:00Z');
 assert.equal(calls,2);
 assert.equal(b.failures.length,0);
 assert.equal(b.snapshots[0].hours[0].wind,20);
 assert.equal(b.snapshots[0].hours[0].waterTemperature,null);
});

test('fallback keeps the newest live forecast when a shared copy trails local memory', async () => {
 const { latestLiveForecast } = await import('../server/forecast.ts');
 const newer={...old,fetchedAt:'2026-10-20T03:00Z'};
 const mismatched={...newer,spotId:'another-spot',fetchedAt:'2026-10-20T05:00Z'};
 const demo={...newer,kind:'demo' as const,fetchedAt:'2026-10-20T06:00Z'};
 assert.equal(latestLiveForecast(old.spotId,newer,old,mismatched,demo),newer);
});

test('commercial forecast calls use dedicated hosts without serializing credentials', async () => {
  const { providerUrls, normalise } = await import('../src/adapters.ts');
  const secret = 'fixture-commercial-key';
  const spot = { ...spots[0], inland: true };
  const { weather, marine } = providerUrls(spot, secret);
  assert.equal(new URL(weather).hostname, 'customer-api.open-meteo.com');
  assert.equal(new URL(marine).hostname, 'customer-marine-api.open-meteo.com');
  assert.equal(new URL(marine).searchParams.get('apikey'), secret);
  const snapshot = normalise(spot, {
    hourly: { time: [1000], wind_speed_10m: [20], wind_gusts_10m: [23] },
    hourly_units: { wind_speed_10m: 'kn', wind_gusts_10m: 'kn' },
  }, {});
  assert.ok(!JSON.stringify(snapshot).includes(secret));
  assert.equal(new URL(snapshot.source.weather).searchParams.has('apikey'), false);
});
