import { normalise,providerUrls } from '../src/adapters.ts';
import type { ForecastBundle, Spot } from '../src/types.ts';
export async function collectForecasts(catalogue:Spot[],previous:ForecastBundle|null,fetcher:typeof fetch=fetch,pause:(ms:number)=>Promise<void>=(ms)=>new Promise(r=>setTimeout(r,ms)),now=()=>new Date().toISOString()):Promise<ForecastBundle> {
  const snapshots:ForecastBundle['snapshots']=[],failures:ForecastBundle['failures']=[];
  async function fetchProvider(url:string) {
    for(let attempt=0;attempt<2;attempt++) {
      try {
        const res=await fetcher(url,{signal:AbortSignal.timeout(20000)});
        if(!res.ok) { if(attempt===0&&res.status>=500) { await pause(1500);continue; } throw new Error(`Provider HTTP ${res.status}`); } return await res.json();
      } catch(error) { if(attempt===0&&(error instanceof TypeError || (error instanceof DOMException && error.name==='TimeoutError'))) { await pause(1500);continue; } throw error; }
    }
    throw new Error('Provider unavailable');
  }
  for(const spot of catalogue) {
    try {const urls=providerUrls(spot,process.env.OPEN_METEO_API_KEY),weather=await fetchProvider(urls.weather),marine=spot.inland?{}:await fetchProvider(urls.marine);snapshots.push(normalise(spot,weather,marine,now()));}
    catch(error) {const old=previous?.snapshots.find(s=>s.spotId===spot.id&&s.kind==='live');if(old)snapshots.push(old);failures.push({spotId:spot.id,message:error instanceof Error?error.message:'Provider failure'});}
    await pause(250);
  }
  return {schemaVersion:1,generatedAt:now(),snapshots,failures};
}
