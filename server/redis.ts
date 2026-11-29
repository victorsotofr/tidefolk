import { createClient } from 'redis';

const url = process.env.REDIS_URL;
const client = url ? createClient({
  url, disableOfflineQueue: true,
  socket: { connectTimeout: 2000 },
  commandOptions: { timeout: 1200, rejectInFlight: true },
}) : undefined;

if (client) {
  client.on('error', () => {}); // A disconnected dependency is surfaced by the requesting handler.
  void client.connect().catch(() => {});
}

export const redis = client;

export async function sharedChatCount(address: string, now: number) {
  if (!redis?.isReady) throw new Error('Shared quota unavailable');
  const key = 'tidefolk:chat:' + Math.floor(now / 60000) + ':' + address;
  const [count] = await redis.multi().incr(key).expire(key, 120, 'NX').exec();
  return Number(count);
}
