// Start the actual Vite/API integration with isolated provider fixtures.
import { createServer } from 'vite';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spots } from '../../src/catalogue.ts';
import { localTime } from '../../src/engine.ts';
const bundle = JSON.parse(readFileSync('public/data/demo.json', 'utf8'));
const base = bundle.snapshots[0],
  now = Date.now(),
  anchor = Math.floor(now / 3600000) * 3600000;
bundle.snapshots = spots.filter((s) => !s.origin || s.id === 'osm-way-285540552' || s.id === 'osm-node-6447811159').map((s) => ({
  ...base,
  spotId: s.id,
  kind: 'live',
  fetchedAt: new Date(now - (s.id === 'anglet' ? 86400000 : 0)).toISOString(),
  hours: Array.from({ length: 240 }, (_, i) => {
    const time = new Date(anchor + i * 3600000).toISOString(),
      hour = Number(localTime(time, s.timezone).slice(0, 2));
    return {
      ...base.hours[0],
      time,
      daylight: hour >= 7 && hour < 20,
      wind: 7,
      gust: 9,
      windDirection: i % 2 ? 135 : 120,
      seaLevel: Math.round(Math.sin(i / 2) * 120) / 100,
      airTemperature: 14,
      waterTemperature: 17,
      waveHeight: s.id === 'tamri' ? 1.8 : 1.2,
      swellHeight: 1,
      swellDirection: (s.surfReference ? 310 : s.facing ?? 270) - (i % 2 ? 12 : 0),
      swellPeriod: s.id === 'cote-des-basques' ? null : 11,
    };
  }),
}));
process.env.TIDEFOLK_TEST_PROVIDER = '1';
process.env.TIDEFOLK_TEST_BUNDLE = join(
  mkdtempSync(join(tmpdir(), 'tidefolk-')),
  'bundle.json',
);
writeFileSync(process.env.TIDEFOLK_TEST_BUNDLE, JSON.stringify(bundle));
process.env.MISTRAL_API_KEY = 'local-test-placeholder';
const fixtureProvider = {
  name: 'mistral-fixture',
  configureServer(server) {
    server.middlewares.use(
      '/test-mistral/chat/completions',
      async (req, res) => {
        let body = '';
        for await (const chunk of req) body += chunk;
        const { messages } = JSON.parse(body),
          last = messages.at(-1);
        let delta, finish;
        if (last.role === 'tool') {
          const data = JSON.parse(last.content);
          const answer = data.needsDestination ? 'Which coast or city are you starting from?' : data.card
            ? data.card.metric === 'Swell'
              ? 'There’s no verified ideal swell period. ' + data.swellGuide.note
              : 'The selected hour at ' + data.spotName + ' shows ' + data.card.value + ' of wind.'
            : data.breaks
              ? 'Anchor Point et Tamri ont des créneaux dans la prévision.'
            : data[0]?.reading
            ? data
                .map(
                  (x) =>
                    x.date +
                    ' · ' +
                    x.reading.label +
                    ' · ' +
                    (x.reading.hour?.waveHeight ?? '—') +
                    ' m',
                )
                .join(' / ')
            : 'Your itinerary is on the map.';
          delta = { role: 'assistant', content: answer };
          finish = data.breaks && messages[1].content.includes('sans résumé') ? 'length' : 'stop';
        } else {
          const q = JSON.stringify(last.content).toLowerCase(),
            trip = /trip|weekend|skip|month/.test(q);
          const system = messages.find((m) => m.role === 'system').content;
          const context = JSON.parse(system.split('App context (use when relevant):\n')[1]);
          const focus = q.includes('period') ? 'Swell' : context.forecastView?.openMetric;
          const scan = q.includes('autour de taghazout');
          delta = {
            role: 'assistant',
            content: 'I will check the forecast tool now.',
            tool_calls: [
              {
                index: 0,
                id: 'test12345',
                type: 'function',
                function: {
                  name: trip ? 'buildItinerary' : scan ? 'scanDays' : focus ? 'readConditions' : 'compareWindows',
                  arguments: JSON.stringify(
                    trip
                      ? {
                          period: q.includes('month')
                            ? 'next month'
                            : 'weekend',
                          ...(q.includes('skip') ? { skip: 2 } : {}),
                        }
                      : scan ? { spotIds: ['osm-node-6447811159', 'tamri'], days: 10 }
                      : focus ? { id: context.spot.id, focus } : {},
                  ),
                },
              },
            ],
          };
          finish = 'tool_calls';
        }
        const packet = {
          id: 'fixture',
          model: 'fixture',
          created: Math.floor(Date.now() / 1000),
          choices: [{ index: 0, delta, finish_reason: finish }],
        };
        res.writeHead(200, { 'Content-Type': 'text/event-stream' });
        res.end('data: ' + JSON.stringify(packet) + '\n\ndata: [DONE]\n\n');
      },
    );
  },
};
const server = await createServer({
  plugins: [fixtureProvider],
  cacheDir: 'node_modules/.vite-playwright',
  server: { host: '127.0.0.1', port: 5179, strictPort: true },
});
await server.listen();
