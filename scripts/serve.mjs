import { createServer } from 'node:http';
import { isIP } from 'node:net';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import sirv from 'sirv';
import chat from '../api/chat.ts';
import catalogue from '../api/catalogue.ts';
import forecast from '../api/forecast.ts';
import tours from '../api/tours.ts';
import { fetchLocalAccount } from '../server/local-account.ts';
import { localAuth, localOrigin } from '../server/local-auth.ts';
import { pushConfig, runPushAlerts } from '../server/push.ts';
import { snapshot } from '../server/forecast.ts';
import webPush from 'web-push';

const routes = new Map([
  ['/api/chat', chat],
  ['/api/catalogue', catalogue],
  ['/api/forecast', forecast],
  ['/api/tours', tours],
]);
const staticFiles = sirv('dist', {
  etag: true,
  setHeaders(res, path) {
    if (path.startsWith('/assets/')) res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    else if (path === '/' || path === '/index.html') res.setHeader('Cache-Control', 'no-cache');
  },
});
// Fail at startup rather than presenting configured Google sign-in as unavailable.
const authOrigin = localOrigin();
if (authOrigin) {
  try { await localAuth(authOrigin); }
  catch (error) {
    console.error('Local account setup failed:', error instanceof Error ? error.message : error);
    console.error('Install Node 22.18 or newer, or start with: npx --yes --package=node@22 node --env-file-if-exists=.env.local --experimental-strip-types scripts/serve.mjs');
    process.exit(1);
  }
}
// Closed-app alerts for local accounts. Runs only with VAPID keys and Google sign-in configured.
const push = pushConfig();
if (authOrigin && push) {
  webPush.setVapidDetails(push.subject, push.publicKey, push.privateKey);
  const send = (subscription, message) => webPush.sendNotification(subscription,
    JSON.stringify({ ...message, url: new URL(message.url, authOrigin).href }), { TTL: 6 * 3600, urgency: 'normal' });
  let running = false;
  const pass = async () => {
    if (running) return;
    running = true;
    try {
      const { database } = await localAuth(authOrigin);
      const sent = await runPushAlerts(database, send, snapshot);
      if (sent) console.log('Push alerts sent:', sent);
    } catch (error) {
      console.error('Push alert pass failed:', error instanceof Error ? error.message : error);
    } finally { running = false; }
  };
  setTimeout(pass, 60_000).unref();
  setInterval(pass, 15 * 60_000).unref();
}
const trustedHops = Number(process.env.TRUSTED_PROXY_HOPS || 0);
const port = Number(process.env.PORT || 8080);
let draining = false;

const server = createServer(async (req, res) => {
  let url;
  try { url = new URL(req.url ?? '/', 'http://tidefolk.local'); }
  catch {
    res.writeHead(400).end('Invalid request');
    return;
  }
  if (url.pathname === '/healthz' || url.pathname === '/readyz') {
    res.writeHead(url.pathname === '/readyz' && draining ? 503 : 200, { 'Cache-Control': 'no-store' });
    res.end();
    return;
  }
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  const handler = /^\/api\/(auth|account)\//.test(url.pathname)
    ? { fetch: fetchLocalAccount } : routes.get(url.pathname);
  if (!handler) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    staticFiles(req, res, () => res.writeHead(404).end());
    return;
  }

  const abort = new AbortController();
  res.once('close', () => { if (!res.writableFinished) abort.abort(); });
  try {
    const headers = new Headers();
    for (const [key, value] of Object.entries(req.headers)) {
      if (typeof value === 'string') headers.set(key, value);
    }
    // Only a deployment's trusted ingress may supply the documented proxy chain.
    const forwarded = headers.get('x-forwarded-for')?.split(',').map((hop) => hop.trim()) ?? [];
    const proxyClient = trustedHops > 0 ? forwarded.at(-trustedHops) : undefined;
    headers.set('x-vercel-forwarded-for', proxyClient && isIP(proxyClient) ? proxyClient : (req.socket.remoteAddress ?? 'unknown'));
    const body = req.method === 'POST' ? Readable.toWeb(req) : undefined;
    const request = new Request(url, { method: req.method, headers, signal: abort.signal,
      ...(body ? { body, duplex: 'half' } : {}) });
    const response = await handler.fetch(request);
    const responseHeaders = Object.fromEntries(response.headers);
    const cookies = response.headers.getSetCookie();
    if (cookies.length) delete responseHeaders['set-cookie'];
    if (cookies.length) res.setHeader('set-cookie', cookies);
    res.writeHead(response.status, responseHeaders);
    if (response.body && req.method !== 'HEAD') await pipeline(Readable.fromWeb(response.body), res);
    else res.end();
  } catch (err) {
    if (abort.signal.aborted) return;
    console.error('Request failed', url.pathname, err instanceof Error ? err.name + ': ' + err.message : 'unknown');
    if (res.headersSent) res.destroy();
    else res.writeHead(500).end('Service unavailable');
  }
});
server.headersTimeout = 10000;
server.requestTimeout = 20000;
server.listen(port, process.env.HOST || '0.0.0.0');

function stop() {
  if (draining) return;
  draining = true;
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 65000).unref();
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
