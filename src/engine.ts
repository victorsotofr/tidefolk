import type { Activity, DateRange, ForecastHour, ForecastSnapshot, RidingPreferences, SessionWindow, Spot, Style } from './types.ts';
export const defaults: Record<Style, RidingPreferences> = {
  surf: { activity:'surf', style:'surf', waveMin:0.3, waveMax:10, windMin:0, windMax:20, minPeriod:6 },
  mellow: { activity:'surf', style:'mellow', waveMin:0.5, waveMax:1.5, windMin:0, windMax:12, minPeriod:8 },
  powerful: { activity:'surf', style:'powerful', waveMin:1.2, waveMax:3, windMin:0, windMax:15, minPeriod:10 },
  freeride: { activity:'windsurf', style:'freeride', waveMin:0, waveMax:1.5, windMin:14, windMax:25, minPeriod:0 },
  wave: { activity:'windsurf', style:'wave', waveMin:0.8, waveMax:3, windMin:16, windMax:30, minPeriod:8 },
};
export const angularDistance = (a:number,b:number) => Math.abs(((a-b+540)%360)-180);
export function inSector(direction:number, sector:[number,number]) {
  const d=((direction%360)+360)%360;
  if (d === 0 && sector[1] === 360) return true;
  return sector[0]<=sector[1] ? d>=sector[0] && d<=sector[1] : d>=sector[0] || d<=sector[1];
}
export function swellWindowGeometry([start, end]: NonNullable<Spot['swellWindow']>) {
  const span = end < start ? end + 360 - start : end - start;
  return { start, span, center: (start + span / 2) % 360 };
}
export function compassPoint(bearing: number) {
  return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(bearing / 45) % 8];
}
const formatters=new Map<string,Intl.DateTimeFormat>();
// Keep runtimes with older IANA data in sync with tzdb 2026c.
export function forecastTimezone(time: string, zone: string) {
  if ((zone === 'Africa/Casablanca' || zone === 'Africa/El_Aaiun') && Date.parse(time) >= Date.UTC(2026, 8, 20, 1)) {
    return 'UTC';
  }
  return zone;
}
function localFormat(zone:string,date:boolean){const key=zone+(date?'date':'time');let fmt=formatters.get(key);if(!fmt){fmt=date?new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}):new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit'});formatters.set(key,fmt)}return fmt}
export function localDate(time:string,timezone:string){return localFormat(forecastTimezone(time,timezone),true).format(new Date(time))}
export function localTime(time:string,timezone:string){return localFormat(forecastTimezone(time,timezone),false).format(new Date(time))}
export function addDays(date:string,days:number) {
  const d=new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate()+days); return d.toISOString().slice(0,10);
}
export function presetRange(preset:string,today:string):DateRange {
  if(preset==='weekend') { const day=new Date(`${today}T12:00Z`).getUTCDay(); const start=addDays(today,day===0?-1:day===6?0:6-day); return {start,end:addDays(start,1)}; }
  if(preset==='next-week') { const day=new Date(`${today}T12:00Z`).getUTCDay(); const start=addDays(today,day===0?1:8-day); return {start,end:addDays(start,6)}; }
  return {start:today,end:addDays(today,preset==='week'?6:0)};
}
export function assessHour(h:ForecastHour, spot:Spot, p:RidingPreferences) {
  if((p.style==='wave' && spot.breakType==='Sheltered bay') || !spot.activities.includes(p.activity) || h.daylight!==true || h.wind===null || h.gust===null || h.windDirection===null) return null;
  const waveRequired=p.activity==='surf'||p.style==='wave';
  if(waveRequired && (h.waveHeight===null || h.swellHeight===null || h.swellPeriod===null || h.swellDirection===null)) return null;
  if(h.wind<p.windMin || h.wind>p.windMax) return null;
  if(waveRequired && (h.waveHeight!<p.waveMin || h.waveHeight!>p.waveMax || h.swellPeriod!<p.minPeriod || (spot.swellWindow && !inSector(h.swellDirection!,spot.swellWindow)))) return null;
  const angle=spot.facing === undefined ? undefined : angularDistance(h.windDirection,spot.facing);
  const offshore=angle !== undefined && angle>=135, onshore=angle !== undefined && angle<=45;
  const warnings:string[]=[];
  // Conservative default, not a safety certification. Enclosed lagoons have a downwind shore.
  if(p.activity==='windsurf' && offshore && !/lagoon|lake/i.test(spot.breakType)) return null;
  if(h.gust>p.windMax+8 || h.gust-h.wind>12) return null;
  if(h.gust-h.wind>6) warnings.push('Gusty: check equipment and conditions on site');
  if(spot.validation==='provisional') warnings.push('Local exposure rules are provisional');
  if(angle === undefined) warnings.push('Wind direction relative to shore is unknown');
  if(waveRequired && !spot.swellWindow) warnings.push(p.activity==='surf' && spot.surfReference
    ? 'Local surf guide preferences are advisory'
    : 'Preferred swell directions are unknown');
  if(waveRequired) warnings.push('Tide and breaking-wave shape are not scored');
  let score=65;
  const reasons=[`${h.wind.toFixed(0)} kn wind fits this profile`];
  if(waveRequired) {
    reasons.push(`${h.waveHeight!.toFixed(1)} m total wave forecast in range`,`${h.swellPeriod!.toFixed(0)} s swell` + (spot.swellWindow ? ' from an exposed direction' : ' period'));
    score+=Math.min(12,Math.max(0,h.swellPeriod!-p.minPeriod)*2);
    if(angle !== undefined && p.activity==='surf') { score+=offshore?15:onshore?-15:5; reasons.push(offshore?'Offshore wind relative to the reference coast':onshore?'Onshore wind may add texture':'Cross-shore wind relative to the reference coast'); }
    else if(angle !== undefined) { score+=!onshore?12:0; reasons.push(onshore?'Onshore wind: local wave riding needs assessment':'Cross-shore component favoured for wave sailing'); }
  } else {
    // Offshore wave height is not an estimate of water/chop inside a sheltered bay.
    reasons.push('Wind-led match; sheltered-water chop is unknown');
    score+=10;
  }
  if(p.style==='surf') score-=h.wind*0.5;
  score-=Math.max(0,h.gust-h.wind-3)*1.5;
  return {score:Math.round(Math.max(0,Math.min(95,score))),reasons,warnings};
}
export function windowsFor(snapshot:ForecastSnapshot,spot:Spot,p:RidingPreferences,range:DateRange,now=Date.now()):SessionWindow[] {
  const windows:SessionWindow[]=[]; let group:ForecastHour[]=[];
  const flush=()=>{ if(group.length>=2) { const results=group.map(h=>assessHour(h,spot,p)!); windows.push({start:group[0].time,end:new Date(Date.parse(group.at(-1)!.time)+3600000).toISOString(),hours:group,score:Math.round(results.reduce((s,r)=>s+r.score,0)/results.length),reasons:results[Math.floor(results.length/2)].reasons,warnings:[...new Set(results.flatMap(r=>r.warnings))]}); } group=[]; };
  for(const h of [...snapshot.hours].sort((a,b)=>Date.parse(a.time)-Date.parse(b.time))) {
    const day=localDate(h.time,spot.timezone);
    if(Date.parse(h.time)<now || day<range.start || day>range.end || !assessHour(h,spot,p)) { flush(); continue; }
    if(group.length && (Date.parse(h.time)-Date.parse(group.at(-1)!.time)!==3600000 || localDate(group[0].time,spot.timezone)!==day)) flush();
    group.push(h);
  }
  flush(); return windows.sort((a,b)=>b.score-a.score || Date.parse(a.start)-Date.parse(b.start));
}
export function tripValue(windows:SessionWindow[]) { return windows.reduce((sum,w)=>sum+w.hours.length*w.score/100,0); }
export function freshness(snapshot:ForecastSnapshot,now=Date.now()) { return snapshot.kind==='demo'?'demo':now-Date.parse(snapshot.fetchedAt)>=6*3600000?'stale':'fresh'; }
export function leadLabel(start:string,now=Date.now()) { const days=(Date.parse(start)-now)/86400000; return days>7?'Long-range outlook':days>3?'Planning outlook':'Near-term forecast'; }
export function profileValid(p:RidingPreferences):boolean {
  return ['surf','windsurf'].includes(p.activity) && ['surf','mellow','powerful','freeride','wave'].includes(p.style) && defaults[p.style].activity===p.activity && [p.windMin,p.windMax,p.waveMin,p.waveMax,p.minPeriod].every(Number.isFinite) && p.windMin>=0 && p.windMax<=60 && p.windMin<=p.windMax && p.waveMin>=0 && p.waveMax<=10 && p.waveMin<=p.waveMax && p.minPeriod>=0 && p.minPeriod<=25;
}
export function compatibleStyle(activity:Activity):Style { return activity==='surf'?'surf':'freeride'; }
