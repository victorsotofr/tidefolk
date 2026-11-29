# Tidefolk

Tidefolk is a globe-first atlas of surf breaks and windsurf spots. Search by break, town, region or latitude and longitude, inspect the local model forecast, and plan a regional trip from the spot panel. Explore shows mapped spots and lets you save a personal spot at any map location. Sign in through Library → Account for saved places, private lists, and alert preferences on the configured server. The atlas uses MapLibre, Natural Earth coastlines and OpenFreeMap coastal tiles. The opening globe uses locally bundled Natural Earth shaded relief.

## Spot data

The catalogue combines guide-backed spots with a worldwide [OpenStreetMap extract](src/data/osm-spots.json). Data in that extract is © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [Open Database License](https://opendatacommons.org/licenses/odbl/1-0/). Imported entries carry a link to their source object. The extract excludes clear retail and training tags and keeps mapped beaches, launch areas and other sport locations. Kitesurf areas are listed for windsurf when they lie on mapped water or within 3 km of the sea. Pass `--coastline` with [Natural Earth coastline](https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-coastline/) GeoJSON to apply that filter. Local exposure is left unverified for imported and personal spots. The catalogue also includes registered surf and windsurf sites from the French Ministry of Sports under Licence Ouverte 2.0. Refresh that separate source with `python3 scripts/import-data-es.py`. [Data ES](https://www.data.gouv.fr/datasets/data-es-recensement-des-equipements-sportifs-et-lieux-de-pratique-complet-1)

To refresh the extract, run the query below on an Overpass instance, download [Natural Earth Admin 0 Countries](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-countries/) as GeoJSON, then run `python scripts/import-osm-spots.py overpass.json countries.geojson --coastline coastline.geojson` with `shapely` and `timezonefinder` installed.

```
[out:json][timeout:85];
(
  nwr["sport"~"(^|;)[ ]*(surfing|windsurfing|kitesurfing|kiteboarding)[ ]*(;|$)",i];
  nwr["seamark:type"="water_sport"]["seamark:water_sport:category"~"surf",i];
);
out center;
```

## Development

Use Node 22.18 or newer. Run `npm ci` and `npm run dev`. Vite serves the React app and the same-origin API handlers. Set `MISTRAL_API_KEY` in the server environment or an ignored local .env file to enable chat. Override `MISTRAL_MODEL` to choose a different Mistral model. Provider selection lives in server/provider.ts.

The app can run on Vercel or as a Node container on Kubernetes. The [launch runbook](docs/launch.md) covers Google sign-in, Postgres migrations, runtime configuration, sponsorships, and the iOS and agent interfaces. The [production handoff](docs/launch.md#production-handoff) records the local testing plan and where to resume.

## Model data

GET /api/forecast accepts a spot ID for hourly detail or a region, style and time selection for summaries. Imported and personal spots get forecasts on demand. The scheduled refresh covers guide-backed spots. The server shares per-spot snapshots between forecast and chat requests through Vercel Runtime Cache and a local in-flight request map. Snapshots expire for rating purposes after six hours. Provider failure preserves the original fetch timestamp, with the checked-in live bundle as a last resort. Sample forecasts are isolated to tests.

Exposure notes and source links belong to each catalogue entry. Wave heights describe an offshore model cell. Session scoring accounts for daylight, swell and wind. Local hazards, tide and beach closures require independent assessment. Itinerary lines indicate stop order.

## Verification

Run `npm test`, `npm run build`, `npx playwright install chromium` and `npm run test:browser`. The browser suite starts a separate Vite server with deterministic forecast and planner fixtures on port 5179. To use locally installed Chrome, set `PLAYWRIGHT_CHANNEL=chrome`.

With a server-side Mistral key configured and the normal development server running, open Grande Plage, ask “Would tomorrow morning be better?”, then “Make it a weekend trip.” Confirm the reply streams and the numbered stops appear on the map. A test-provider run does not verify live credentials.
