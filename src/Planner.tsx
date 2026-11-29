import { assistantHeaders } from './account';
import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { ArrowUp, ArrowUpRight, Bookmark, Check, CornerDownRight } from 'lucide-react';
import type { Spot, RidingPreferences } from './types';
import type { Selection, Stop } from './conditions';
import type { ChatStage, ChatView, ForecastAnswer, Metric, SessionRecommendations } from './chatContext';
import { spots } from './catalogue';
import { spotMentions } from './spotMentions';
import { dateLabel, isPast, tripDates, tripTitle } from './savedTrips';
function richText(text: string, openSpot?: (id: string) => void, spotIds?: string[]) {
  function inline(content: string) {
    return openSpot ? spotMentions(content, spotIds).map(({ text, id }, index) => id
      ? <button key={index} type="button" className="spot-mention" onClick={() => openSpot(id)}>{text}</button>
      : text) : content;
  }
  return text
    .split(/(\*\*[^*]+\*\*)/g)
    .map((s, i) =>
      s.startsWith('**') && s.endsWith('**')
        ? <strong key={i}>{inline(s.slice(2, -2))}</strong>
        : <span key={i}>{inline(s)}</span>,
    );
}
type ChatRequest = {
  spotId?: string; personalName?: string; personalTimezone?: string;
  profile: RidingPreferences; when: Selection; forecastTime?: string; view: ChatView;
  action?: 'compare-weekend'; route: Stop[];
};

export type Message = { role: 'user' | 'assistant'; content: string; card?: ForecastAnswer; spotIds?: string[]; sessions?: SessionRecommendations; request?: ChatRequest };

function replyBlocks(content: string, openSpot: (id: string) => void, spotIds?: string[]) {
  if (!content.trim()) return null;
  return content.trim().split(/\n\s*\n/).map((block, index) => {
    const lines = block.split('\n');
    const bullet = /^[-*]\s+/;
    if (lines.every((line) => bullet.test(line))) {
      return <ul key={index}>{lines.map((line, i) => <li key={i}>{richText(line.replace(bullet, ''), openSpot, spotIds)}</li>)}</ul>;
    }
    return <p key={index}>{richText(block, openSpot, spotIds)}</p>;
  });
}
function SessionCards({ sessions, open }: { sessions: SessionRecommendations; open: TripActions['openMention'] }) {
  const { locale, style, windows } = sessions;
  const french = locale === 'fr-FR';
  const heading = french ? 'Créneaux à regarder' : 'Sessions to check';
  const day = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', weekday: 'short', timeZone: 'UTC' });
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  const measurement = (value: number | null, unit: string) => value == null ? '—' : number.format(value) + ' ' + unit;
  return (
    <section className="session-cards" aria-label={heading}>
      <header><h3>{heading}</h3><span>{french ? 'Heure locale' : 'Local time'}</span></header>
      {windows.map(({ spotId, spotName, date, localHours, startTime, sample }) => {
        const wave = { label: french ? 'Vagues au large' : 'Offshore waves', value: measurement(sample.waveM, 'm') };
        const swell = { label: french ? 'Houle' : 'Swell', value: measurement(sample.swellSeconds, 's'), detail: sample.swellFrom };
        const wind = { label: french ? 'Vent' : 'Wind', value: measurement(sample.windKn, 'kn'), detail: sample.windFrom };
        const gusts = { label: french ? 'Rafales' : 'Gusts', value: measurement(sample.gustKn, 'kn') };
        const metrics: { label: string; value: string; detail?: string }[] = style === 'freeride'
          ? [wind, gusts] : style === 'wave' ? [wind, gusts, wave, swell] : [wave, swell, wind];
        return (
          <button key={spotId} type="button" className="session-card" onClick={() => open(spotId, startTime)}>
            <span className="session-card-title"><strong>{spotName}</strong><ArrowUpRight size={16} /></span>
            <span className="session-card-time"><time dateTime={date}>{day.format(new Date(date + 'T12:00Z'))}</time><strong>{localHours}</strong></span>
            <span className="session-card-metrics">
              {metrics.map(({ label, value, detail }) => (
                <span key={label}><small>{label}</small><strong>{value}{detail ? ' · ' + detail : ''}</strong></span>
              ))}
            </span>
          </button>
        );
      })}
      <small>{french ? 'Prévisions au début du créneau' : 'Forecast at the start of each session'}</small>
    </section>
  );
}
function ForecastCard({ card, open }: { card: ForecastAnswer; open?: () => void }) {
  const [date, hour] = card.localTime?.split(' ') ?? [];
  return (
    <section className="forecast-answer" aria-label={card.metric + ' at ' + card.spotName}>
      <span>{card.metric === 'Swell' ? 'Swell period' : card.metric}{card.stale ? ' · Last model reading' : ''}</span>
      <strong>{card.value ?? 'Unavailable'}</strong>
      <small>
        {[card.detail, date && hour ? dateLabel(date) + ', ' + hour + ' local' : undefined].filter(Boolean).join(' · ')}
      </small>
      <div>
        {open && <button type="button" onClick={open}>Open hourly {card.metric.toLowerCase()} <ArrowUpRight size={14} /></button>}
        {card.source && <a href={card.source.url}>{card.source.label} ↗</a>}
      </div>
    </section>
  );
}
export interface ConversationProps {
  messages: Message[];
  saveMessages: (m: Message[], route?: Stop[]) => void;
  draft: string;
  setDraft: (v: string) => void;
}
export interface TripActions {
  saveTrip: () => void;
  tripSaved: boolean;
  updateTrip: boolean;
  focusComposer: boolean;
  openStop: (id: string) => void;
  openMention: (id: string, time?: string) => void;
  resetConversation: () => void;
  /** Set when the assistant needs sign-in. Starts Google sign-in. */
  signInToChat?: () => void;
}
export function Planner({
  children,
  spot,
  profile,
  when,
  forecastTime,
  view,
  openForecast,
  route,
  saveTrip,
  tripSaved,
  updateTrip,
  focusComposer,
  openStop,
  openMention,
  resetConversation,
  signInToChat,
  messages: history,
  saveMessages: save,
  draft: value,
  setDraft: input,
}: ConversationProps & TripActions & {
  children: React.ReactNode;
  spot?: Spot;
  profile: RidingPreferences;
  when: Selection;
  forecastTime?: string;
  view: ChatView;
  openForecast?: (metric: Metric, time?: string) => void;
  route: Stop[];
}) {
  const [reply, write] = useState(''),
    [busy, wait] = useState(false),
    [stages, setStages] = useState<ChatStage[]>([]),
    [error, fail] = useState('');
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  const composer = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!focusComposer) return;
    const frame = requestAnimationFrame(() => composer.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(frame);
  }, [focusComposer]);
  const sailing = profile.activity === 'windsurf';
  const firstQuestion = sailing ? 'When is the next windy day?' : 'Would tomorrow morning be better?';
  const scroll = useRef<HTMLDivElement>(null),
    scrollPosition = useRef(0),
    follow = useRef(false);
  useLayoutEffect(() => {
    const el = scroll.current;
    if (el && follow.current) {
      el.scrollTop = el.scrollHeight;
      scrollPosition.current = el.scrollTop;
    }
  }, [reply, history, route, error, stages]);
  async function ask(q: string, retry = false, action?: 'compare-weekend') {
    if (!q.trim() || abort.current) return;
    follow.current = true;
    const request = (retry ? history.at(-1)?.request : undefined) ?? {
      spotId: spot?.id,
      personalName: spot?.origin === 'personal' ? spot.name : undefined,
      personalTimezone: spot?.origin === 'personal' ? spot.timezone : undefined,
      profile, when, forecastTime, view, action, route,
    };
    const msgs = retry
      ? history
      : [...history, { role: 'user' as const, content: q, request }];
    save(msgs);
    if (!retry) input('');
    write('');
    fail('');
    setStages([]);
    wait(true);
    const c = new AbortController();
    abort.current = c;
    try {
      const r = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...await assistantHeaders() },
        signal: c.signal,
        body: JSON.stringify({
          messages: msgs.slice(-10).map(({ role, content, card, sessions }) => {
            const forecast = card?.value ? ['Forecast ' + card.metric.toLowerCase() + ' at ' + card.spotName + ': ' +
              card.value + (card.localTime ? ' at ' + card.localTime + ' local.' : '.')] : [];
            const windows = sessions?.windows.map((w) => `${w.spotName} · ${w.date} · ${w.localHours} local`) ?? [];
            return { role, content: [content, ...forecast, ...windows].filter(Boolean).join('\n').slice(0, 6000) };
          }),
          ...request,
        }),
      });
      if (!r.ok)
        throw Error(
          r.status === 401
            ? 'Sign in to use the assistant.'
            : r.status === 503
            ? 'Chat is unavailable.'
            : r.status === 429
              ? 'Please retry in a minute.'
              : 'Could not load reply.',
        );
      const reader = r.body!.pipeThrough(new TextDecoderStream()).getReader();
      let card: ForecastAnswer | undefined, spotIds: string[] | undefined;
      let sessions: SessionRecommendations | undefined;
      let pendingRoute: Stop[] | undefined;
      let buffer = '',
        text = '',
        done = false;
      while (true) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += chunk.value;
        const lines = buffer.split('\n');
        buffer = lines.pop()!;
        for (const l of lines) {
          const e = JSON.parse(l);
          if (e.error) throw Error(e.error);
          if (e.text) {
            text += e.text;
            write(text);
          }
          if (e.stage) setStages((all) => all.at(-1) === e.stage ? all : [...all, e.stage]);
          if (e.card?.kind === 'forecast') card = e.card;
          if (Array.isArray(e.spotIds)) spotIds = e.spotIds;
          if (Array.isArray(e.sessions?.windows)) sessions = e.sessions;
          if (Array.isArray(e.route)) pendingRoute = e.route;
          if (e.done) done = true;
        }
      }
      if (!done) throw Error('Reply interrupted.');
      if (c.signal.aborted) return;
      save([...msgs, { role: 'assistant', content: text, card, spotIds, sessions }], pendingRoute);
      write('');
    } catch (e) {
      if (!c.signal.aborted) {
        write('');
        fail((e as Error).message);
      }
    } finally {
      if (abort.current === c) abort.current = null;
      if (!c.signal.aborted) wait(false);
    }
  }
  return (
    <section className="planner">
      <div
        className="panel-scroll"
        ref={scroll}
        onScroll={(e) => {
          const el = e.currentTarget;
          if (el.scrollTop === scrollPosition.current) return;
          scrollPosition.current = el.scrollTop;
          follow.current =
            el.scrollHeight - el.clientHeight - el.scrollTop < 60;
        }}
      >
        {children}
        <div className="thread" aria-live="polite">
          {history.map((m, i) => m.role === 'user' ? (
            <p key={i} className="user">{m.content}</p>
          ) : (
            <div key={i} className="assistant">
              {replyBlocks(m.content, openMention, m.spotIds)}
              {m.card && <ForecastCard card={m.card} open={m.card.spotId === spot?.id && openForecast
                ? () => { if (m.card) openForecast(m.card.metric, m.card.time); }
                : undefined} />}
              {m.sessions && <SessionCards sessions={m.sessions} open={openMention} />}
            </div>
          ))}
          {busy && (reply ? <p role="status">{richText(reply)}</p> : (
            <div className="chat-progress">
              <p role="status"><span className="chat-signal" aria-hidden="true" />
                {stages.at(-1) ?? 'Checking…'}
              </p>
              {stages.length > 0 && (
                <details>
                  <summary>Activity</summary>
                  <ul>{stages.map((stage, i) => <li key={i}>{stage}</li>)}</ul>
                </details>
              )}
            </div>
          ))}
          {(error || (!busy && history.at(-1)?.role === 'user')) && (
            <p role="alert">
              {error || 'Reply interrupted.'}{' '}
              <button onClick={() => ask(history.at(-1)!.content, true)}>
                Retry
              </button>
            </p>
          )}
          {route.length > 0 && (
            <section className="trip">
              <div className="trip-header">
                <h3>{tripTitle(route)}</h3>
                <button type="button" className="save-trip" disabled={tripSaved} onClick={saveTrip}>
                  {tripSaved ? <Check size={14} /> : <Bookmark size={14} />}
                  {tripSaved ? 'Saved' : updateTrip ? 'Update saved trip' : 'Save trip'}
                </button>
              </div>
              <div className="trip-date">{tripDates(route)}{isPast(route) ? ' · Past trip' : ''}</div>
              <ol>
                {route.map((s) => (
                  <li key={s.id}>
                    <button type="button" className="trip-stop" onClick={() => openStop(s.id)}>
                      {spots.find((x) => x.id === s.id)?.name}
                    </button>
                    <small>
                      Stay ·{' '}
                      {dateLabel(s.date)}
                      {s.endDate && s.endDate !== s.date
                        ? ' – ' + dateLabel(s.endDate)
                        : ''}
                    </small>
                    <span className="trip-session">
                      {s.sessionDate && /^\d/.test(s.window)
                        ? 'Best window · ' + dateLabel(s.sessionDate) + ', ' + s.window + ' local'
                        : s.window}
                    </span>
                    {s.reason}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      </div>
      {signInToChat ? <div className="compose chat-locked" role="group" aria-label="Tidefolk assistant">
        <p><strong>Ask Tidefolk</strong> about conditions, best windows and trips once you sign in.</p>
        <button type="button" className="plan-trip" onClick={signInToChat}>Sign in with Google</button>
      </div> : <div className="compose">
        <div className="suggestions">
          {spot && !route.length &&
            (!history.length ||
              history.some(
                (m) =>
                  m.role === 'user' &&
                  /morning|conditions|forecast|surf|wind/i.test(m.content),
              )) && (
              <button
                className="suggestion"
                disabled={busy}
                aria-label={history.length ? 'Make it a weekend trip' : firstQuestion}
                onClick={() =>
                  ask(history.length ? 'Make it a weekend trip' : firstQuestion)
                }
              >
                <CornerDownRight size={14} />{' '}
                {history.length ? 'Make it a weekend trip' : sailing ? 'Next windy day?' : 'Tomorrow morning?'}
              </button>
            )}
          {spot && !history.length && !route.length && (
            <button className="suggestion" disabled={busy}
              onClick={() => ask('Best conditions this weekend?', false, 'compare-weekend')}>
              Best this weekend?
            </button>
          )}
        </div>
        {(history.length > 0 || route.length > 0) && !busy && (
          <button
            className="clear-chat"
            onClick={() => {
              resetConversation();
              write('');
              fail('');
            }}
          >
            New conversation
          </button>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(value);
          }}
        >
          <textarea
            ref={composer}
            rows={2}
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                ask(value);
              }
            }}
            maxLength={1800}
            aria-label="Ask Tidefolk"
            placeholder={spot
              ? sailing ? 'Ask about wind or sailing…' : 'Ask about the surf…'
              : sailing ? 'Where are you thinking of windsurfing?' : 'Where are you thinking of surfing?'}
            value={value}
            onChange={(e) => input(e.target.value)}
          />
          <button disabled={busy} aria-label="Send">
            <ArrowUp size={18} />
          </button>
        </form>
      </div>}
    </section>
  );
}
