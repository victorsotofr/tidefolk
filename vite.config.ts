import { defineConfig, loadEnv } from 'vite';
import type { Plugin } from 'vite';
function api(): Plugin {
  return {
    name: 'tidefolk-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const path = req.url?.split('?')[0];
        const account = /^\/api\/(auth|account)\//.test(path ?? '');
        if (!account && path !== '/api/chat' && path !== '/api/catalogue' && path !== '/api/forecast' && path !== '/api/tours') return next();
        try {
          let body = '';
          for await (const chunk of req) {
            body += chunk;
            if (body.length > (account ? 120000 : 24000)) {
              res.statusCode = 413;
              res.end();
              return;
            }
          }
          const mod = await server.ssrLoadModule(account ? '/server/local-account.ts' : path + '.ts');
          const headers = new Headers();
          for (const [name, value] of Object.entries(req.headers)) {
            if (typeof value === 'string') headers.set(name, value);
          }
          if (!headers.has('content-type')) headers.set('content-type', 'application/json');
          const client = req.headers['x-tidefolk-test-client'];
          if (process.env.TIDEFOLK_TEST_PROVIDER === '1' && !process.env.VERCEL && typeof client === 'string')
            headers.set('x-vercel-forwarded-for', client);
          const fetchHandler: (request: Request) => Promise<Response> = account ? mod.fetchLocalAccount : mod.default.fetch;
          const response = await fetchHandler(
            new Request('http://localhost' + req.url, {
              method: req.method,
              body: body || undefined,
              headers,
            }),
          );
          const responseHeaders = Object.fromEntries(response.headers);
          const cookies = response.headers.getSetCookie();
          if (cookies.length) delete responseHeaders['set-cookie'];
          if (cookies.length) res.setHeader('set-cookie', cookies);
          res.writeHead(response.status, responseHeaders);
          const reader = response.body?.getReader();
          if (reader) {
            for (;;) {
              const { done, value } = await reader.read();
              if (done) break;
              res.write(value);
            }
          }
          res.end();
        } catch {
          res.statusCode = 500;
          res.end('Service unavailable');
        }
      });
    },
  };
}
export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ['MISTRAL_', 'OPEN_METEO_', 'REDIS_', 'GOOGLE_', 'TIDEFOLK_AUTH_', 'BETTER_AUTH_', 'VAPID_', 'VITE_SUPABASE_']));
  return {
    base: process.env.BASE_PATH || '/',
    worker: { format: 'es' },
    plugins: [api()],
    server: { port: 5173 },
    build: {
      // MapLibre is a single ~1 MB library that the atlas needs on first paint.
      chunkSizeWarningLimit: 1100,
      rollupOptions: {
        output: {
          // Long-lived vendor chunks stay cached across app releases.
          manualChunks(id: string) {
            if (id.includes('node_modules/maplibre-gl')) return 'maplibre';
            if (id.includes('node_modules/react') || id.includes('node_modules/scheduler')) return 'react';
          },
        },
      },
    },
  };
});
