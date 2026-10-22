# Tidefolk

**Less guesswork. More water time.** A free, independently branded surf and windsurf discovery pilot for everyone. Responsive React + TypeScript web app, transparent rule-based recommendations, no accounts or paid AI.

## Run locally

Node **22.18+**, npm. From this directory:

```sh
npm install
npm run demo       # optional: regenerate ONLY labelled synthetic fixtures
npm run refresh    # fetch live Open-Meteo weather/marine snapshots
npm run dev
```

Open http://127.0.0.1:5173. If live data is unavailable, the app shows an honest unavailable state and offers an **explicit opt-in design demo**. No synthetic data is ever relabelled as a real forecast. The bundled demo has fixed dates; regenerate it when trying the app much later.

Dependency downloads were unavailable in the implementation environment; a lockfile could not be generated honestly. After the first successful `npm install`, commit `package-lock.json` and use `npm ci`. Do not commit the local tooling symlinks in ignored `node_modules`.

```sh
npm test
npm run typecheck
npm run build
npx playwright install chromium
npm run test:browser
```

## What works

- Surf / windsurf, four generic styles and optional editable forecast-height, wind and swell-period preferences.
- Search/country, date presets and custom ranges; optional 300 km nearby filter, with no travel-time claims.
- Ranked windows, source/freshness/coverage labels, favourites saved on-device, accessible native details dialog.
- Map/list layouts with graceful map failure; hourly detail table, swell partitions and direction arrows.
- Six pilot reference areas: Figari, Grande Plage, Les Cavaliers, Guincho, Baleal, Batu Bolong.
- Weather/marine adapters join UTC timestamps, preserve missing data and per-variable coverage.
- Shared snapshot refresh, bounded retries, partial-failure retention, static GitHub Pages deployment workflow.

All coordinates/exposure are **provisional reference points**, not surveyed/validated launches. Actual Figari school launch verification and local calibration remain outstanding. Provider metadata/coverage is preserved; a near-term label does not mean confidence has been calibrated.

## Public deployment (not performed)

1. Create an independent **public** GitHub repository and push this directory as its root, with the resulting lockfile.
2. In repository Settings → Pages, select GitHub Actions.
3. Enable Actions and run `Verify, refresh and publish pilot` manually once.
4. Inspect forecast failures and browser CI before sharing the Pages URL.

The workflow runs approximately every six hours. It restores the last cached live snapshot, fetches at most two attempts per provider per spot, saves partial results, and deploys even if refresh is incomplete. Cache eviction can lose old data; the app then displays unavailable states. A failed build/test prevents publication. No automatic payments or provider upgrade.

Project Pages uses `BASE_PATH=/<repository>/`. For an account-root Pages repo or custom domain set `BASE_PATH=/` in the workflow. Scheduled Actions are best-effort and may be delayed/disabled; freshness remains visible. Enable manual runs after inactivity if needed.

## Recommendation rules

Generic presets are convenience settings, not a personalised or safety assessment:

| Style | Total model wave (m) | Wind (kn) | Minimum primary swell period |
| --- | --- | --- | --- |
| Mellow surf | 0.5–1.5 | 0–12 | 8 s |
| Powerful surf | 1.2–3 | 0–15 | 10 s |
| Freeride | Not scored (bay chop unknown) | 14–25 | Not scored |
| Wave windsurf | 0.8–3 | 16–30 | 8 s |

Wave profiles require primary swell direction inside the provisional receiving sector. Surf favours offshore/light wind; windsurf conservatively excludes offshore relative to the reference coast. Large gust spreads exclude windows. Two consecutive **future daylight** hours are needed. Trip order sums score-weighted matching hours across selected dates. Detail shows the hourly numbers and reasons, not probability claims.

**Total wave height ≠ swell-component height ≠ breaking-wave face height.** Provider values may differ from Windguru's model/selection. Tide, currents, local restrictions, crowds, individual peaks, wave-face conversion, equipment advice and calibrated confidence are not implemented. For missing/out-of-range future forecasts we say unavailable; no seasonal/extended patterns are fabricated.

## Privacy, sources and licences

Application: MIT. No upstream application code or confidential data copied. Dependencies retain their own licences. Demo data and decorative SVG/CSS artwork are authored for this project; artwork is illustrative, not a photograph of a spot. No fonts/photos are downloaded.

Open-Meteo data: CC BY 4.0, with attribution and links. Hosted free service is non-commercial, subject to current limits/terms: https://open-meteo.com/en/terms. Recheck eligibility before adding ads, commercial usage or increasing catalogue size. Pilot requests are shared, not per visitor. Source documentation: https://open-meteo.com/en/docs/marine-weather-api and https://open-meteo.com/en/docs.

Map: Leaflet and OpenStreetMap tiles; attribution remains visible. No bulk downloads, offline maps or prefetching. Policy: https://operations.osmfoundation.org/policies/tiles/. Forecast list works if tiles are unavailable.

No analytics or accounts. Local preferences/favourites only; location is optional and ephemeral. Third-party map requests expose normal web request metadata to the tile provider. Clearing device data resets local settings. See `docs/evaluation.md` for source-review limitations.
