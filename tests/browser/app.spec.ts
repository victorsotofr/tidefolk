import { test,expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { spots } from '../../src/catalogue.ts';
import { localTime } from '../../src/engine.ts';
const example=JSON.parse(readFileSync('public/data/demo.json','utf8'));
// Re-anchor synthetic fixtures in the test, never rewrite published live forecasts.
for(const snapshot of example.snapshots){const spot=spots.find(s=>s.id===snapshot.spotId)!;const oldStart=Date.parse(snapshot.hours[0].time);const anchor=new Date();anchor.setUTCHours(0,0,0,0);for(const h of snapshot.hours){h.time=new Date(anchor.getTime()+Date.parse(h.time)-oldStart).toISOString();const hour=Number(localTime(h.time,spot.timezone).slice(0,2));h.daylight=hour>=7&&hour<18;}snapshot.fetchedAt=anchor.toISOString();}
test.beforeEach(async({page})=>{await page.route('**/data/forecasts.json',route=>route.fulfill({status:404,body:'unavailable'}));await page.route('**/data/demo.json',route=>route.fulfill({json:example}));await page.route('https://tile.openstreetmap.org/**',route=>route.abort());});
test('simple discovery, explicit demo and separate windsurf profiles',async({page})=>{
 await page.goto('/');await expect(page.getByText('Live forecasts aren’t available yet.')).toBeVisible();await page.getByRole('button',{name:'View demo'}).click();await expect(page.getByText('Design preview · synthetic data')).toBeVisible();await expect(page.getByRole('heading',{name:'Grande Plage',exact:true})).toBeVisible();await page.getByRole('button',{name:'Windsurf',exact:true}).click();await expect(page.getByRole('heading',{name:'Figari Bay',exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Grande Plage',exact:true})).toHaveCount(0);await page.getByRole('button',{name:'Preferences',exact:true}).click();await expect(page.getByLabel('Wind min (kn)')).toBeVisible();
});
test('saved spots persist, details dialog and keyboard dismissal work',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'View demo'}).click();await page.getByRole('button',{name:'Save Grande Plage',exact:true}).click();await page.reload();await expect(page.getByRole('button',{name:'Unsave Grande Plage',exact:true})).toBeVisible();await page.getByRole('button',{name:'View demo'}).click();await page.getByRole('button',{name:'Grande Plage',exact:true}).click();await expect(page.getByRole('dialog')).toBeVisible();await expect(page.getByRole('heading',{name:'Actual coverage'})).toBeVisible();await page.keyboard.press('Escape');await expect(page.getByRole('dialog')).toHaveCount(0);
});
test('custom dates beyond coverage never fabricate a window',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'View demo'}).click();await page.getByRole('combobox',{name:'Dates',exact:true}).selectOption('custom');await page.getByLabel('From',{exact:true}).fill('2099-06-01');await page.getByLabel('To',{exact:true}).fill('2099-06-05');await expect(page.getByText('Daily forecast unavailable for these dates').first()).toBeVisible();await expect(page.getByText('0 matching windows')).toBeVisible();
});
test('map failure preserves list, no horizontal overflow on mobile',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'Map view'}).click();await expect(page.getByText('Map unavailable',{exact:true})).toBeVisible();await page.getByRole('button',{name:'List view'}).click();await expect(page.getByRole('heading',{name:'Grande Plage',exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});
test('capture the labelled pilot for visual review',async({page},testInfo)=>{
 await page.goto('/');await page.getByRole('button',{name:'View demo'}).click();await expect(page.getByText('Design preview · synthetic data')).toBeVisible();await page.screenshot({path:testInfo.outputPath('discovery.png'),fullPage:true});
});
