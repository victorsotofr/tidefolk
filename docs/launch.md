# Tidefolk deployment and launch

The web app and future iOS client share the public catalogue, forecasts and tour APIs. The local server uses Better Auth and SQLite for Google sign-in, private libraries, rider affiliations and alert preferences. The optional hosted account implementation uses Supabase. WSL and PWA are the public lists. Signed-in riders can find other riders who opted into discovery and who added themselves to a given spot. Anonymous bookmarks stay in the browser and can be imported explicitly. Trips and chat drafts still use browser storage keyed by account.

## Production handoff

**Start here.** Use the local app at `http://127.0.0.1:5188`. To activate Google sign-in, create the Google Web application client below and add its credentials to the ignored local environment file. Vercel staging and Supabase setup are deferred.

| Item | Verified state |
| --- | --- |
| Workspace | Use this Tidefolk checkout. The release code and migration are in its working tree. The private GitHub `main` is behind it. |
| Local app | The built guest preview was restarted at `http://127.0.0.1:5188/`. Verified the Tamri hourly chart, guest bookmark and alert toggle, and successful responses from both public tour feeds. Use `npm run dev` for local development. `.env.local` has the server-side Mistral setting. |
| Accounts | Better Auth and SQLite provide a local account backend. Each account owns its lists and saved spots. Hosted accounts remain deferred. |
| Google | Google Auth Platform confirmed that the consent configuration was created in `tidefolk-516217`. The owner reached the OAuth client form. The local callback is now implemented. Pass the project ID explicitly when using the Cloud CLI. |
| Hosting | Vercel device sign-in was cancelled. Project linking and the hosted preview are deferred. |
| Brand | Keep Tidefolk. `tidefolk.app` is a candidate to revisit later. |
| Catalogue | The catalogue has 1,814 entries across 75 countries and territories: curated breaks, 691 OpenStreetMap places worldwide (including 153 coastal kite areas listed for windsurf) and 1,048 Data ES practice sites in France. Wikidata has only about 40 geolocated surf breaks, so it was not imported. Global coverage remains incomplete. Audit sparse regions and add licensed sources before making a coverage claim. |
| Verification | The local Google redirect, state cookie, sign-out and two-account library isolation passed with test credentials. A live Google account round trip needs the project’s OAuth client credentials. |

For the next session, open the guest app and exercise search and spot forecasts, saved spots and alert toggles, WSL and PWA lists, and the chat trip planner. Use `npm run build` and `PORT=5188 HOST=127.0.0.1 node --env-file-if-exists=.env.local --experimental-strip-types scripts/serve.mjs` to reproduce the built guest preview with the local runtime settings.

### Local Google sign-in

In Google Cloud project `tidefolk-516217`, create a Web application OAuth client in Testing.

- Authorized JavaScript origin is `http://127.0.0.1:5188`.
- Authorized redirect URI is `http://127.0.0.1:5188/api/auth/callback/google`.
- Save the client ID and secret as `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in `.env.local`. Use the same host and port in the browser. [Google Auth Platform](https://console.cloud.google.com/auth/clients?project=tidefolk-516217) · [Better Auth Google setup](https://better-auth.com/docs/authentication/google)

To receive alerts while Tidefolk is closed, keep `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` in `.env.local`. Generate them with `npx web-push generate-vapid-keys`. Set `VAPID_SUBJECT` to a `mailto:` address you read, then turn on an alert for a saved spot while signed in and allow notifications. Run the local server on Node 22.18 or newer. The server exits at startup with the cause when Google credentials are set but local accounts cannot start. With an older system Node, run `PORT=5188 HOST=127.0.0.1 npx --yes --package=node@22 node --env-file-if-exists=.env.local --experimental-strip-types scripts/serve.mjs` after `npm run build`. Restart once the credentials have been saved. Open Library → Account → Continue with Google. The account store is `.tidefolk/accounts.sqlite` in this checkout. The Library offers **Import browser spots** after sign-in. Guest bookmarks saved on a different port belong to that browser origin.

### Hosted account backend

For a hosted launch, use a separate OAuth client and verify the audience and callback against the chosen account backend. [Google web OAuth setup](https://developers.google.com/identity/protocols/oauth2/web-server) · [Google Auth Platform for Tidefolk](https://console.cloud.google.com/auth/overview?project=tidefolk-516217)

| Backend | Implementation and callback |
| --- | --- |
| Supabase | The app already uses Supabase Auth and Postgres row-level security. The provider dashboard supplies the Google callback. Follow the Supabase steps below if selected. |
| Better Auth and PostgreSQL | The Node API would own Google OAuth and sessions, with the browser accessing account data through authenticated API handlers. Port the existing ownership rules and regression tests before launch. The default Google callback is `https://APP_HOST/api/auth/callback/google`. [Better Auth Google setup](https://better-auth.com/docs/authentication/google) · [PostgreSQL integration](https://better-auth.com/docs/adapters/postgresql) |

### OAuth origins and redirects if Supabase is selected

| Where to enter it | Value |
| --- | --- |
| Google Auth Platform → Clients → Web application → Authorized redirect URIs | Copy the callback from Supabase Authentication → Providers → Google. The default form is `https://PROJECT_REF.supabase.co/auth/v1/callback`. |
| Google Auth Platform → Clients → Authorized JavaScript origins | Use the exact Tidefolk app origin, such as `https://tidefolk-example.vercel.app`. |
| Supabase Authentication → URL Configuration → Site URL | Use the canonical production app origin. |
| Supabase Authentication → URL Configuration → Redirect URLs | Add the exact return URL `https://tidefolk-example.vercel.app/?account=1`. For a local test, add `http://127.0.0.1:5173/?account=1` to the test project. Add a staged build’s exact return URL for its smoke test. |

Create a Google **Web application** client in the dedicated project. Configure the chosen public branding and the `openid`, `email`, and `profile` scopes. For an external audience in Testing, add the Google accounts used for the pilot. Put the client ID and secret in Supabase’s Google provider settings and enable the provider. Review the audience and branding before opening sign-in to the public. [Google Auth Platform clients](https://console.cloud.google.com/auth/clients) · [Google branding](https://support.google.com/cloud/answer/15549049) · [Supabase Google provider](https://supabase.com/docs/guides/auth/social-sign-in/auth-google)

### Account rollout if Supabase is chosen later

1. Run `npx --yes supabase@3.4.0 login`, then `npx --yes supabase@3.4.0 link --project-ref PROJECT_REF` using the confirmed ref. Run `npx --yes supabase@3.4.0 db push --remote --dry-run --skip-vault`. For a new project expect `202611290001_accounts.sql` and `202611290002_delete_account.sql`, then apply with `npx --yes supabase@3.4.0 db push --remote --skip-vault`. Inspect migration history if it already contains changes. [Supabase migration deployment](https://supabase.com/docs/guides/deployment/database-migrations)
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in the ignored local env file and restart Vite. Open `http://127.0.0.1:5173/?account=1`, complete Google login, save a spot, create a private list, and sign out. Check a second test user cannot see the first user’s library.
3. Use `vercel whoami` and `vercel link` from the repository root. Confirm the account, project and canonical URL. Add the two public Supabase values to the correct Vercel environment. Add `MISTRAL_API_KEY` as a sensitive runtime variable using a key approved for hosting. Google’s client secret belongs in Supabase. [Vercel CLI project setup](https://vercel.com/docs/projects/deploy-from-cli)
4. Deploy from the verified checkout using `vercel deploy . --prod --skip-domain` to stage the build with production variables. Verify the root page, catalogue, forecast, tour and chat endpoints. Run a real Google sign-in on the staged URL and verify persistence, sign-out and two-account isolation. Promote the verified deployment onto the confirmed domain once public rollout is authorized. Remove temporary auth redirects after testing. [Vercel staged deployments](https://vercel.com/docs/deployments/promoting-a-deployment)

## Deployment

| Setting | Where it goes | Purpose |
| --- | --- | --- |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Vercel build env or Docker build arguments | Public Supabase connection. Use the publishable key. |
| `MISTRAL_API_KEY` | Runtime secret | Mistral-backed planner. When an account backend is configured, only signed-in riders can use it. On Vercel, also expose `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to functions so `/api/chat` can verify the bearer token. |
| `OPEN_METEO_API_KEY` | Runtime secret | Commercial marine, weather and scheduled refresh requests. Forecast metadata omits the key. |
| `REDIS_URL` | Runtime secret | Shared chat quota and forecast cache for standalone replicas. Use a managed TLS endpoint for a deployed cluster. |
| `VITE_IOS_APP_URL` | Optional public build variable | App Store button once the product URL is available. |

Create separate Supabase projects for preview and production. Apply the [accounts migration](../supabase/migrations/202611290001_accounts.sql) to the target database before building the configured app. Enable Google in Supabase Auth. Register the Supabase Google callback in Google Cloud, set the Supabase Site URL, then allow the exact app return URL such as `https://your-domain/?account=1` and explicitly permitted preview origins. Try both a new login and a second login on another device. [Supabase Google setup](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)

### Vercel

Deploy as a Vite project with Node 22.18 or later and the build and runtime settings above. The checked-in configuration packages the API functions and seed forecasts. On Vercel the default cache is Runtime Cache. Configure the project’s firewall for distributed per-client limits on chat and upstream forecast calls. The in-process chat counter applies per instance when Redis is absent. [Vercel custom firewall rules](https://vercel.com/docs/vercel-firewall/vercel-waf/custom-rules)

### Docker and Kubernetes

Run locally with `npm ci`, `npm run build`, and `npm start`, or build the image with:

```sh
docker build -t tidefolk:local \
  --build-arg "VITE_SUPABASE_URL=$VITE_SUPABASE_URL" \
  --build-arg "VITE_SUPABASE_PUBLISHABLE_KEY=$VITE_SUPABASE_PUBLISHABLE_KEY" .
docker run --rm --read-only -p 127.0.0.1:8080:8080 tidefolk:local
```

Use the [Kustomize base](../deploy/kubernetes) in a release overlay. Replace the image reference with a published immutable tag or digest and provision the `tidefolk-runtime` Secret through the chosen secret manager. The base creates a ClusterIP service, an autoscaling Deployment, probes and a disruption budget. The cluster needs the Kubernetes resource metrics API for the HPA. [Kubernetes HPA](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/)

Attach the service to your HTTPS Gateway or Ingress. Enforce traffic limits there and allow streamed responses from `/api/chat`. Set `TRUSTED_PROXY_HOPS` only after verifying that the service is reachable solely via those proxies and that the ingress controls the forwarded client address. Then verify two separate client IPs get independent quotas. Set cache and quota retention expectations by using a Redis eviction policy or instance that preserves quota keys. The sample HPA scales from two to ten pods on CPU utilization. Tune this from load tests that cover concurrent assistant streams and ingress connection limits.

The public stack references for this design are Mistral Compute’s managed Kubernetes, Mistral Workflows’ Temporal control plane and Helm-deployed workers, and Mistral’s data-infrastructure role describing on-premises and cloud Kubernetes. Tidefolk calls hosted inference. Its atlas and API pods use ordinary CPU nodes. Provider data and scheduled notification delivery determine whether a separate durable worker becomes useful. [Mistral Compute](https://mistral.ai/cloud/compute/) · [Mistral Workflows](https://mistral.ai/news/workflows/) · [Mistral Data Infrastructure role](https://jobs.ashbyhq.com/mistral.ai/8c71b069-0eda-40d1-8cb1-4094fd9c81de)

For a production rollout, capture the rate of upstream `429` and `5xx` responses, cache hits, time to first chat token and Redis errors. Keep staging credentials and data separate. Verify restore and rollback before opening registration. Leaving Redis unavailable preserves forecast fallback behavior and returns a retryable response for chat.

## Web and iOS launch

- Use the same Supabase project and rider ID across clients. Reuse the persisted row contracts and first-party authentication policies. An iOS client should store session material using Keychain-backed storage and use the system OAuth flow.
- Use the public routes below and `/?spot=<spot-id>&at=<ISO-time>` for clickable spot links. Configure an HTTPS Universal Link when the iOS bundle ID and App Store team are assigned.
- Provide the equivalent login option required for iOS review. Account deletion is in Library → Account → Delete account… for both account backends. Test linking Apple and Google identities deliberately, including Apple private relay addresses. [App Review Guidelines, sections 4.8 and 5.1.1](https://developer.apple.com/app-store/review/guidelines/)
- Turn on the App Store button with `VITE_IOS_APP_URL` and use the same canonical links and campaign destination for the web and iOS launch.
- Browser alerts use the shared preferences while Tidefolk is open. With local accounts and VAPID keys set, the Node server also sends Web Push alerts while the app is closed. It checks every 15 minutes, re-evaluates fresh forecasts at send time and records one delivery per rider, spot, activity and local date. Signing out removes the device subscription. Hosted Supabase accounts need the same pass as a scheduled function with a service key. Native iOS alerts need APNs.

| Public route | Use |
| --- | --- |
| `GET /api/catalogue?q=Taghazout&activity=surf` | Ranked public spot results with IDs and links |
| `GET /api/catalogue?id=tamri` | Public spot details |
| `GET /api/catalogue?list=wsl` or `?list=pwa` | Official public list stops |
| `GET /api/forecast?id=tamri` | Hourly forecast with coverage, timezone and source |
| `GET /api/tours?series=wsl` or `?series=pwa` | Calendar and standings. Supply `event` for local results. |

## Sponsorships

The web slot under the Tidefolk wordmark shows a single labelled campaign. The `sponsorships` table holds the brand, headline, approved HTTPS destination, optional sport, start and finish timestamps, and publication switch. A trusted operator creates or pauses campaigns in the database. A new campaign takes priority while its schedule and activity match. There is no tracking pixel or account-based targeting. Brand self-service, payments and campaign reporting are separate release work.

Commercial forecasts use the [Open-Meteo commercial subscription](https://open-meteo.com/en/pricing). Verify commercial terms for place search and production tile traffic before accepting sponsors. Use operator-controlled landing destinations and smoke-test the destination and expiry in staging.

## Tidefolk in ChatGPT and other agents

The catalogue and public forecasts can power anonymous tools. The account data policies deny third-party OAuth clients direct access to private rows. A future MCP server can expose a small delegated surface in stages.

| Candidate tool | Access | Return |
| --- | --- | --- |
| `search_spots`, `get_spot_forecast` | Public | Matched spots, spot links, forecast hours and source |
| `get_public_tour` | Public | WSL or PWA stops, standings and event results |
| `list_my_saved_spots`, `list_my_private_lists` | Consented read grant | The requesting rider’s saved data |
| `list_my_condition_alerts` | Consented read grant | The requesting rider’s per-spot alert choices |

Register an OAuth 2.1 resource with account consent and distinct library and alert grants. Resolve each bearer token to a Tidefolk user after verifying issuer, audience, expiry and scope, then fetch only that user’s allowed data through an audited service. Test revocation and two-account isolation before enabling ChatGPT account linking. Leave Google tokens, device subscriptions, rider directories and writes outside the initial tool surface. [OpenAI plugin authentication](https://developers.openai.com/plugins/build/auth) · [Supabase OAuth server](https://supabase.com/docs/guides/auth/oauth-server)

Tidefolk sponsorships live in the first-party web interface. Advertising in ChatGPT runs through OpenAI Ads and is displayed separately from answers. A Tidefolk link can be a campaign destination through that channel. [OpenAI Ads](https://ads.openai.com/) · [Ads in ChatGPT](https://help.openai.com/en/articles/20001047-ads-in-chatgpt)
