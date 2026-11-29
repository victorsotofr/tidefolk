import type { ForecastBundle, ForecastHour, ForecastSnapshot, Spot } from './types.ts';
export interface ProviderResponse { hourly?: { time?: number[]; [key:string]: unknown }; hourly_units?: Record<string,string>; timezone?: string }
const weatherFields=['wind_speed_10m','wind_gusts_10m','wind_direction_10m','is_day','temperature_2m'];
const marineFields=['wave_height','swell_wave_height','swell_wave_period','swell_wave_direction','secondary_swell_wave_height','secondary_swell_wave_period','secondary_swell_wave_direction','sea_level_height_msl','sea_surface_temperature'];
export function providerUrls(spot:Spot, apiKey?: string) {
  const weather=new URL('https://api.open-meteo.com/v1/forecast'),marine=new URL('https://marine-api.open-meteo.com/v1/marine');
  for(const [url,lat,lon,fields] of [[weather,spot.lat,spot.lon,weatherFields],[marine,spot.marineLat,spot.marineLon,marineFields]] as const) {
    url.search=new URLSearchParams({latitude:String(lat),longitude:String(lon),hourly:fields.join(','),timeformat:'unixtime',timezone:'GMT',forecast_days:'16'}).toString();
    if (apiKey) {
      url.hostname = 'customer-' + url.hostname;
      url.searchParams.set('apikey', apiKey);
    }
  }
  if (spot.origin === 'personal') {
    weather.searchParams.set('timezone', 'auto');
    marine.searchParams.set('timezone', 'auto');
  }
  if (spot.origin) marine.searchParams.set('cell_selection', 'sea');
  weather.searchParams.set('wind_speed_unit','kn'); return {weather:weather.toString(),marine:marine.toString()};
}
function times(response:ProviderResponse) {
  const values=response.hourly?.time;
  if(!Array.isArray(values)||!values.length||!values.every(t=>Number.isFinite(t)&&t>0)||new Set(values).size!==values.length) throw new Error('Missing or invalid hourly timestamps');
  return values;
}
function value(response:ProviderResponse,key:string,i:number):number|null {
  const list=response.hourly?.[key],v=Array.isArray(list)?list[i]:null;
  return typeof v==='number'&&Number.isFinite(v)?v:null;
}
function direction(v:number|null) { return v!==null&&v>=0&&v<=360?v%360:null; }
function positive(v:number|null) { return v!==null&&v>=0?v:null; }
export function normalise(spot:Spot,weather:ProviderResponse,marine:ProviderResponse,fetchedAt=new Date().toISOString()):ForecastSnapshot {
  const wt=times(weather),mt=(spot.origin || spot.inland) && !marine.hourly ? [] : times(marine);
  const factor=(unit:string|undefined)=>unit==='kn'?1:unit==='km/h'?1/1.852:unit==='m/s'?1.943844:null;
  const wf=factor(weather.hourly_units?.wind_speed_10m),gf=factor(weather.hourly_units?.wind_gusts_10m);
  if(wf===null||gf===null) throw new Error('Unknown wind units');
  for(const key of ['wave_height','swell_wave_height','secondary_swell_wave_height']) if(marine.hourly?.[key]&&marine.hourly_units?.[key]!=='m') throw new Error(`Unknown height unit: ${key}`);
  for(const key of ['swell_wave_period','secondary_swell_wave_period']) if(marine.hourly?.[key]&&marine.hourly_units?.[key]!=='s') throw new Error(`Unknown period unit: ${key}`);
  const wi=new Map(wt.map((t,i)=>[t,i])),mi=new Map(mt.map((t,i)=>[t,i]));
  const hours:ForecastHour[]=[...new Set([...wt,...mt])].sort((a,b)=>a-b).map(t=>{
    const w=wi.get(t),m=mi.get(t),wv=(k:string)=>w===undefined?null:value(weather,k,w),mv=(k:string)=>m===undefined?null:value(marine,k,m);
    const wind=positive(wv('wind_speed_10m')),gust=positive(wv('wind_gusts_10m')),day=wv('is_day');
    return {time:new Date(t*1000).toISOString(),daylight:day===1?true:day===0?false:null,wind:wind===null?null:wind*wf,gust:gust===null?null:gust*gf,windDirection:direction(wv('wind_direction_10m')),waveHeight:positive(mv('wave_height')),swellHeight:positive(mv('swell_wave_height')),swellPeriod:positive(mv('swell_wave_period')),swellDirection:direction(mv('swell_wave_direction')),secondaryHeight:positive(mv('secondary_swell_wave_height')),secondaryPeriod:positive(mv('secondary_swell_wave_period')),secondaryDirection:direction(mv('secondary_swell_wave_direction')),seaLevel:marine.hourly_units?.sea_level_height_msl==='m'?mv('sea_level_height_msl'):null,
      airTemperature:weather.hourly_units?.temperature_2m==='°C'?wv('temperature_2m'):null,
      waterTemperature:marine.hourly_units?.sea_surface_temperature==='°C'?mv('sea_surface_temperature'):null};
  });
  const coverage:ForecastSnapshot['coverage']={};
  for(const key of ['wind','gust','windDirection','waveHeight','swellHeight','swellPeriod','swellDirection','secondaryHeight','secondaryPeriod','secondaryDirection','seaLevel','airTemperature','waterTemperature'] as const) {
    const present=hours.filter(h=>h[key]!=null); coverage[key]=present.length?{start:present[0].time,end:present.at(-1)!.time}:null;
  }
  return {schemaVersion:1,spotId:spot.id,fetchedAt,kind:'live',timezone:weather.timezone,source:{...providerUrls(spot),attribution:'Open-Meteo • CC BY 4.0'},coverage,hours};
}
export function validateBundle(input:unknown):ForecastBundle {
  if(!input||typeof input!=='object') throw new Error('Forecast data is invalid');
  const b=input as ForecastBundle;
  if(b.schemaVersion!==1||!Number.isFinite(Date.parse(b.generatedAt))||!Array.isArray(b.snapshots)||!Array.isArray(b.failures)) throw new Error('Unsupported forecast format');
  const ids=new Set<string>();
  for(const s of b.snapshots) {
    if(s.schemaVersion!==1||typeof s.spotId!=='string'||ids.has(s.spotId)||!['live','demo'].includes(s.kind)||!Number.isFinite(Date.parse(s.fetchedAt))||!s.coverage||!s.source||typeof s.source.attribution!=='string'||!Array.isArray(s.hours)) throw new Error('Invalid snapshot');
    ids.add(s.spotId); const seen=new Set<string>();
    for(const h of s.hours) {
      if(!Number.isFinite(Date.parse(h.time))||seen.has(h.time)||![true,false,null].includes(h.daylight)) throw new Error('Invalid hourly data'); seen.add(h.time);
      if(h.seaLevel!=null&&!Number.isFinite(h.seaLevel)) throw new Error('Invalid sea level');
      if([h.airTemperature,h.waterTemperature].some(t=>t!=null&&!Number.isFinite(t))) throw new Error('Invalid temperature');
      for(const key of ['wind','gust','windDirection','waveHeight','swellHeight','swellPeriod','swellDirection','secondaryHeight','secondaryPeriod','secondaryDirection'] as const) if(h[key]!==null&&(typeof h[key]!=='number'||!Number.isFinite(h[key])||h[key]!<0)) throw new Error('Invalid value');
    }
  }
  return b;
}
