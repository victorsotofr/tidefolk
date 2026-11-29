# Tidefolk state machines

This audit covers reachable states of the atlas, forecast and data pipeline, planner, library, account data, alerts, and competition feeds. State names in the tables describe behavior. Some are unions in the code and others are derived from related fields. The entry points are the browser controls, HTTP endpoints, browser storage and service worker events, and the forecast refresh command.

## Confirmed issues, ordered by impact

### Second pass: sign-in, account library and browser storage

| Priority | Issue | Evidence | Fix and regression |
| --- | --- | --- | --- |
| P1 | Configured Google sign-in presented itself as unavailable on an older Node runtime | On Node 22.14 `node:sqlite` has no `StatementSync.columns`, which the Better Auth SQLite dialect calls during migration. Every `/api/auth` and `/api/account` request returned 500, the session probe fell back to `{ configured: false }`, and Account showed “Google sign-in is unavailable here”. The server log printed only `TypeError`. | Detect the missing capability in `server/local-auth.ts`, initialize local auth at server startup and exit with the cause and a working command, and log error messages for failed requests. Verified by starting the built server on Node 22.14 and 22.23. |
| P2 | Browsers kept a bookmark the rider never made | Earlier builds wrote `tidefolk-bookmark:cote-des-basques = true` at startup. The previous fix stopped the write but kept such records readable, so an affected browser still showed Saved · 1 spot while signed out. | A one-time cleanup per browser removes that exact record unless it carries an alert choice, then records `tidefolk-starter-cleanup`. A later save of the same spot is kept. Covered by “a leftover starter bookmark from an earlier build is removed once” and the launch unit tests. |
| P2 | An OAuth return replayed on every reload | The callback URL `/?account=1`, and `error=` after a refused or failed sign-in, stayed in the address bar. Each reload reopened Library → Account and showed “Google sign-in could not finish” again. | Read the return parameters once at startup, remove them with `history.replaceState`, and keep `code` for the Supabase PKCE exchange. A remount for another account keeps Account open only if the rider was using it. Covered by “a Google sign-in return opens Account once and its error does not replay on reload”. |
| P2 | Sign-in stayed disabled after Back from Google | `signIn` set `busy` before `location.assign`. A page restored from the back-forward cache kept that state, leaving “Opening Google…” disabled until a full reload. | Clear `busy` on `pageshow` with `persisted`. Covered by “returning from Google through the back-forward cache can start sign-in again”. |
| P3 | A recovered library still showed a load error, and a failed Retry reported a save | The focus reload set data on success without clearing the load error. Retry used the write path, so a failed read reported “Saved. Reload the library to check your changes.” | A successful read clears only the load error. Retry reports load failures as load failures. Covered by “a library load failure clears after a successful reload and a failed retry never reports a save”. |
| P3 | A slow account pin save could pull the rider back | After `await cloud.bookmark`, `savePin` opened the new spot even if the rider had dismissed the editor or opened Library meanwhile. | Open the spot only while the same draft is still being named. Covered by “leaving a personal spot while its account save is pending does not reopen it”. |

### First pass

| Priority | Issue | Evidence from the previous implementation | Fix and regression |
| --- | --- | --- | --- |
| P1 | Chat could partially apply an itinerary or retry the wrong action | The NDJSON consumer called `setRoute` on a route packet. A following error or clean EOF without `done` left the route in the session and made it saveable. The comparison action and baseline lived in component refs, so a close/reopen or reload discarded them. A render-state busy guard also left a gap before React rendered the disabled controls. | Commit the route and assistant reply in one session update after a complete stream. Keep original request context on the user message and use a synchronous in-flight guard. Covered by “an interrupted route revision commits nothing and retries from the original route” and “retry after reopening a spot keeps the original comparison action”. |
| P1 | Open tabs could lose independently saved trips, conversations, and bookmarks | Each App instance read its own arrays or conversation object at startup. Effects wrote the entire value from that tab, even when saving a different record. The general persistence effect also wrote old places and trips when unrelated controls changed. Two tabs opened before either had saved a trip reproduced the loss. | Save and update separate keys per trip, conversation, bookmark, and personal pin. Load legacy records as a baseline, overlay individual records, and sync the library’s saved trips and places across tabs. Covered by “saving routes in two already-open tabs keeps both trips and drafts”. |
| P1 | The forecast panel could present an unrelated reading for a requested time or miss fractional-offset timezones | Opening a saved notification for a time outside current coverage passed `undefined` into `conditions`, which meant use the current preset. The hourly chart separately selected its first row. The Now lookup required a whole UTC hour and Tomorrow required an exact 09:00 local row. Open-Meteo returned Asia/Kolkata weather bins at 18:30Z, 19:30Z, etc. with `timezone=auto`, whereas GMT marine bins were at whole hours. | Preserve explicit unavailable time, let chart navigation recover to a covered date, synchronize personal spot provider timezones, and resolve presets against the hourly grid. Covered by “an expired alert hour stays unavailable until the user selects a covered hour” and “forecast presets work on hourly grids in fractional-offset timezones”. |
| P2 | Coastal zoom could replace the visible coastline with empty paper | The background layer was drawable as soon as style JSON arrived, before the coastal vector source returned any tiles. Delaying vector tiles while selecting a spot reproduces that gap. | Keep the local coast drawable at all zooms, preload the detailed style, and fade in its background once vector tiles arrive and the current view settles. Covered by “coastal details wait for tiles while the same map keeps displaying the coast”. |
| P2 | An alert could still be delivered after opt-out | Delivery checked the saved preference before awaiting service worker readiness. A disable action while registration was pending removed the preference but the older async job still called `showNotification`. The previous dedupe key held one last day per spot and style, so a forecast moving from day A to B and back could repeat A. | Recheck the active preference, permission, and window immediately before dispatch. Bound the readiness wait, record only successfully sent notifications, and dedupe by spot, style, and local date. Covered by “disabling a spot alert during worker registration cancels delivery” and “saved spot alerts are opt-in and open the forecast window”. |
| P2 | New guests saw a bookmark they had never saved | Startup wrote a Côte des Basques starter record to the ordinary bookmark key. Any first bookmark also switched the default map layer to Saved. | Start with an empty guest library and Explore, and keep saved spots visible there. Existing bookmark records stay readable. Covered by “a new guest starts with an empty library and can discover Hossegor”. |
| P2 | Closing a spot could interrupt the next keyboard search | A deferred focus restore called Explore.focus on the next animation frame. A search started after close could lose focus before Enter, leaving the query typed and the results closed. Reproduced by two browser flows that closed a spot and immediately searched. | Restore focus during close so any later search wins. Covered by “closing a spot cannot take focus back from the next search”. |
| P2 | Older asynchronous navigation could replace a deliberate choice, and the pin editor could coexist with another destination | Search started geolocation with a callback that always called `locate`, even after Enter had opened a different result. The pin editor had independent naming and placing flags, and opening Library could leave the naming form open. The save callback used the current riding mode even if the draft started under a different mode. | Invalidate geolocation callbacks on a new search intent, guard remote search completion, and model pin placement as one state with the originating activity. Navigation dismisses the editor. Covered by “an old geolocation callback cannot replace a selected search result” and “switching to Library dismisses a pin editor”. |
| P2 | A tour refresh could overwrite a more recent state or erase known results | `setInterval` started new requests regardless of the previous response. Requests for the same event shared one abort signal, so a slower request could apply after a later one. A 503 for the same event replaced its result with `null`. | Start each poll after the previous one settles, bound request time, abort on key change, and retain last successful results for that designator. Covered by “a failed tour refresh keeps the last successful results”, which also holds a request across a second polling interval. |
| P2 | A provider fault could downgrade a forecast or bypass a retry | Runtime cache lookup preferred the shared copy to local memory after a stale/partial cache miss. A shared write failure could leave an older shared copy that replaced a newer local snapshot. Returning `r.json()` without awaiting it also let a rejected body escape the transient marine retry. The refresh script’s timeout rejected with `TimeoutError` and its retry only recognized `TypeError`. | Choose the newest live fallback for the correct spot, await body parsing, and catch timed-out refresh requests within the bounded retry. Inland refresh uses the weather provider alone. Covered by “fallback keeps the newest live forecast when a shared copy trails local memory” and “a provider timeout retries once, and inland spots avoid the marine provider”. |
| P3 | An hourly tide trend could span missing model observations | `tideTrend` compared the neighbors in the array, regardless of their timestamps. A reading at 09:00 with neighbors at 07:00 and 10:00 could be labeled Rising as an hourly trend. | Require two adjacent hourly observations before inferring trend. Covered by “the tide trend stays unknown across a skipped observation”. |

Regression names refer to the [browser suite](../tests/browser/app.spec.ts), [account fixture suite](../tests/browser/account.spec.ts), [launch tests](../tests/launch.test.ts), [forecast and preset tests](../tests/atlas.test.ts), [provider tests](../tests/refresh.test.ts), and [engine tests](../tests/engine.test.ts). The browser tests use isolated provider fixtures, delayed callbacks and requests, and same-origin tabs. The Asia/Kolkata time grids were also verified via the public forecast and marine endpoints.

The current revision passed the type check, 41 unit tests, 93 desktop and mobile atlas tests with one mobile skip, 16 hosted account browser fixture tests, and the PostgreSQL account, deletion and concurrency checks. Each second-pass browser regression was also run with its fix disabled and failed. The built local app also passed a browser check for the Google redirect and HTTP-only flow cookie. The PostgreSQL account and concurrency checks passed. The Docker smoke test exercised a shared Redis quota across two replicas, and the Kubernetes resource schemas validated.

## Atlas, navigation, and map rendering

The primary view can show the overview, a selected spot, or the trip planner. Menus, the activity editor, and the map camera layer have separate state so that browsing a menu can temporarily cover the primary view. Spot-linked conversation scope is independent of the selected coordinates when a chat reference or trip stop is opened. A map layer can be Explore, Saved, WSL, or PWA.

| Current | Event | Next | Invariant |
| --- | --- | --- | --- |
| Overview or spot | Open a spot through search, a marker, or a list | Spot and its conversation or active trip scope | Camera target and displayed spot agree. A new spot clears the explicit forecast hour. |
| Spot or trip | Open a chat spot reference or a trip stop | Referenced spot, active conversation | Messages and route remain in their originating scope. |
| Any primary view | Open Explore, Lists, list detail, or Library | Menu over primary view | Only one index is active. The map layer changes when a list is selected. |
| List detail | Back or Escape | Lists | The selected layer stays active. |
| Menu, editor, spot, or trip | Close | Previous view or overview | Close restores focus to the corresponding control. |
| Overview or spot | Plan trip or reopen saved trip | Trip planner | Restoring a trip restores its route and stored activity. |

Map rendering states are uninitialized, fallback, ready globe, ready coast, detail pins, and detail overlay. The coastal basemap separately tracks style loading, tile loading, detailed, and fallback. The same canvas renders the globe, local coastline, and arriving tile layers.

| Current | Event | Next | Invariant |
| --- | --- | --- | --- |
| Uninitialized | MapLibre load or synchronous initialization failure | Ready globe or fallback | The index remains usable when WebGL fails. |
| Globe or coast | Camera settles above or below the zoom thresholds | Globe, coast, or detail | The map recomputes visible pins and nearby coverage on movement. |
| Map ready or style fetch failed | Map loads or coastal camera settles | Style loading | A single bounded style fetch runs at a time. |
| Style loading | Style succeeds or fails | Tile loading or fallback | Failed installs clean up partially attached layers. The local coast remains available. |
| Coastal tiles loading | Vector tiles arrive and coverage settles | Detailed | Land background fades in after tile readiness. Raster relief and sky blend with zoom. |
| Detailed | Camera needs fresh tiles or the source reports an error | Tile loading or fallback | Tile layers can draw progressively and the local coast remains beneath them. |
| Any basemap phase | Map disposes | Disposed | Abort the style request and detach listeners before the canvas is removed. |
| Any | Open a spot | Spot camera, neighbours compact | Zoom 13 on desktop and 12 on phones. While a spot is open, other spots render as dots that show their name on hover or focus. Only the open spot and trip stops keep labels. |
| Detail | Spot, forecast hour, zoom, or rotation changes | Rebuilt direction overlay | Bearings rotate with the map. The green sector requires catalogue or guide exposure. No sector is inferred for a spot with only coordinates. Nearby shifted labels retain their anchors. |

[App](../src/main.tsx), [map](../src/Map.tsx), [coastal map](../src/coastalMap.ts), [directions](../src/mapDirections.ts), [lists](../src/MapLists.tsx).

## Search, geolocation, and personal pins

| Current | Event | Next | Invariant |
| --- | --- | --- | --- |
| Search idle or blurred | Enter text, place, or coordinates | Focused with ranked local options, optional geocoding | Empty text has no rows. Coordinates bypass remote search. |
| Geocoding | New text, blur, or activity change | New query or idle | Cancel old fetch and ignore late completion. |
| Search location pending | New search intent or location request | Superseded request or new pending request | Only current geolocation callbacks can navigate. |
| Location pending | Allowed, denied, or timed out by browser | Explore area or status message | Search and list location controls affect only their own context. |
| Pin idle | Add a spot | Placing on map or naming the selected coordinates | Store the activity at initiation. |
| Placing | Map point selected | Naming | A callback outside placing state cannot create a draft. |
| Placing or naming | Cancel, Escape, or navigate away | Idle | Only one pin-editing phase is active. |
| Naming, account save pending | Navigate away, then the save succeeds | Idle, spot saved | The saved spot opens only if the same draft is still being named. |
| Naming | Submit nonempty name | Saved pin and spot view | Normalize longitude and derive a stable ID from coordinates and activity. Save the personal entry before its bookmark. |

[search](../src/Search.tsx), [app](../src/main.tsx), [personal spots](../src/personalSpots.ts).

## Forecast selection, quality, and rating

| Current | Event | Next | Invariant |
| --- | --- | --- | --- |
| No spot | Select spot | Loading plus Now, Tomorrow, or requested hour | Late detail responses may only populate the spot that requested them. Regional summaries cannot substitute a preset for an explicit request. |
| Now or Tomorrow | Open chart and choose an hour, day, high/low, or alert window | Requested hour | The panel, compass, and chat context share the same forecast instant. Compare ISO timestamps as instants. |
| Requested hour | Snapshot contains or omits that hour | Covered or unavailable hour | Show the absence explicitly. Day navigation may move to the nearest covered day on either side. |
| Any | Pick a day or hour in the time strip, or step with the arrows | Requested hour, or the Now or Tomorrow preset | Today selects the Now preset and Tomorrow the 09:00 preset, so map summaries follow the panel. Later days keep the current clock time. Past hours are not offered. Back to now clears an explicit hour. |
| Requested hour | Select a preset or another spot | Preset | Clear the requested instant. Now uses a reading less than an hour old. Tomorrow uses the first reading in the local 09:00 hour. |
| Coverage available | Change Surf, Freeride, or Wave sailing | Reassessment at the same hour | Thresholds and activity compatibility are independent of data freshness. Freeride uses wind-first matching. |
| Fresh, compatible, complete daylight | Assess | Poor, Fair, or Good | Poor fails the profile rules. Fair meets them with a lower score or without enough exposure metadata for Good. Good requires a score of at least 75 and documented bearings for the mode. |
| Missing, demo, stale, incompatible, or after dark | Assess | No indicative judgement | Available temperatures and model readings can still be displayed. A daylight rating neither represents a measured wave height at the break nor assesses tide or access. |

The hourly chart keeps a stable scale across forecast days. A tide trend needs consecutive readings. Temperature normalization requires Celsius and preserves missing air and sea-surface readings independently.

[conditions](../src/conditions.ts), [matching rules](../src/engine.ts), [spot panel](../src/SpotPanel.tsx), [chart](../src/ForecastDetails.tsx), [tide](../src/tide.ts), [provider normalization](../src/adapters.ts).

## Chat and itinerary computation

| Current | Event | Next | Invariant |
| --- | --- | --- | --- |
| Guest, accounts configured | Open a spot or the planner | Assistant locked | The composer is replaced by a sign-in action. `/api/chat` returns 401 without a local session or a verified Supabase bearer token. With no account backend configured the assistant stays open. |
| Idle, ready, or failed | Submit draft or suggestion | Sending | Save the question and original request parameters. Only one active request per mounted planner. |
| Sending | Stage, text, or route packet | Streaming | Show progress and response text. Keep a proposed itinerary private until completion. |
| Streaming | Clean EOF after a terminal success packet | Ready | Save the answer and proposed itinerary in a single scoped update. An empty proposed itinerary is a valid removal. |
| Sending or streaming | HTTP failure, error packet, parse error, or EOF before terminal success | Failed | Keep the previous route. Retry uses the original request context and does not duplicate the question. |
| Sending or streaming | Switch to a different keyed planner or close it | Cancelled | Abort the old consumer. No late assistant reply or itinerary may be committed by the unmounted planner. |
| Ready or failed | New conversation | Idle or fresh trip draft | A prior trip remains accessible. A spot-only chat without a route stays in the current browser session. |

The server accepts a validated request, checks its rate limit, then selects deterministic comparison, deterministic regional trip, or model streaming. Tool steps can discover a destination, read a forecast, compare or scan windows, or build or revise a route. A finished response emits a terminal packet. A tool or provider failure may recover from already computed data or emit an error. For flexible regional trips, the planner compares windows across consecutive dates and partitions the chosen period into stays. A session needs two adjacent matching forecast hours in the same local day.

[planner UI](../src/Planner.tsx), [assistant access](../server/assistant-access.ts), [chat endpoint](../api/chat.ts), [planner tools](../server/planner.ts), [window selection](../src/engine.ts).

## Library and durable storage

| Current | Event | Next | Invariant |
| --- | --- | --- | --- |
| First load after upgrade | Legacy automatic starter record present without an alert choice | Record removed, cleanup recorded | Runs once per browser. Later saves of the same spot are kept. |
| Unsaved spot | Bookmark | Saved | Bookmark identity is spot ID. Legacy records remain readable. |
| Saved | Unsave | Unsaved and alert disabled | An opt-out overrides a legacy bookmark. Other spot records are unaffected. |
| Trip draft | Save | Saved copy associated with conversation | Only a nonempty completed itinerary is saved. The copy and working draft remain distinct. |
| Saved trip | Revise independently from saved copy | Changed draft | The saved itinerary keeps its previous dates until an explicit update. |
| Changed draft | Update or reopen original | Updated saved copy or restored saved trip view | A saved version can be reopened without overwriting its separate draft. |
| Browser tab | Other tab writes an independent record | Updated Library or merged records on reload | Per-record storage preserves independent trips, drafts, places, and alert choices. The same record remains last-writer-wins. |

The Library has Places, Trips and Account sections. Trips are grouped as drafts, upcoming and past using local calendar dates for the stops. Legacy browser arrays and objects remain readable in anonymous mode. Signed-in trips and chat drafts use account-scoped browser keys.

[Library](../src/Library.tsx), [app persistence](../src/main.tsx), [saved trip records](../src/savedTrips.ts).

## Account data and rider privacy

| Current | Event | Next | Invariant |
| --- | --- | --- | --- |
| Page load | Address has `account`, `error`, or a hash `error` | Launch intent recorded, address cleaned | The return opens Account and shows any sign-in error once. A reload starts from the cleaned address. |
| Checking session | Supabase restores a session or reports no session | Signed in or guest | The application mounts with the resolved account identity. |
| Guest | Start Google login, return, or retry | Redirecting, signed in, or guest with error | PKCE binds the browser callback to its initiating request. Anonymous places stay local unless imported. |
| Redirecting | Page restored from the back-forward cache, or redirect fails to start | Guest, sign-in available | Busy state never outlives the page that left for Google. |
| Signed in, library loading | Read fails, then a later focus read or Retry succeeds | Load error, then loaded with no error | A successful read clears a load error and keeps write errors. A failed read never reports a save. |
| Signed in | Read library or begin an account mutation | Loaded, pending, or retryable error | One write at a time in this view. Read generations discard responses that started before a write. Database policies isolate accounts. |
| Saved spot | Unsave or update alert from another session | Removed or saved with new alert style | The alert update requires an existing bookmark. Unsave cascades to list memberships and rider affiliation. |
| Private list | Add or remove bookmark membership | Updated list | Both composite foreign keys require the same account. Retries have a single membership identity within that account. |
| Rider profile hidden | Enable discovery, then opt in from a saved spot | Discoverable or discoverable and affiliated | An individual action publishes each non-personal spot. The row holds the rider ID and spot ID. |
| Rider affiliated | Turn discovery off concurrently with joining a spot | Hidden with no affiliations | A row lock serializes membership insertion against withdrawal. Re-enabling discovery leaves old affiliations cleared. |
| OAuth client session | Try first-party tables directly | Denied or empty | Account data requires a first-party session until delegated grants are implemented. |
| Signed in | Confirm account deletion | Guest | Removes the user, sessions, Google link, library, lists, profile, follows, affiliations and push subscriptions. Removes account-scoped trips and drafts from this browser. Browser-only saves stay. Delegated OAuth tokens and anonymous callers cannot delete. |
| Signed in | Sign out or switch account | Fresh app and library scope | The previous React state and alert dispatch are discarded. |

The local Google flow uses Better Auth with a loopback callback. Its SQLite store derives the account ID from the signed session and serializes each library mutation under one write transaction. Guest imports preserve existing account bookmarks. The local regression exercises the provider redirect and cookie, cross-origin rejection, two-account list isolation, duplicate list names, and sign-out.

The SQL regressions exercise two accounts, retrying bookmark and follow writes, ownership constraints, withdrawing visibility and agent-token isolation. A separate test races a spot join against profile withdrawal after the join acquires its database lock. The browser fixture covers Google PKCE initiation, distinct browser bookmarks after sign-out, and completing service-worker registration while a cloud alert opt-out is still pending.

[Account client](../src/account.ts), [launch intent and storage cleanup](../src/launch.ts), [local auth](../server/local-auth.ts), [schema and policies](../supabase/migrations/202611290001_accounts.sql), [database checks](../tests/db/accounts.sql), [concurrent withdrawal check](../tests/db/accounts-concurrency.sh), [account browser tests](../tests/browser/account.spec.ts).

## Spot alerts and device notifications

| Current | Event | Next | Invariant |
| --- | --- | --- | --- |
| Off | Enable for a saved spot | Watching with originating compatible activity | Browser permission and in-app watching are independent. |
| Watching | Start, interval, or visibility/focus check | Checking | One forecast batch per watcher lifecycle, bounded concurrency in a batch. Aborted batches do not publish results. |
| Checking | Fresh match, no match, or unavailable data | Upcoming, no window, or unavailable | The next window fits activity rules and is within seven days. Stale/demo data cannot trigger an alert. |
| Upcoming | Device permission allows and no matching delivery record | Pending device delivery | Serialize delivery per spot, activity and date where Web Locks are supported. Persist each successful delivery separately and supply a stable native tag. Signed-in delivery keys include the account ID. |
| Pending delivery | Preferences, latest window, or permission changes | Cancelled or delivered | Revalidate after worker readiness. Start suppressing delivery immediately when a cloud opt-out or unsave begins. Record only after successfully handing off to the browser. |
| Watching | Disable, unsave, or close app | Off or suspended | The page checks forecasts while open. The worker handles notification clicks and can reopen a saved spot at its linked hour. |
| Signed in, alert on, permission granted | App open on a local account server with VAPID keys | Device subscribed | One subscription per browser endpoint, owned by the last account to subscribe there. Sign-out and account deletion remove it. |
| Device subscribed | Server pass every 15 minutes | Push delivered, skipped, or retried | Claim the rider, spot, activity and date before sending, so overlapping passes cannot double-send. Release the claim if no device accepted. Remove subscriptions that return 404 or 410. Stale or demo forecasts never notify. Same notification tag as in-page alerts. |

[alert watcher](../src/spotAlerts.ts), [push sender](../server/push.ts), [push tests](../tests/push.test.ts), [notification worker](../public/notifications.js), [notification routing](../src/main.tsx).

## Forecast production, caches, and tour data

| Current | Event | Next | Invariant |
| --- | --- | --- | --- |
| Chat quota available | Request arrives on a Kubernetes replica | Allowed or rate limited | Redis increments and expires the shared per-client window atomically. A quota-store outage returns a retryable response. |
| Forecast memory or shared cache hit | Snapshot valid for freshness period | Returned immediately | Snapshot identity and native hourly coverage are preserved. New temperature fields are requested after legacy cache hits expire or need upgrading. |
| Stale or cache miss | Concurrent requests for the same spot | One in-flight refresh per process | Share the in-flight promise. Choose the newest valid live fallback when a provider fails. |
| Fetching providers | Successful or partial response permitted by spot policy | Normalized and cached | Correct units, joined by timestamps. An inland spot has no required marine request. |
| Fetching providers | Unrecoverable failure | Last-known snapshot under cooldown, or unavailable | Freshness timestamps are never advanced for cached fallback data. |
| Refresh script | Provider success or failure per spot | Collected bundle | Failures may retain that spot’s previous live snapshot. Validate the bundle before the atomic file replacement. |
| Tour feed idle or showing cached data | Enter a tour, select an event, or elapsed refresh delay | Fetching a keyed resource | One poll at a time per browser resource. Cache/coalesce requests server-side. |
| Tour fetch | Success, failure, or change selection | Ready, last known, unavailable, or cancelled | Retain last good results for the same event on error. Cancel on unmount or when event selection changes. |
| Tour season current | New provider calendar or actual event state | Live, event window, upcoming, completed, or cancelled | Highlight, in order, live, current window, next event, or latest completed. Highlight a map venue when catalogue coordinates are available. |

[shared quota](../server/redis.ts), [forecast service](../server/forecast.ts), [refresh command](../scripts/refresh.ts), [refresh worker](../scripts/refresh-core.ts), [tour service](../server/tours.ts), [tour board](../src/TourBoard.tsx), [event selection](../src/tours.ts).
