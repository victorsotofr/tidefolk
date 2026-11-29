import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Search as Icon, LocateFixed, ArrowUpRight } from 'lucide-react';
import { spots, spotPlaces } from './catalogue';
import { normalize, searchSpots } from './spotSearch';
import type { Activity, Spot } from './types';
export function Search({
  choose,
  locate,
  activity,
  personal,
}: {
  choose: (s: Spot) => void;
  locate: (lon: number, lat: number, name: string, timezone?: string) => void;
  activity: Activity;
  personal: Spot[];
}) {
  const [q, set] = useState(''),
    [active, index] = useState(0),
    [focused, focus] = useState(false),
    [cities, setCities] = useState<
      { name: string; country: string; latitude: number; longitude: number; timezone?: string }[]
    >([]),
    [msg, status] = useState('');
  const resultsId = useId();
  const locationRequest = useRef(0);
  const needle = normalize(q.trim());
  const coordinates = /^(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)$/.exec(needle);
  const [lat, lon] = coordinates ? coordinates.slice(1).map(Number) : [NaN, NaN];
  const coordinateQuery = Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  const found = useMemo(() => searchSpots([...spots, ...personal], needle, activity), [needle, activity, personal]);
  useEffect(() => {
    setCities([]);
    index(0);
    status('');
    if (needle.length < 2 || !focused || coordinateQuery) return;
    const c = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const r = await fetch(
          'https://geocoding-api.open-meteo.com/v1/search?count=5&name=' +
            encodeURIComponent(needle),
          { signal: c.signal },
        );
        const places = (await r.json()).results ?? [];
        if (c.signal.aborted) return;
        setCities(places);
        if (!places.length && !found.length) status('No places found');
      } catch {
        if (!c.signal.aborted && !found.length)
          status('Place search unavailable');
      }
    }, 280);
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [needle, focused, activity, coordinateQuery, found.length]);
  const best = found[0];
  const nearbyActivity = best?.activities.includes(activity) ? activity : best?.activities[0];
  const nearby =
    needle && best && (normalize(best.name).startsWith(needle) || found.length < 3)
      ? spots
          .filter((s) => nearbyActivity && s.activities.includes(nearbyActivity) &&
            !found.includes(s) && s.region === best.region)
          .slice(0, 3)
      : [];
  const rows = [
    ...(coordinateQuery ? [{ title: 'Map coordinates', sub: needle, group: 'Places',
      run: () => locate(lon, lat, needle) }] : []),
    ...found.slice(0, 40).map((s) => ({
      title: s.name,
      sub: s.origin === 'personal' ? 'Personal spot' : spotPlaces[s.id] + ' · ' + s.country,
      group: s.activities.includes(activity)
        ? (activity === 'surf' ? 'Surf spots' : 'Windsurf spots')
        : 'Other activities',
      run: () => choose(s),
    })),
    ...nearby.map((s) => ({
      title: s.name,
      sub: spotPlaces[s.id],
      group: 'Nearby in ' + s.region,
      run: () => choose(s),
    })),
    ...cities.map((c) => ({
      title: c.name,
      sub: c.country,
      group: 'Places',
      run: () => locate(c.longitude, c.latitude, c.name, c.timezone),
    })),
  ];
  const expanded = focused && rows.length > 0;
  useEffect(() => {
    if (expanded && active > 0)
      document.getElementById(resultsId + '-' + active)?.scrollIntoView({ block: 'nearest' });
  }, [expanded, active, resultsId]);
  function pick(i: number) {
    locationRequest.current++;
    focus(false);
    rows[i]?.run();
    set('');
  }
  return (
    <div
      className="searchwrap"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) focus(false);
      }}
    >
      <div className="search">
        <Icon size={18} />
        <input
          role="combobox"
          aria-label="Search a spot or place"
          aria-controls={expanded ? resultsId : undefined}
          aria-expanded={expanded}
          aria-autocomplete="list"
          aria-activedescendant={expanded && rows[active] ? resultsId + '-' + active : undefined}
          placeholder="Search a spot or place"
          onFocus={() => focus(true)}
          value={q}
          onChange={(e) => {
            locationRequest.current++;
            index(0);
            focus(true);
            set(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              index(
                Math.max(
                  0,
                  Math.min(
                    rows.length - 1,
                    active + (e.key === 'ArrowDown' ? 1 : -1),
                  ),
                ),
              );
            }
            if (e.key === 'Enter' && expanded && rows[active]) {
              e.preventDefault();
              pick(active);
            }
            if (e.key === 'Escape') {
              locationRequest.current++;
              e.stopPropagation();
              focus(false);
              set('');
            }
          }}
        />
        <button
          aria-label="Use my location"
          onClick={() => {
            if (!navigator.geolocation) {
              status('Location unavailable. Search for a place.');
              return;
            }
            const request = ++locationRequest.current;
            navigator.geolocation.getCurrentPosition(
              (p) => {
                if (request !== locationRequest.current) return;
                set('');
                locate(p.coords.longitude, p.coords.latitude, 'Your location');
              },
              () => { if (request === locationRequest.current) status('Location unavailable. Search for a place.'); },
            );
          }}
        >
          <LocateFixed size={19} />
        </button>
      </div>
      {expanded && (
        <div className="results" role="listbox" aria-label="Search results" id={resultsId}>
          {rows.map((r, i) => (
            <div key={r.group + r.title + i} role="presentation">
              {rows[i - 1]?.group !== r.group && <h4 aria-hidden="true">{r.group}</h4>}
              <button
                className={i === active ? 'active' : ''}
                id={resultsId + '-' + i}
                role="option"
                aria-selected={i === active}
                aria-label={r.title + ' · ' + r.sub + ' · ' + r.group}
                tabIndex={-1}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(i)}
              >
                {r.title}
                <small>{r.sub}</small>
                <ArrowUpRight size={15} />
              </button>
            </div>
          ))}
        </div>
      )}
      {msg && (
        <div className="notice" role="status">
          {msg}
        </div>
      )}
    </div>
  );
}
