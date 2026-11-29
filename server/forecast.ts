import { getCache } from '@vercel/functions';
import { readFileSync } from 'node:fs';
import { providerUrls, normalise } from '../src/adapters.ts';
import type { Spot, ForecastSnapshot, ForecastBundle } from '../src/types.ts';
import { redis } from './redis.ts';
const cache = process.env.VERCEL ? getCache({ namespace: 'tidefolk-v2' }) : undefined;
const inflight = new Map<string, Promise<ForecastSnapshot | undefined>>();
const memory = new Map<string, ForecastSnapshot>();
const cooldown = new Map<string, number>();
function seed(s: Spot) {
  try {
    return (
      JSON.parse(
        readFileSync('public/data/forecasts.json', 'utf8'),
      ) as ForecastBundle
    ).snapshots.find((f) => f.spotId === s.id);
  } catch {
    return undefined;
  }
}
function fresh(snapshot: ForecastSnapshot | undefined | null, spot: Spot) {
  if (!snapshot || snapshot.kind !== 'live' || !('seaLevel' in snapshot.coverage) ||
    !('airTemperature' in snapshot.coverage) || !('waterTemperature' in snapshot.coverage)) return false;
  const partial = !spot.inland && (!snapshot.coverage.waveHeight || !snapshot.coverage.swellPeriod);
  return Date.now() - Date.parse(snapshot.fetchedAt) < (partial ? 60000 : 21600000);
}
export function latestLiveForecast(spotId: string, ...candidates: (ForecastSnapshot | undefined | null)[]) {
  return candidates.reduce<ForecastSnapshot | undefined>((latest, candidate) =>
    candidate?.spotId === spotId && candidate.kind === 'live' && Number.isFinite(Date.parse(candidate.fetchedAt)) &&
    (!latest || Date.parse(candidate.fetchedAt) > Date.parse(latest.fetchedAt)) ? candidate : latest, undefined);
}
async function load(s: Spot) {
  if (
    process.env.TIDEFOLK_TEST_PROVIDER === '1' &&
    !process.env.VERCEL &&
    process.env.TIDEFOLK_TEST_BUNDLE
  )
    return (
      JSON.parse(
        readFileSync(process.env.TIDEFOLK_TEST_BUNDLE, 'utf8'),
      ) as ForecastBundle
    ).snapshots.find((x) => x.spotId === s.id);
  const local = memory.get(s.id);
  if (fresh(local, s))
    return local;
  const sharedKey = 'tidefolk:forecast:v2:' + s.id;
  const shared = (redis
    ? await redis.get(sharedKey).then((value) => value ? JSON.parse(value) : null).catch(() => null)
    : await cache?.get(s.id).catch(() => null)) as ForecastSnapshot | null | undefined;
  const old = latestLiveForecast(s.id, local, shared) ?? latestLiveForecast(s.id, seed(s));
  if (old) memory.set(s.id, old);
  if (
    fresh(old, s) ||
    Date.now() < (cooldown.get(s.id) ?? 0)
  )
    return old;
  try {
    const urls = providerUrls(s, process.env.OPEN_METEO_API_KEY);
    const fetchProvider = async (u: string, retry = false): Promise<import('../src/adapters.ts').ProviderResponse> => {
      try {
        const r = await fetch(u, { signal: AbortSignal.timeout(6500) });
        if (r.ok) return await r.json();
        if (retry && r.status >= 500) return fetchProvider(u);
      } catch (error) {
        if (retry) return fetchProvider(u);
        throw error;
      }
      throw Error('Forecast provider unavailable');
    };
    const marine = s.inland ? Promise.resolve({}) : fetchProvider(urls.marine, true);
    const [w, m] = await Promise.all([fetchProvider(urls.weather), s.origin ? marine.catch(() => ({})) : marine]);
    const data = normalise(s, w, m);
    cooldown.delete(s.id);
    memory.set(s.id, data);
    if (redis) await redis.set(sharedKey, JSON.stringify(data), { expiration: { type: 'EX', value: 2592000 } }).catch(() => {});
    else await cache?.set(s.id, data, { ttl: 2592000 }).catch(() => {});
    return data;
  } catch {
    cooldown.set(s.id, Date.now() + 60000);
    return old;
  }
}
export function snapshot(s: Spot) {
  let job = inflight.get(s.id);
  if (!job) {
    job = load(s).finally(() => inflight.delete(s.id));
    inflight.set(s.id, job);
  }
  return job;
}
