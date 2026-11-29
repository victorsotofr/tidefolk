import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, Bookmark, List, LocateFixed, X } from 'lucide-react';
import { spots, spotPlaces } from './catalogue';
import type { Reading } from './conditions';
import type { FollowedList } from './followedLists';
import { distanceKm, distanceLabel } from './nearby';
import type { Spot } from './types';
import { TourBoard } from './TourBoard';
import type { TourSeason } from './tours';
type Location = { lat: number; lon: number };

export function MapLists({
  active, lists, openList, close, listed, goBack, openSpot, readings, origin, setOrigin, personal, season, showVenue,
}: {
  active?: FollowedList;
  lists: FollowedList[];
  listed?: FollowedList;
  openList: (list: FollowedList) => void;
  close: () => void;
  goBack: () => void;
  openSpot: (spot: Spot) => void;
  readings: Record<string, Reading>;
  origin?: Location;
  setOrigin: (location?: Location) => void;
  personal: Spot[];
  season?: TourSeason | null;
  showVenue: (id: string) => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), [listed?.id]);
  return (
    <aside className="index map-menu following-panel" id="map-lists" aria-label={listed?.name ?? 'Lists'}>
      <header>
        {listed && (
          <button className="following-back" aria-label="Back to lists" onClick={goBack}>
            <ArrowLeft size={17} />
          </button>
        )}
        <h2 ref={title} tabIndex={-1}>{listed?.name ?? 'Lists'}</h2>
        <button aria-label="Close lists" onClick={close}><X size={18} /></button>
      </header>
      {listed ? (
        <>
          {listed.tour && <TourBoard key={listed.tour} tour={listed.tour} season={season} showVenue={showVenue} />}
          <ListSpots key={listed.id} list={listed} openSpot={openSpot} readings={readings} origin={origin} setOrigin={setOrigin} personal={personal} />
        </>
      ) : (
        <div className="rows">
          {lists.map((list) => (
            <button className="row following-list" key={list.id} onClick={() => openList(list)}>
              <span className="following-icon">{list.id === 'saved' ? <Bookmark size={17} /> : <List size={17} />}</span>
              <span>
                <strong>{list.name}</strong>
                <small>{list.byline} · {list.spotIds.length} {list.spotIds.length === 1 ? 'spot' : 'spots'}</small>
              </span>
              {active?.id === list.id ? <span className="following-active">On map</span> : <ArrowRight size={16} />}
            </button>
          ))}
        </div>
      )}
    </aside>
  );
}

function ListSpots({ list, openSpot, readings, origin, setOrigin, personal }: {
  list: FollowedList;
  openSpot: (spot: Spot) => void;
  readings: Record<string, Reading>;
  origin?: Location;
  setOrigin: (location?: Location) => void;
  personal: Spot[];
}) {
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState('');
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const rows = list.spotIds.flatMap((id) => {
    const spot = personal.find((entry) => entry.id === id) ?? spots.find((entry) => entry.id === id);
    return spot ? [{ spot, distance: origin ? distanceKm(origin, spot) : undefined }] : [];
  });
  if (origin) rows.sort((a, b) => a.distance! - b.distance!);
  function locate() {
    if (origin) {
      setOrigin(undefined);
      return;
    }
    setNotice('');
    if (!navigator.geolocation) {
      setNotice('Location unavailable.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (!mounted.current) return;
        setOrigin({ lat: coords.latitude, lon: coords.longitude });
        setLocating(false);
      },
      () => {
        if (!mounted.current) return;
        setNotice('Location unavailable.');
        setLocating(false);
      },
      { timeout: 10000 },
    );
  }
  return (
    <>
      <div className="following-meta">
        <span>{list.byline}</span>
        <button type="button" aria-pressed={!!origin} disabled={locating} onClick={locate}>
          <LocateFixed size={15} />
          {locating ? 'Locating…' : 'Near me'}
        </button>
      </div>
      {notice && <p className="following-notice" role="status">{notice}</p>}
      <div className="rows">
        {!rows.length && <p>Bookmark a break to add it to Saved.</p>}
        {rows.map(({ spot, distance }) => (
          <button className="row" key={spot.id} onClick={() => openSpot(spot)}>
            <span>
              <strong>{spot.name}</strong>
              <small>{spot.origin === 'personal' ? spot.region : spotPlaces[spot.id] + ' · ' + (readings[spot.id]?.label ?? spot.country)}</small>
            </span>
            {distance !== undefined && <small className="following-distance">{distanceLabel(distance)}</small>}
            <ArrowUpRight size={15} />
          </button>
        ))}
      </div>
      {list.source && <a className="following-source" href={list.source.url}>{list.source.label} ↗</a>}
    </>
  );
}
