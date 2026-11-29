import { mkdir,readFile,rename,writeFile } from 'node:fs/promises';
import { curatedSpots as spots } from '../src/catalogue.ts';
import { validateBundle } from '../src/adapters.ts';
import { collectForecasts } from './refresh-core.ts';
import type { ForecastBundle } from '../src/types.ts';
const path='public/data/forecasts.json'; let previous:ForecastBundle|null=null;
try {previous=validateBundle(JSON.parse(await readFile(path,'utf8')));}catch{/* first refresh */}
const bundle=await collectForecasts(spots,previous);
await mkdir('public/data',{recursive:true});await writeFile(`${path}.tmp`,JSON.stringify(validateBundle(bundle)));await rename(`${path}.tmp`,path);
for(const spot of spots){const failed=bundle.failures.find(f=>f.spotId===spot.id);console.log(`${spot.id}: ${failed?failed.message:'refreshed'}`);}
if(bundle.failures.length)process.exitCode=1;
