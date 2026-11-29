import { mkdir,writeFile } from 'node:fs/promises';
import { curatedSpots as spots } from '../src/catalogue.ts';
import { localTime } from '../src/engine.ts';
import type { ForecastBundle, ForecastHour } from '../src/types.ts';
const anchor=new Date(); anchor.setUTCHours(0,0,0,0);
const generatedAt=new Date().toISOString();
const bundle:ForecastBundle={schemaVersion:1,generatedAt,failures:[],snapshots:spots.map((spot,index)=>{
  const hours:ForecastHour[]=Array.from({length:10*24},(_,i)=>{
    const time=new Date(anchor.getTime()+i*3600000).toISOString(),hour=Number(localTime(time,spot.timezone).slice(0,2)),day=Math.floor(i/24);
    const wind=spot.activities.includes('windsurf')?17+Math.sin(i/12)*4:4+Math.sin(i/9+index)*3,waveHeight=spot.id==='figari'?0.4:0.9+Math.sin(day/2+index)*0.35;
    return {time,daylight:hour>=7&&hour<18,wind:Math.round(wind*10)/10,gust:Math.round((wind+3+Math.abs(Math.sin(i))*3)*10)/10,windDirection:(spot.facing+(spot.activities.includes('windsurf')?85:170)+Math.sin(i/18)*15+360)%360,waveHeight,swellHeight:waveHeight*0.85,swellPeriod:11+Math.sin(day)*2,swellDirection:(spot.facing+Math.sin(day)*15+360)%360,secondaryHeight:0.25,secondaryPeriod:8,secondaryDirection:(spot.facing+25)%360};
  });
  return {schemaVersion:1,spotId:spot.id,fetchedAt:generatedAt,kind:'demo',source:{weather:'https://open-meteo.com/',marine:'https://open-meteo.com/en/docs/marine-weather-api',attribution:'Synthetic demonstration — not a weather forecast'},coverage:Object.fromEntries(['wind','gust','windDirection','waveHeight','swellHeight','swellPeriod','swellDirection','secondaryHeight','secondaryPeriod','secondaryDirection'].map(key=>[key,{start:hours[0].time,end:hours.at(-1)!.time}])),hours};
})};
await mkdir('public/data',{recursive:true}); await writeFile('public/data/demo.json',JSON.stringify(bundle));
console.log('Wrote labelled synthetic demonstration data. Live snapshot untouched.');
