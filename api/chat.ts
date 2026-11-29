import { streamText, stepCountIs } from 'ai';
import { assistantAllowed } from '../server/assistant-access.ts';
import { z } from 'zod';
import { planner } from '../server/planner.ts';
import { chatModel } from '../server/provider.ts';
import { spots, spotPlaces } from '../src/catalogue.ts';
import { chatStages, forecastMetrics, type ForecastAnswer, type SessionRecommendation, type SessionRecommendations } from '../src/chatContext.ts';
import { followedLists } from '../src/followedLists.ts';
import { personalSpot } from '../src/personalSpots.ts';
import { localDate, profileValid } from '../src/engine.ts';
import type { RidingPreferences } from '../src/types.ts';
import { redis, sharedChatCount } from '../server/redis.ts';
const schema = z.object({
  spotId: z.string().optional(),
  personalName: z.string().min(1).max(100).optional(),
  personalTimezone: z.string().max(80).optional(),
  profile: z
    .object({
      style: z.enum(['surf', 'mellow', 'powerful', 'freeride', 'wave']),
      activity: z.enum(['surf', 'windsurf']),
      waveMin: z.number(),
      waveMax: z.number(),
      windMin: z.number(),
      windMax: z.number(),
      minPeriod: z.number(),
    })
    .refine(profileValid),
  forecastTime: z.iso.datetime().optional(),
  view: z.object({
    metric: z.enum(forecastMetrics).optional(),
    followedListId: z.string().max(80).optional(),
  }).optional(),
  action: z.literal('compare-weekend').optional(),
  when: z.enum(['now', 'tomorrow']),
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().max(6000),
      }),
    )
    .min(1)
    .max(10),
  route: z
    .array(
      z.object({
        id: z.enum(spots.map((s) => s.id) as [string, ...string[]]),
        date: z.iso.date(),
        endDate: z.iso.date().optional(),
        sessionDate: z.iso.date().optional(),
        reason: z.string().max(400),
        window: z.string().max(100),
      }),
    )
    .max(31),
});
const streamHeaders = { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' };
function reply(text: string, spotIds: string[] = []) {
  return new Response(JSON.stringify({ text }) + '\n' + JSON.stringify({ done: true, spotIds }) + '\n', { headers: streamHeaders });
}
const baseSystem = `You are tidefolk, a concise surf and windsurf guide. Reply in the user's language. Answer the question first, in plain language.
Use the open break, chart, and forecast hour for references like “here”, “this”, or “this reading”. An explicit location, time, or activity takes priority. A greeting needs no forecast.
Use the tools for forecast values, break guidance, comparisons, and routes. Use findBreaks for a named area and scanDays for open timing questions. Report the relevant wind or swell forecast horizon, distinguish missing data from unsuitable conditions, and quote the actual spot names from the tools. Use readConditions with focus for a particular metric.
When scanDays finds matching sessions, Tidefolk shows cards for the leading windows with start times and readings. Give a short comparison or explain coverage gaps without repeating the windows in a list.
Keep recommendations and model readings distinct and never claim observed conditions. When two breaks share an offshore model, explain the local differences described by the guides. If local exposure or access is unknown, distinguish that gap from the forecast. Report tide only when the tool provides it for the relevant time. Use local times, metres, seconds, knots, and the compass labels supplied by the tools.
For a weekend comparison, use compareWindows to give the actual date range and best local window, with a concrete alternative when the tool returns one. For a trip request or revision, call buildItinerary. With no open break, discover the named place and pass an arrival or candidate ID. Ask for a coast only when no destination is given. Use the requested arrival, area, dates, and duration. Quote forecast sessions with their single local date and hours. Summarize the best session and the main tradeoff in at most three short sentences. Leave the stop list to the map.
Avoid numerical ratings, filler, tool narration, and raw JSON.`;

function modeSystem(profile: RidingPreferences) {
  if (profile.activity === 'windsurf') {
    const wave = profile.style === 'wave';
    return `Mode: WINDSURF (${profile.style}). The rider sails when sustained wind is ${profile.windMin}–${profile.windMax} kn in daylight${wave ? `, with ${profile.waveMin}–${profile.waveMax} m waves and swell of at least ${profile.minPeriod} s` : ''}. Gusts more than ~8 kn above the upper limit or a gust spread over 12 kn rule a session out. Offshore wind rules out open-sea spots (enclosed lagoons are fine).
Think like a windsurfer: lead with sustained wind, gusts, direction and its angle to the shore (onshore, cross-shore, offshore), then the time window and the spot. ${wave ? 'Then add wave height and swell period.' : 'Swell and wave height matter only as chop or shorebreak; do not talk about surf quality.'} Tide matters only for shallow lagoons and launches.
When nothing reaches the limits, do not stop at “no session”: give the windiest daylight slots in the horizon with their numbers, say how far below the limit they are, and say whether a bigger sail or a foil could make them usable. Name a local wind (Tramontane or Mistral for NW–N winds on the French Mediterranean, Marin for SE, Levante/Poniente at Tarifa, trade winds) only as general knowledge matching the forecast direction.
Recommend only windsurf spots. If the user mentions a place outside coverage, use the nearest covered windsurf spots and mention the distance.`;
  }
  return `Mode: SURF (${profile.style}). The rider wants ${profile.waveMin}–${profile.waveMax} m waves, swell of at least ${profile.minPeriod} s, and wind under ${profile.windMax} kn.
Lead with swell size, period and direction relative to the break’s exposure, then wind (offshore is clean, onshore adds texture) and tide guidance. In a surf forecast, “period” means swell period in seconds unless the user is asking about dates. If the source gives no ideal period, say so and explain the documented conditions for the break.
Recommend only surf breaks, and acknowledge gaps in catalogue coverage.`;
}
const limits = new Map<string, { start: number; count: number }>();
const catalogueIds = new Set(spots.map((s) => s.id));
function collectSpotIds(value: unknown, ids: Set<string>) {
  if (Array.isArray(value)) {
    value.forEach((item) => collectSpotIds(item, ids));
    return;
  }
  if (!value || typeof value !== 'object') return;
  const fields = value as Record<string, unknown>;
  const id = fields.id ?? fields.spotId;
  if (typeof id === 'string' && catalogueIds.has(id)) ids.add(id);
  for (const key of ['nearest', 'breaks', 'matches', 'alternatives', 'stops', 'rankedWindows'])
    collectSpotIds(fields[key], ids);
}
const frenchQuestion = (question: string) =>
  /\b(?:autour|quand|spot[s]? de|demain|meilleures?|pourquoi|houle)\b|[àéèù]/i.test(question);
function scanAnswer(output: {
  style?: RidingPreferences['style'];
  breaks?: {
    id: string;
    break: string;
    sessions?: Omit<SessionRecommendation, 'spotId' | 'spotName'>[];
  }[];
}, profile: RidingPreferences, question: string, selectedId?: string) {
  if (!output.breaks) return;
  const french = frenchQuestion(question);
  const locale = french ? 'fr-FR' : 'en-GB';
  const style = output.style ?? profile.style;
  const sorted = [...output.breaks].sort((a, b) =>
    Number(b.id === selectedId) - Number(a.id === selectedId));
  const shown = new Set<string>();
  const windows = sorted.flatMap((spot) => {
    const best = spot.sessions?.[0];
    if (!best) return [];
    const { waveM, swellSeconds, windKn } = best.sample;
    const fingerprint = style === 'freeride' ? String(windKn) : [waveM, swellSeconds].join('/');
    if (shown.has(fingerprint)) return [];
    shown.add(fingerprint);
    return [{ ...best, spotId: spot.id, spotName: spot.break, date: best.date.slice(-10) }];
  }).slice(0, 3);
  const sessions: SessionRecommendations | undefined = windows.length ? { locale, style, windows } : undefined;
  const text = windows.length ? '' : french ? 'Aucun créneau ne ressort des données disponibles pour ces spots.'
    : 'No matching window stands out in the available readings for these spots.';
  return { text, sessions };
}
export async function POST(req: Request) {
  if (req.method !== 'POST') return new Response('Use POST', { status: 405 });
  if (!await assistantAllowed(req)) return new Response('Sign in to use the assistant.', { status: 401 });
  const ip = req.headers.get('x-vercel-forwarded-for') ?? 'local',
    now = Date.now();
  let count: number;
  if (redis) {
    try { count = await sharedChatCount(ip, now); }
    catch { return new Response('Assistant temporarily unavailable.', { status: 503, headers: { 'Retry-After': '30' } }); }
  } else {
    for (const [k, v] of limits) if (now - v.start >= 60000) limits.delete(k);
    const rate = limits.get(ip) ?? { start: now, count: 0 };
    limits.set(ip, rate);
    count = ++rate.count;
  }
  if (count > 20)
    return new Response('Please retry in a minute.', { status: 429, headers: { 'Retry-After': '60' } });
  let raw = '';
  const reader = req.body?.getReader(),
    decoder = new TextDecoder();
  let size = 0;
  if (reader) {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 24000) {
        await reader.cancel();
        return new Response('Request too large', { status: 413 });
      }
      raw += decoder.decode(value, { stream: true });
    }
    raw += decoder.decode();
  }
  let input;
  try {
    input = schema.parse(JSON.parse(raw));
  } catch {
    return new Response('Invalid request', { status: 400 });
  }
  const spot = spots.find((s) => s.id === input.spotId) ??
    (input.spotId ? personalSpot(input.spotId, input.personalName, input.personalTimezone) : undefined);
  if (input.spotId && !spot) return new Response('Unknown break', { status: 400 });
  const question = input.messages.at(-1)?.content ?? '';
  const plan = planner(spot, input.profile, input.when, input.route, question, undefined, now, input.forecastTime, input.view);
  const requestsRoute =
    /\b(make it|revise|skip|remove|drop|build|draw|plan|organize|organise)\b.{0,90}\b((?:sur[f]?\s*-?\s*|windsurf\s*-?\s*)?trip|itinerary|route|weekend|stop)\b/i.test(
      question,
    );

  if (input.action === 'compare-weekend' && spot) {
    const summary = await plan.tools.compareWindows.execute!({ period: 'weekend' }, {
      toolCallId: 'weekend-forecast',
      messages: [],
    });
    if ('period' in summary) {
      const format = new Intl.DateTimeFormat('en-GB', {
        weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC',
      });
      const day = (value: string) => format.format(new Date(value + 'T12:00Z'));
      const window = (option: typeof summary.matches[number]) =>
        '**' + option.name + ' · ' + day(option.date!) + ', ' + option.window +
        ' local** · ' + option.reason + '.';
      const title = summary.area + ' · ' + day(summary.period.start) + '–' + day(summary.period.end);
      const [best, second] = summary.matches;
      const [alternative] = summary.alternatives;
      const mismatch = (summary.preferences.style === 'surf'
        ? 'No daylight window stood out across the '
        : 'No daylight window matched this riding style across the ') +
        summary.checked.length + ' breaks checked.';
      const advice = alternative
        ? 'The strongest option outside your limits is ' + window(alternative)
        : summary.observedLimit
          ? summary.observedLimit.name + ' at ' + summary.observedLimit.reason +
            ' You can ask about another coast or weekend.'
          : '';
      const text = best
        ? window(best) + (second ? '\n\nNext option: ' + window(second) : '')
        : alternative || summary.observedLimit
          ? mismatch + '\n\n' + advice
          : summary.checked.length
            ? 'Fresh daylight readings are pending for the covered breaks.'
            : 'Tidefolk has no breaks for this activity in that area.';
      return reply(title + '\n\n' + text, [
        ...summary.matches, ...summary.alternatives, summary.observedLimit,
      ].flatMap((option) => option ? [option.id] : []));
    }
  }
  let model;
  try {
    model = chatModel();
  } catch {
    return new Response('Chat is unavailable. Forecasts are still available.', {
      status: 503,
    });
  }
  const { messages, route, when, profile } = input;
  const stream = new ReadableStream({
    async start(controller) {
      const send = (v: unknown) =>
        controller.enqueue(new TextEncoder().encode(JSON.stringify(v) + '\n'));
      try {
        // Duration and scope are already unambiguous for these ordinary follow-ups.
        // Commit the tool result once, then let the provider explain its actual evidence.
        const duration = question.match(
          /\b(a|one|two|three|four|\d+)\s*(?:-| )?\s*(weeks?|days?)\b/i,
        );
        const country = spots.find((s) =>
          question.toLowerCase().includes(s.country.toLowerCase()),
        )?.country;
        const arrival = spots.find(
          (s) =>
            s.country === country &&
            spotPlaces[s.id]
              .split(', ')
              .some((place) =>
                question.toLowerCase().includes(place.toLowerCase()),
              ),
        );
        const isWeekendEdit = /^make it a weekend trip[.!? ]*$/i.test(
          question.trim(),
        );
        const localTrip = !country && spot && /\b(?:around here|this region|this area|nearby|here)\b/i.test(question);
        const flexible = /\b(?:best conditions|conditions (?:will be|are) good|best (?:time|week)|when (?:it|the surf) (?:will be|is) good)\b/i.test(question);
        const simpleSpan =
          requestsRoute &&
          duration &&
          (arrival || localTrip) &&
          !/\b(next|from tomorrow|starting tomorrow|january|february|march|april|may|june|july|august|september|october|november|december|20\d{2})\b/i.test(
            question,
          );
        const numberWords: Record<string, number> = {
          a: 1,
          one: 1,
          two: 2,
          three: 3,
          four: 4,
        };
        const days = duration
          ? (numberWords[duration[1].toLowerCase()] ?? Number(duration[1])) *
            (duration[2].toLowerCase().startsWith('week') ? 7 : 1)
          : 0;
        const simpleArgs = isWeekendEdit
          ? { period: 'weekend' as const }
          : simpleSpan && days >= 1 && days <= 31
            ? {
                period: 'custom' as const,
                days,
                scope: (arrival ? 'country' : 'region') as 'country' | 'region',
                arrivalId: arrival?.id ?? (localTrip && spot && catalogueIds.has(spot.id) ? spot.id : undefined),
                flexible,
                activity: /\bwindsurf/i.test(question)
                  ? ('windsurf' as const)
                  : /\bsurf/i.test(question)
                    ? ('surf' as const)
                    : undefined,
              }
            : undefined;
        if (simpleArgs) send({ stage: chatStages.buildItinerary });
        const computed = simpleArgs
          ? await plan.tools.buildItinerary.execute!(simpleArgs, {
              toolCallId: 'requested-trip',
              messages: [],
            })
          : undefined;
        const planned = computed && 'stops' in computed && Array.isArray(computed.stops)
          ? computed
          : undefined;
        if (planned) send({ route: planned.stops });
        if (planned?.stops?.length && localTrip && 'period' in planned && planned.period) {
          const { period, stops } = planned;
          const matching = stops.filter((stop) => /^\d{2}:/.test(stop.window)).length;
          const format = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
          const label = (date: string) => format.format(new Date(date + 'T12:00Z'));
          send({ text: 'I mapped a trip from ' + label(period.start) + ' to ' + label(period.end) +
            ' across ' + stops.length + (stops.length === 1 ? ' break.' : ' breaks.') +
            (matching ? ' The itinerary shows the forecast window at each matching stop.'
              : stops.some((stop) => stop.window === 'Forecast pending') ? ' Some dates are still awaiting forecast coverage.'
                : ' Current readings show no matching sessions on those dates.') });
          send({ done: true, spotIds: stops.map((stop) => stop.id) });
          return;
        }
        const result = streamText({
          model: model!,
          messages:
            planned && simpleArgs
              ? [
                  ...messages,
                  {
                    role: 'assistant',
                    content: [
                      {
                        type: 'tool-call',
                        toolCallId: 'trip00001',
                        toolName: 'buildItinerary',
                        input: simpleArgs,
                      },
                    ],
                  },
                  {
                    role: 'tool',
                    content: [
                      {
                        type: 'tool-result',
                        toolCallId: 'trip00001',
                        toolName: 'buildItinerary',
                        output: await plan.tools.buildItinerary.toModelOutput!({
                          toolCallId: 'trip00001',
                          input: simpleArgs,
                          output: planned,
                        }),
                      },
                    ],
                  },
                ]
              : messages,
          onError: ({ error }) => {
            const e = error as {
              name?: string;
              statusCode?: number;
              message?: string;
            };
            console.warn(
              'Planner provider error',
              e.name,
              e.statusCode,
              e.message?.slice(0, 180).replace(/Bearer [^ ]+/gi, '[redacted]'),
            );
          },
          tools: plan.tools,
          stopWhen: stepCountIs(6),
          prepareStep: ({ steps }) =>
            // Always leave the final steps for an answer, whatever the tools returned.
            planned || steps.length >= 4
              ? { toolChoice: 'none' }
              : requestsRoute && (spot || steps.length > 0) && !steps.some((step) => step.toolResults.some((tool) => tool.toolName === 'buildItinerary'))
                ? { toolChoice: { type: 'tool', toolName: 'buildItinerary' } }
                : steps.some((s) =>
                      s.toolResults.some(
                        (r) => r.toolName === 'buildItinerary' || r.toolName === 'scanDays',
                      ),
                    )
                  ? { toolChoice: 'none' }
                  : {},
          maxRetries: 1,
          maxOutputTokens: 1200,
          abortSignal: AbortSignal.any([
            req.signal,
            AbortSignal.timeout(45000),
          ]),
          system: baseSystem + '\n\n' + modeSystem(profile) + '\n\nApp context (use when relevant):\n' + JSON.stringify({
            spot: spot ? {
              id: spot.id,
              name: spot.name,
              place: spotPlaces[spot.id],
              region: spot.region,
              country: spot.country,
              timezone: spot.timezone,
              breakType: spot.breakType,
              activities: spot.activities,
              localDate: localDate(new Date(now).toISOString(), spot.timezone),
            } : null,
            forecastView: {
              preset: when,
              selectedHour: input.forecastTime,
              openMetric: input.view?.metric,
            },
            followedList: followedLists.find((list) => list.id === input.view?.followedListId),
            riding: profile,
            trip: { route, justDrawn: !!planned },
          }),
        });
        let itinerary: import('../src/conditions.ts').Stop[] =
          planned?.stops ?? [];
        let wroteText = false,
          stepText = '',
          card: ForecastAnswer | undefined,
          scanned: ReturnType<typeof scanAnswer>,
          itineraryChecked = !!planned,
          stopCount: number | undefined = planned?.stops?.length;
        const spotIds = new Set<string>();
        collectSpotIds(planned, spotIds);
        for await (const part of result.fullStream) {
          if (part.type === 'tool-call' && Object.hasOwn(chatStages, part.toolName)) {
            send({ stage: chatStages[part.toolName as keyof typeof chatStages] });
          }
          if (part.type === 'text-delta') stepText += part.text;
          if (part.type === 'finish-step') {
            const answer = stepText.trim();
            if (part.finishReason !== 'tool-calls' && part.finishReason !== 'length' && answer && (!requestsRoute || itineraryChecked)) {
              send({ text: (wroteText ? '\n\n' : '') + answer });
              wroteText = true;
            }
            stepText = '';
          }
          if (part.type === 'tool-result' && part.toolName === 'readConditions' &&
            part.output && typeof part.output === 'object' && 'card' in part.output) {
            const candidate = part.output.card as ForecastAnswer | undefined;
            if ((candidate?.value || candidate?.source) && (!card || (!card.value && candidate.value))) {
              card = candidate;
            }
          }
          if (part.type === 'tool-result') collectSpotIds(part.output, spotIds);
          if (part.type === 'tool-result' && part.toolName === 'scanDays' &&
            part.output && typeof part.output === 'object') {
            const scan = scanAnswer(part.output, profile, question, spot?.id);
            if (scan?.sessions || !scanned?.sessions) scanned = scan ?? scanned;
          }
          if (
            part.type === 'tool-result' &&
            part.toolName === 'buildItinerary' &&
            part.output &&
            typeof part.output === 'object'
          ) {
            itineraryChecked = true;
            if ('stops' in part.output && Array.isArray(part.output.stops)) {
              itinerary = part.output.stops;
              stopCount = itinerary.length;
              send({ route: itinerary });
            }
          }
          if (part.type === 'error') {
            if (scanned || stopCount !== undefined) break;
            throw Error();
          }
        }
        if (requestsRoute && spot && !itineraryChecked)
          throw Error('Route update missing');
        if (!wroteText && scanned && stopCount === undefined) {
          const prefix = spot && card?.spotId === spot.id && card.metric === 'Swell' && card.value &&
            /(?:pas de (?:donn[ée]es|data)|pas les vagues|no (?:data|reading)|missing)/i.test(question)
            ? (frenchQuestion(question)
                ? 'La prévision renvoie bien une période de houle à **' + spot.name + '** (' + card.value + ').'
                : 'The forecast has a swell period for **' + spot.name + '** (' + card.value + ').') + '\n\n'
            : '';
          if (prefix || scanned.text) send({ text: (prefix + scanned.text).trim() });
        } else if (!wroteText) {
          if (stopCount === undefined) throw Error();
          const first = itinerary[0],
            last = itinerary.at(-1),
            best = itinerary.filter((s) => /^\d{2}:/.test(s.window));
          send({
            text:
              first && last
                ? 'Your trip runs from ' +
                  first.date +
                  ' to ' +
                  (last.endDate ?? last.date) +
                  ' across ' +
                  stopCount +
                  ' breaks. ' +
                  (best.length
                    ? 'The strongest options include ' +
                      best
                        .slice(0, 2)
                        .map(
                          (s) =>
                            spots.find((x) => x.id === s.id)?.name +
                            ' on ' +
                            s.sessionDate +
                            ' (' +
                            s.window +
                            ' local)',
                        )
                        .join(' and ') +
                      '.'
                    : 'Keep the stops flexible and check the local windows below before travelling.')
                : 'Your itinerary is empty.',
          });
        }
        send({ done: true, card, spotIds: [...spotIds], sessions: stopCount === undefined ? scanned?.sessions : undefined });
      } catch {
        send({ error: 'Reply interrupted. Please retry.' });
      } finally {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    headers: streamHeaders,
  });
}
export default { fetch: POST };
