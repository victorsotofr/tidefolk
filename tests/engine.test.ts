import { test } from 'node:test';
import assert from 'node:assert/strict';
import { angularDistance,assessHour,defaults,freshness,inSector,localDate,localTime,presetRange,profileValid,tripValue,windowsFor } from '../src/engine.ts';
import { normalise,validateBundle } from '../src/adapters.ts';
import { spots } from '../src/catalogue.ts';
import type { ForecastHour,ForecastSnapshot } from '../src/types.ts';
const spot=spots[1],windspot=spots[0];
const hour:ForecastHour={time:'2026-10-24T09:00:00Z',daylight:true,wind:5,gust:8,windDirection:120,waveHeight:1,swellHeight:.8,swellPeriod:12,swellDirection:300,secondaryHeight:null,secondaryPeriod:null,secondaryDirection:null};
function snapshot(hours:ForecastHour[]):ForecastSnapshot{return {schemaVersion:1,spotId:spot.id,fetchedAt:'2026-10-23T00:00Z',kind:'live',source:{weather:'test',marine:'test',attribution:'test'},coverage:{},hours};}
const range={start:'2026-10-24',end:'2026-10-24'},now=Date.parse('2026-10-24T08:00Z');
test('directions wrap at north',()=>{assert.equal(angularDistance(350,10),20);assert.equal(inSector(355,[330,30]),true);assert.equal(inSector(100,[330,30]),false);});
test('Moroccan local forecasts follow the September 2026 return to GMT', () => {
  const zone = 'Africa/Casablanca';
  assert.equal(localTime('2026-09-20T00:00:00Z', zone), '01:00');
  assert.equal(localTime('2026-09-20T01:00:00Z', zone), '01:00');
  assert.equal(localDate('2026-11-28T23:00:00Z', zone), '2026-11-28');
});
test('surf and windsurf have separate limits',()=>{assert.ok(assessHour(hour,spot,defaults.mellow));assert.equal(assessHour(hour,spot,defaults.powerful),null);assert.equal(assessHour(hour,spot,defaults.freeride),null);assert.ok(assessHour({...hour,wind:18,gust:22,windDirection:315},windspot,defaults.freeride));});
test('windsurf excludes offshore and excessive gust spread',()=>{assert.equal(assessHour({...hour,wind:18,gust:20,windDirection:50},windspot,defaults.freeride),null);assert.equal(assessHour({...hour,wind:18,gust:34,windDirection:315},windspot,defaults.freeride),null);});
test('missing/night data cannot earn surf recommendations',()=>{for(const change of [{waveHeight:null},{daylight:false},{daylight:null},{wind:null},{swellDirection:null},{gust:null}])assert.equal(assessHour({...hour,...change},spot,defaults.mellow),null);});
test('freeride does not mistake offshore height for sheltered bay chop',()=>{assert.ok(assessHour({...hour,wind:18,gust:22,windDirection:315,waveHeight:null,swellPeriod:null},windspot,defaults.freeride));});
test('groups only consecutive daylight hours, omits past/single hours',()=>{const s=snapshot([hour,{...hour,time:'2026-10-24T10:00Z'},{...hour,time:'2026-10-24T12:00Z'}]);const windows=windowsFor(s,spot,defaults.mellow,range,now);assert.equal(windows.length,1);assert.equal(windows[0].hours.length,2);assert.equal(windows[0].end,'2026-10-24T11:00:00.000Z');assert.equal(windowsFor(s,spot,defaults.mellow,range,Date.parse('2026-10-25T00:00Z')).length,0);assert.ok(tripValue(windows)>0);});
test('dates respect local zones and next Monday/weekend',()=>{assert.equal(localDate('2026-10-24T23:00Z','Asia/Makassar'),'2026-10-25');assert.deepEqual(presetRange('next-week','2026-10-22'),{start:'2026-10-26',end:'2026-11-01'});assert.deepEqual(presetRange('weekend','2026-10-25'),{start:'2026-10-24',end:'2026-10-25'});});
test('freshness is independent of snapshot generation and never hides demo',()=>{assert.equal(freshness(snapshot([hour]),now),'stale');assert.equal(freshness({...snapshot([hour]),kind:'demo'},now),'demo');});
test('invalid local storage profiles are rejected',()=>{assert.ok(profileValid(defaults.mellow));assert.equal(profileValid({...defaults.mellow,windMax:NaN}),false);assert.equal(profileValid({...defaults.mellow,style:'freeride'}),false);});
test('adapters join timestamps, convert units and retain variable-specific missing coverage',()=>{
 const s=normalise(spot,{hourly:{time:[1000,4600],wind_speed_10m:[18.52,0],wind_gusts_10m:[22.224,0],wind_direction_10m:[360,20],is_day:[1,0]},hourly_units:{wind_speed_10m:'km/h',wind_gusts_10m:'km/h'}},{hourly:{time:[4600,8200],wave_height:[1,null],swell_wave_height:[.8,null],swell_wave_period:[12,null],swell_wave_direction:[300,null],sea_level_height_msl:[-1.25,null]},hourly_units:{wave_height:'m',swell_wave_height:'m',swell_wave_period:'s',sea_level_height_msl:'m'}});
 assert.equal(s.hours.length,3);assert.ok(Math.abs(s.hours[0].wind!-10)<.001);assert.equal(s.hours[0].waveHeight,null);assert.equal(s.hours[1].wind,0);assert.equal(s.hours[2].wind,null);assert.equal(s.coverage.secondaryHeight,null);assert.equal(s.hours[0].windDirection,0);
 assert.equal(s.hours[0].seaLevel,null);assert.equal(s.hours[1].seaLevel,-1.25);assert.equal(s.coverage.seaLevel?.start,s.hours[1].time);
});
test('unknown provider units and corrupted snapshots fail closed',()=>{assert.throws(()=>normalise(spot,{hourly:{time:[1000]},hourly_units:{}},{hourly:{time:[1000]}}));assert.throws(()=>validateBundle({schemaVersion:2}));assert.throws(()=>validateBundle({schemaVersion:1,generatedAt:hour.time,failures:[],snapshots:[snapshot([{...hour,wind:NaN}])]}));});
test('beyond available horizons has no fabricated windows',()=>{assert.deepEqual(windowsFor(snapshot([hour]),spot,defaults.mellow,{start:'2026-11-10',end:'2026-11-20'},now),[]);});
test('sheltered Figari is not ranked as a wave sailing spot',()=>{assert.equal(assessHour({...hour,wind:20,gust:23,windDirection:315,waveHeight:1.5,swellDirection:230},windspot,defaults.wave),null);});
test('local-date windows split at DST transitions without inventing hours',()=>{const s=snapshot([{...hour,time:'2026-10-25T08:00Z'},{...hour,time:'2026-10-25T09:00Z'}]);assert.equal(windowsFor(s,spot,defaults.mellow,{start:'2026-10-25',end:'2026-10-25'},Date.parse('2026-10-25T07:00Z'))[0].hours.length,2);});

test('normalisation joins temperatures by model time and validates Celsius units', () => {
  const weather = { hourly: { time: [3600, 7200], wind_speed_10m: [6, 6], wind_gusts_10m: [8, 8], temperature_2m: [-1, 2] },
    hourly_units: { wind_speed_10m: 'kn', wind_gusts_10m: 'kn', temperature_2m: '°C' } };
  const marine = { hourly: { time: [7200, 10800], sea_surface_temperature: [14, 15] },
    hourly_units: { sea_surface_temperature: '°C' } };
  const data = normalise(spot, weather, marine);
  assert.deepEqual(data.hours.map((h) => [h.airTemperature, h.waterTemperature]), [[-1, null], [2, 14], [null, 15]]);
  assert.equal(data.coverage.waterTemperature?.start, data.hours[1].time);
  assert.equal(normalise(spot, weather, { ...marine, hourly_units: { sea_surface_temperature: '°F' } }).hours[1].waterTemperature, null);
});

test('the tide trend stays unknown across a skipped observation', async () => {
  const { tideTrend } = await import('../src/tide.ts');
  const h = { ...hour, time: '2026-10-24T09:00:00Z', seaLevel: 1 };
  const before = { ...h, time: '2026-10-24T07:00:00Z', seaLevel: 0 };
  const after = { ...h, time: '2026-10-24T10:00:00Z', seaLevel: 2 };
  assert.equal(tideTrend([before, h, after], h.time), 'Modelled sea level');
  assert.equal(tideTrend([{ ...before, time: '2026-10-24T08:00:00Z' }, h, after], h.time), 'Rising');
});
