import { ArrowRight, Bookmark, MapPin, Plus, Route, UserRound, X } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Spot } from './types';
import { isPast, tripDates, type SavedTrip } from './savedTrips';
import { profileNames } from './ProfileEditor';
import { AlertButton } from './AlertButton';
import type { useSpotAlerts } from './spotAlerts';

export function Library({
  bookmarks, drafts, trips, section, setSection, openSpot, openTrip, alerts, openAlert, plan, discover, close,
  accountPanel, loadingPlaces, accountError, guest,
}: {
  bookmarks: Spot[];
  drafts: SavedTrip[];
  trips: SavedTrip[];
  section: 'Places' | 'Trips' | 'Account';
  setSection: (value: 'Places' | 'Trips' | 'Account') => void;
  accountPanel: ReactNode;
  loadingPlaces: boolean;
  accountError: string;
  guest: boolean;
  openSpot: (spot: Spot) => void;
  openTrip: (trip: SavedTrip) => void;
  alerts: Pick<ReturnType<typeof useSpotAlerts>, 'preferences' | 'statuses' | 'permission' | 'requestPermission' | 'toggle'>;
  openAlert: (spot: Spot, time: string) => void;
  plan: () => void;
  discover: () => void;
  close: () => void;
}) {
  const upcoming = trips.filter((trip) => !isPast(trip.stops));
  const past = trips.filter((trip) => isPast(trip.stops));
  const groups = [
    { label: 'Drafts', trips: drafts },
    { label: 'Upcoming', trips: upcoming },
    { label: 'Past trips', trips: past },
  ];
  return (
    <aside className="index library" aria-label="Library">
      <header>
        <h2>Your library</h2>
        <button aria-label="Close library" onClick={close}><X size={18} /></button>
      </header>
      <div className="library-tabs" role="group" aria-label="Library sections">
        {(['Places', 'Trips', 'Account'] as const).map((item) => (
          <button key={item} type="button" aria-pressed={section === item} onClick={() => setSection(item)}>
            {item === 'Places' ? <Bookmark size={15} /> : item === 'Trips' ? <Route size={15} /> : <UserRound size={15} />}
            {item}
          </button>
        ))}
      </div>
      {section === 'Account' ? accountPanel : section === 'Places' ? (
        <div className="rows library-content">
          {guest && bookmarks.length > 0 && <p className="library-empty-note">Saved in this browser</p>}
          {accountError && <p className="account-error" role="alert">{accountError}{' '}
            <button className="text-action" type="button" onClick={() => setSection('Account')}>Open account</button></p>}
          {loadingPlaces && !bookmarks.length && !accountError && <p role="status">Loading your places…</p>}
          {bookmarks.map((spot) => {
            const style = alerts.preferences[spot.id];
            const state = alerts.statuses[spot.id];
            const upcoming = state && state !== 'unavailable' ? state : undefined;
            return (
              <div className="library-place" key={spot.id}>
                <div className="library-place-heading">
                  <button className="row library-row" onClick={() => openSpot(spot)}>
                    <span className="library-icon"><MapPin size={16} /></span>
                    <span><strong>{spot.name}</strong><small>{[spot.region, spot.country].filter(Boolean).join(' · ')}</small></span>
                    <ArrowRight size={15} />
                  </button>
                  <AlertButton name={spot.name} active={!!style} disabled={loadingPlaces} toggle={() => alerts.toggle(spot)} />
                </div>
                {style && <div className="library-alert-status">
                  <span>{profileNames[style]} alert</span>
                  {upcoming
                    ? <button type="button" onClick={() => openAlert(spot, upcoming.start)}>{upcoming.label} <ArrowRight size={13} /></button>
                    : <small>{state === undefined ? 'Checking forecast…' : state === 'unavailable' ? 'Fresh forecast unavailable' : 'No matching window in the next 7 days'}</small>}
                </div>}
              </div>
            );
          })}
          {bookmarks.some((spot) => alerts.preferences[spot.id]) && <div className="library-alert-help">
            <p>Alerts check the next 7 days while Tidefolk is open.</p>
            {alerts.permission === 'default' && <button type="button" className="text-action" onClick={alerts.requestPermission}>Enable device notifications</button>}
            {alerts.permission === 'denied' && <p>Allow browser notifications for this site to receive device alerts.</p>}
          </div>}
          {!bookmarks.length && !loadingPlaces && (
            <div className="library-empty">
              <Bookmark size={22} />
              <strong>Keep your favourite breaks here</strong>
              <p>Open a break and tap its bookmark to save it to your map.</p>
              <button className="text-action" onClick={discover}>Open lists <ArrowRight size={15} /></button>
            </div>
          )}
        </div>
      ) : (
        <div className="library-content">
          <button className="plan-trip" onClick={plan}><Plus size={17} /> Plan a trip</button>
          {!trips.length && !drafts.length && (
            <p className="library-empty-note">Trip conversations and itineraries appear here as you plan.</p>
          )}
          {groups.filter((group) => group.trips.length > 0).map((group) => (
            <section key={group.label} aria-label={group.label} className="library-group">
              <h3>{group.label}</h3>
              {group.trips.map((trip) => (
                <button className="row library-row" key={trip.id} onClick={() => openTrip(trip)}>
                  <span className="library-icon"><Route size={16} /></span>
                  <span>
                    <strong>{trip.title}</strong>
                    <small>
                      {trip.stops.length > 0
                        ? tripDates(trip.stops) + ' · ' + trip.stops.length + (trip.stops.length === 1 ? ' stop' : ' stops')
                        : 'Continue planning'}
                      {trip.style && ' · ' + profileNames[trip.style]}
                    </small>
                  </span>
                  <ArrowRight size={15} />
                </button>
              ))}
            </section>
          ))}
        </div>
      )}
    </aside>
  );
}
