import { useEffect, useState } from 'react';
import { ArrowUpRight, Flag, MapPin } from 'lucide-react';
import { featuredEvent, type TourId, type TourResults, type TourSeason, type TourTable } from './tours';
import { dateLabel } from './savedTrips';

function poll(refresh: () => Promise<void>, controller: AbortController) {
  let timer: number;
  async function next() {
    await refresh();
    if (!controller.signal.aborted) timer = window.setTimeout(next, 5 * 60_000);
  }
  void next();
  return () => { controller.abort(); window.clearTimeout(timer); };
}

export function useTour(tour?: TourId) {
  const [seasons, setSeasons] = useState<Partial<Record<TourId, TourSeason | null>>>({});
  useEffect(() => {
    if (!tour) return;
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch('/api/tours?series=' + tour, { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(50_000)]) });
        if (!response.ok) throw new Error('Tour unavailable');
        const season: TourSeason = await response.json();
        if (!controller.signal.aborted) setSeasons((all) => ({ ...all, [tour!]: season }));
      } catch {
        if (!controller.signal.aborted) setSeasons((all) => ({ ...all, [tour!]: all[tour!] ?? null }));
      }
    }
    return poll(refresh, controller);
  }, [tour]);
  return tour ? seasons[tour] : undefined;
}

function ResultsTable({ tables }: { tables: TourTable[] }) {
  const [division, choose] = useState('');
  const table = tables.find((item) => item.name === division) ?? tables[0];
  if (!table) return null;
  return (
    <div className="tour-results-table">
      {tables.length > 1 && <label>Division <select value={table.name} onChange={(event) => choose(event.target.value)}>
        {tables.map((entry) => <option key={entry.name}>{entry.name}</option>)}
      </select></label>}
      {table.rows.length ? <table aria-label={table.name + ' results'}>
        <thead><tr><th scope="col">Rank</th><th scope="col">Athlete</th><th scope="col">Points</th></tr></thead>
        <tbody>{table.rows.map(({ rank, name, points }) => <tr key={rank + '-' + name}>
          <td>{rank}</td><td>{name}</td><td>{points?.toLocaleString('en-GB') ?? '—'}</td>
        </tr>)}</tbody>
      </table> : <p>Results are pending for this division.</p>}
      <a href={table.source}>Full results <ArrowUpRight size={13} /></a>
    </div>
  );
}

export function TourBoard({ tour, season, showVenue }: {
  tour: TourId; season?: TourSeason | null; showVenue: (id: string) => void;
}) {
  const [tab, chooseTab] = useState<'events' | 'standings'>('events');
  const [eventId, chooseEvent] = useState('');
  const [results, setResults] = useState<{ id: string; data: TourResults | null }>();
  const feature = season && featuredEvent(season.events);
  const event = season?.events.find((entry) => entry.id === eventId) ??
    (feature && feature.status !== 'Upcoming' ? feature : season?.events.findLast((entry) => entry.status === 'Completed') ?? feature);
  const selectedId = event?.id;
  useEffect(() => {
    if (tab !== 'events' || !selectedId) return;
    const controller = new AbortController();
    async function refresh() {
      try {
        const response = await fetch('/api/tours?' + new URLSearchParams({ series: tour, event: selectedId! }),
          { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(50_000)]) });
        if (!response.ok) throw new Error('Event unavailable');
        const data: TourResults = await response.json();
        if (!controller.signal.aborted) setResults({ id: selectedId!, data });
      } catch {
        if (!controller.signal.aborted) setResults((previous) => previous?.id === selectedId && previous?.data
          ? previous : { id: selectedId!, data: null });
      }
    }
    return poll(refresh, controller);
  }, [tour, selectedId, tab]);
  if (!season) return <p className="tour-notice">{season === null ? 'Tour data is temporarily unavailable.' : 'Loading tour calendar…'}</p>;
  const result = results?.id === event?.id ? results?.data : undefined;
  return (
    <div className="tour-board">
      {feature && <div className="tour-feature">
        <span className="tour-status"><Flag size={14} />{feature.status === 'Completed' ? 'Latest event' : feature.status === 'Upcoming' ? 'Next event' : feature.status}</span>
        <strong>{feature.name}</strong>
        <span>{[feature.location, dateLabel(feature.start) + ' – ' + dateLabel(feature.end)].filter(Boolean).join(' · ')}</span>
        {feature.spotId && <button className="text-action" onClick={() => showVenue(feature.spotId!)}><MapPin size={14} /> Show on map</button>}
      </div>}
      <div className="tour-tabs" role="group" aria-label="Competition results">
        <button aria-pressed={tab === 'events'} onClick={() => chooseTab('events')}>Event results</button>
        <button aria-pressed={tab === 'standings'} onClick={() => chooseTab('standings')}>Season standings</button>
      </div>
      {tab === 'standings' ? <ResultsTable tables={season.standings} /> : event && (
        <div className="tour-event-results">
          <label>Event <select value={event.id} onChange={(e) => chooseEvent(e.target.value)}>
            {season.events.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select></label>
          {event.spotId && event.id !== feature?.id && <button className="text-action" onClick={() => showVenue(event.spotId!)}><MapPin size={14} /> Show venue</button>}
          {result?.tables.length ? <ResultsTable key={event.id} tables={result.tables} />
            : <div className="tour-notice">
              <p>{result === undefined ? 'Loading results…' : result === null ? 'Results are temporarily unavailable.' : 'Official results are pending.'}</p>
              <a href={result?.source ?? event.source}>Official event <ArrowUpRight size={13} /></a>
            </div>}
        </div>
      )}
      <div className="tour-source"><a href={season.source}>Official calendar <ArrowUpRight size={13} /></a>
        <small>Checked {new Date(season.fetchedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>
      </div>
    </div>
  );
}
