import { Planner } from './Planner';
import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import {
  X,
  Compass,
  Layers,
  LibraryBig,
  ArrowUpRight,
  SlidersHorizontal,
  MapPinPlus,
  UserRound,
} from 'lucide-react';
import { AtlasMap, type Target } from './Map';
import { Search } from './Search';
import { SpotPanel } from './SpotPanel';
import { spots, spotPlaces } from './catalogue';
import {
  conditions,
  type Reading,
  type Stop,
  type Selection,
} from './conditions';
import { MapLists } from './MapLists';
import { followedLists, tourList, type FollowedList } from './followedLists';
import { defaults } from './engine';
import { Library } from './Library';
import { AccountPanel, AppStoreLink, LocalRiders, Sponsor } from './AccountPanel';
import { syncDevicePush, useAccountLibrary, useAccountSession, type AccountSession } from './account';
import { ProfileEditor, profileNames } from './ProfileEditor';
import {
  hasTripConversation, isTripStyle, readTripConversations, readTrips,
  stored, localRecords, tripStoragePrefix, persistTrip, persistConversation, tripTitle, type SavedTrip, type TripSession,
} from './savedTrips';
import { nearbyBreaks } from './nearby';
import { personalSpot, personalSpotId } from './personalSpots';
import { readPreferences, useSpotAlerts } from './spotAlerts';
import { useTour } from './TourBoard';
import { featuredEvent } from './tours';
import type { ActiveStyle, Activity, Spot, ForecastSnapshot, Style } from './types';
import { clearLegacyStarter, consumeLaunchIntent } from './launch';
import './style.css';
const EMPTY_SESSION: TripSession = { route: [], messages: [], draft: '' };
const launch = consumeLaunchIntent(location.href);
if (launch.cleaned) history.replaceState(history.state, '', launch.cleaned);
try { clearLegacyStarter(localStorage); } catch {}
// The OAuth return opens Account once. A remount for another account keeps the panel the rider was using.
let openAccountOnLaunch = launch.intent.account;
type Index = '' | 'Breaks' | 'Library' | 'Lists' | 'List spots';
type MapPlace = { lat: number; lon: number; name: string; timezone?: string };
type PinEditor = { phase: 'idle' } | { phase: 'placing'; activity: Activity } |
  { phase: 'naming'; activity: Activity; pin: MapPlace };
const personalKey = 'tidefolk-personal-spots';
const bookmarkPrefix = 'tidefolk-bookmark:';
const personalPrefix = 'tidefolk-personal-spot:';
type PersonalEntry = { id: string; name: string; timezone?: string };
function readPersonal(): PersonalEntry[] {
  const valid = (entry: unknown): entry is PersonalEntry => {
    const spot = entry as PersonalEntry | null;
    return !!spot && typeof spot.id === 'string' && typeof spot.name === 'string' && !!personalSpot(spot.id, spot.name);
  };
  const legacy = stored<unknown>(personalKey, []);
  const merged = new Map((Array.isArray(legacy) ? legacy.filter(valid) : []).map((entry) => [entry.id, entry]));
  for (const [id, entry] of localRecords(personalPrefix)) if (valid(entry) && entry.id === id) merged.set(id, entry);
  return [...merged.values()];
}
function readBookmarks(personal: PersonalEntry[]) {
  const ids = stored<unknown>('tidefolk-favourites', []);
  const bookmarks = new Set<string>(Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []);
  for (const [id, selected] of localRecords(bookmarkPrefix)) {
    if (selected === true) bookmarks.add(id);
    if (selected === false) bookmarks.delete(id);
  }
  return [...bookmarks].filter((id) => spots.some((spot) => spot.id === id) || personal.some((spot) => spot.id === id));
}
function savedActivity(): ActiveStyle {
  const value = stored<{ style?: Style }>('tidefolk-profile', {});
  return value.style === 'freeride' || value.style === 'wave' ? value.style : 'surf';
}
type LibrarySection = 'Places' | 'Trips' | 'Account';
// Close enough that neighbours read as context on desktop. Phones keep a wider view above the bottom sheet.
const spotZoom = () => innerWidth > 740 ? 13 : 12;
function App({ account }: { account: AccountSession }) {
  const accountId = account.id;
  const cloud = useAccountLibrary(accountId);
  const [region, setRegion] = useState(''),
    [breakIds, setBreakIds] = useState<string[]>([]),
    [selected, select] = useState<Spot>(),
    [spotList, setSpotList] = useState<FollowedList>(),
    [listOrigin, setListOrigin] = useState<{ lat: number; lon: number }>(),
    [scope, setScope] = useState(''),
    [target, fly] = useState<Target | null>(null),
    [tab, setTab] = useState<Index>(() => openAccountOnLaunch ? 'Library' : ''),
    [librarySection, setLibrarySection] = useState<LibrarySection>(() => {
      if (openAccountOnLaunch) return 'Account';
      const section = stored<string>('tidefolk-library-section', 'Places');
      return section === 'Trips' || section === 'Account' ? section : 'Places';
    }),
    [editingProfile, editProfile] = useState(false),
    [planning, setPlanning] = useState(false),
    [mapLayer, setMapLayer] = useState<string | null>(() => {
      const value = stored<string | null>('tidefolk-map-mode', null);
      if (value === 'tour') return tourList.id;
      return value === 'saved' || value === 'explore' || followedLists.some((list) => list.id === value) ? value : null;
    }),
    [trips, setTrips] = useState(() => readTrips(accountId)),
    [personalEntries, setPersonal] = useState(readPersonal),
    [localSaved, save] = useState(() => readBookmarks(personalEntries)),
    [activityStyle, setActivityStyle] = useState(savedActivity),
    [when, setWhen] = useState<Selection>('now'),
    [hour, setHour] = useState<string>(),
    [area, setArea] = useState<MapPlace>(),
    [pinEditor, setPinEditor] = useState<PinEditor>({ phase: 'idle' }),
    [listLimit, setListLimit] = useState(60),
    [explored, explore] = useState(''),
    [readings, load] = useState<Record<string, Reading>>({}),
    [data, detail] = useState<ForecastSnapshot>(),
    [sessions, setSessions] = useState(() => readTripConversations(accountId));
  const persistedSessions = useRef(sessions);
  // Keep Account open when signing in or out remounts the app under a different account.
  useEffect(() => { openAccountOnLaunch = tab === 'Library' && librarySection === 'Account'; }, [tab, librarySection]);
  const currentPinEditor = useRef(pinEditor);
  currentPinEditor.current = pinEditor;
  const placingPin = pinEditor.phase === 'placing';
  const newPin = pinEditor.phase === 'naming' ? pinEditor.pin : undefined;
  const session = sessions[scope] ?? EMPTY_SESSION;
  const route = selected || planning ? session.route : EMPTY_SESSION.route;
  const profile = defaults[activityStyle];
  const saved = useMemo(() => accountId ? cloud.data?.places.map(({ spot_id }) => spot_id) ?? [] : localSaved,
    [accountId, cloud.data, localSaved]);
  const browserPersonal = useMemo(() => personalEntries.map(({ id, name, timezone }) => personalSpot(id, name, timezone)!), [personalEntries]);
  const personal = useMemo(() => accountId ? cloud.data?.places.flatMap((row) => {
    const spot = row.personal_name && personalSpot(row.spot_id, row.personal_name, row.personal_timezone ?? undefined);
    return spot ? [spot] : [];
  }) ?? [] : browserPersonal, [accountId, cloud.data, browserPersonal]);
  const bookmarks = useMemo(() => [...spots, ...personal].filter((spot) => saved.includes(spot.id)), [personal, saved]);
  const cloudPreferences = useMemo(() => Object.fromEntries((cloud.data?.places ?? []).flatMap(({ spot_id, alert_style }) =>
    alert_style ? [[spot_id, alert_style] as const] : [])), [cloud.data]);
  const alerts = useSpotAlerts(bookmarks, activityStyle, accountId
    ? { id: accountId, preferences: cloudPreferences, set: cloud.setAlert } : undefined);
  const cloudBusy = !!accountId && (cloud.busy || !cloud.data);
  // The assistant is for signed-in riders whenever sign-in exists.
  const signInToChat = account.configured && !accountId ? () => void account.signIn() : undefined;
  function openAccount() {
    setPinEditor({ phase: 'idle' });
    setLibrarySection('Account');
    setTab('Library');
    editProfile(false);
  }
  const watchingAny = Object.keys(cloudPreferences).length > 0;
  useEffect(() => {
    if (!accountId || !watchingAny || alerts.permission !== 'granted') return;
    const controller = new AbortController();
    void syncDevicePush(controller.signal).catch(() => {});
    return () => controller.abort();
  }, [accountId, watchingAny, alerts.permission]);
  const matchingAlert = bookmarks.some((spot) => alerts.preferences[spot.id] &&
    alerts.statuses[spot.id] && alerts.statuses[spot.id] !== 'unavailable');
  const activityName = profile.activity === 'surf' ? 'Surf' : 'Windsurf';
  const activitySpots = spots.filter((s) => !s.facility && s.activities.includes(profile.activity));
  const activeLayer = mapLayer ?? 'explore';
  const exploring = activeLayer === 'explore';
  const mapList = followedLists.find((list) => list.id === activeLayer);
  const season = useTour(mapList?.tour);
  const competition = season ? featuredEvent(season.events) : undefined;
  const savedList: FollowedList = { id: 'saved', name: 'Saved', byline: accountId ? 'Your places' : 'Saved in this browser', spotIds: saved };
  const activeList = activeLayer === 'saved' ? savedList : mapList;
  const listsOpen = tab === 'Lists' || tab === 'List spots';
  const savedTrip = trips.find((t) => t.id === session.tripId);
  const exploreHeading = useRef<HTMLHeadingElement>(null);
  const tripSaved = !!savedTrip && JSON.stringify(savedTrip.stops) === JSON.stringify(route);
  const drafts = Object.entries(sessions)
    .filter(([key, value]) => hasTripConversation(key, value) &&
      JSON.stringify(trips.find((trip) => trip.id === value.tripId)?.stops) !== JSON.stringify(value.route))
    .map(([key, value]) => ({
      id: key, stops: value.route, style: value.style,
      title: value.route.length ? tripTitle(value.route) : 'Trip conversation',
    }));
  function patchSession(change: Partial<TripSession>, key = scope) {
    setSessions((all) => {
      const { [key]: previous = EMPTY_SESSION, ...rest } = all;
      return { [key]: { ...previous, ...change }, ...rest };
    });
  }
  function saveTrip() {
    if (!route.length) return;
    const trip: SavedTrip = {
      id: savedTrip?.id ?? crypto.randomUUID(),
      title: tripTitle(route),
      stops: route,
      style: session.style ?? activityStyle,
      savedAt: new Date().toISOString(),
    };
    persistTrip(trip, accountId);
    setTrips((all) => [trip, ...all.filter((other) => other.id !== trip.id)]);
    patchSession({ tripId: trip.id });
  }
  function openRegion(r: string, ids: string[] = []) {
    setPinEditor({ phase: 'idle' });
    const s = spots.find((s) => s.region === r)!;
    const multipleRegions = spots.some((spot) => ids.includes(spot.id) && spot.region !== r);
    setRegion(multipleRegions ? s.country : r);
    setBreakIds(ids);
    setArea(undefined);
    setListLimit(60);
    explore(r);
    select(undefined);
    editProfile(false);
    setPlanning(false);
    setTab('Breaks');
    fly({ lon: s.lon, lat: s.lat, zoom: 9 });
  }
  function showSpot(s: Spot) {
    setPinEditor({ phase: 'idle' });
    setRegion(s.region);
    explore(s.region);
    select(s);
    setArea(undefined);
    if (selected?.id !== s.id) setHour(undefined);
    setTab('');
    editProfile(false);
  }
  function openSpot(s: Spot, fromList?: FollowedList) {
    setSpotList(fromList);
    const useCurrent = selected?.id === s.id || route.some((stop) => stop.id === s.id);
    setScope(useCurrent ? scope : 'spot:' + s.id);
    setPlanning(false);
    showSpot(s);
    fly({ lon: s.lon, lat: s.lat, zoom: spotZoom() });
  }
  function openMention(id: string, time?: string) {
    const spot = spots.find((entry) => entry.id === id);
    if (!spot) return;
    setSpotList(undefined);
    setPlanning(false);
    showSpot(spot);
    if (time) setHour(time);
    fly({ lon: spot.lon, lat: spot.lat, zoom: spotZoom() });
  }
  function openTrip(trip: SavedTrip) {
    setPinEditor({ phase: 'idle' });
    setSpotList(undefined);
    const matching = Object.keys(sessions).find((id) =>
      sessions[id].tripId === trip.id &&
      JSON.stringify(sessions[id].route) === JSON.stringify(trip.stops),
    );
    const key = matching ?? (Object.hasOwn(sessions, trip.id) ? trip.id : 'trip:' + crypto.randomUUID());
    if (!Object.hasOwn(sessions, key)) {
      patchSession({ route: trip.stops, tripId: trip.id, style: trip.style }, key);
    }
    if (isTripStyle(trip.style)) setActivityStyle(trip.style);
    setScope(key);
    select(undefined);
    setPlanning(true);
    editProfile(false);
    setTab('');
    fly(null);
  }
  function close() {
    select(undefined);
    setPlanning(false);
    document.querySelector<HTMLButtonElement>(planning ? '.library-trigger' : '.explore-trigger')
      ?.focus({ preventScroll: true });
  }
  useEffect(() => {
    if (tab === 'Breaks') exploreHeading.current?.focus({ preventScroll: true });
  }, [tab]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (newPin || placingPin) {
        setPinEditor({ phase: 'idle' });
        document.querySelector<HTMLButtonElement>('.explore-trigger')?.focus();
      } else if (editingProfile) {
        editProfile(false);
        document.querySelector<HTMLButtonElement>('.profile-trigger')?.focus();
      } else if (tab === 'List spots') {
        setTab('Lists');
      } else if (tab) {
        setTab('');
        const trigger = tab === 'Lists' ? '.lists-trigger' : tab === 'Library' ? '.library-trigger' : '.explore-trigger';
        document.querySelector<HTMLButtonElement>(trigger)?.focus();
      } else if (selected || planning) close();
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [selected, tab, editingProfile, planning, newPin, placingPin]);
  useEffect(() => {
    try {
      localStorage.setItem('tidefolk-profile', JSON.stringify(profile));
    } catch {}
  }, [profile]);
  useEffect(() => {
    for (const [key, session] of Object.entries(sessions)) {
      const previous = persistedSessions.current[key];
      if (session !== previous && (hasTripConversation(key, session) || (previous && hasTripConversation(key, previous)))) {
        persistConversation(key, session, accountId);
      }
    }
    persistedSessions.current = sessions;
  }, [sessions, accountId]);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === null || (!accountId && event.key === 'tidefolk-trips') ||
        event.key.startsWith(tripStoragePrefix(accountId))) setTrips(readTrips(accountId));
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [accountId]);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      const key = event.key;
      if (key === null || key === personalKey || key === 'tidefolk-favourites' ||
        key.startsWith(bookmarkPrefix) || key.startsWith(personalPrefix)) {
        const personal = readPersonal();
        setPersonal(personal);
        save(readBookmarks(personal));
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);
  useEffect(() => {
    try { localStorage.setItem('tidefolk-map-mode', JSON.stringify(mapLayer)); } catch {}
  }, [mapLayer]);
  useEffect(() => {
    try { localStorage.setItem('tidefolk-library-section', JSON.stringify(librarySection)); } catch {}
  }, [librarySection]);
  useEffect(() => {
    let active = true;
    const c = new AbortController();
    load({});
    if (explored)
      fetch(
        '/api/forecast?' +
          new URLSearchParams({
            region: explored,
            profile: JSON.stringify(profile),
            when,
          }),
        { signal: c.signal },
      )
        .then((r) => r.json())
        .then((r) => {
          if (active) load(r);
        })
        .catch(() => {});
    return () => {
      active = false;
      c.abort();
    };
  }, [explored, profile, when]);
  useEffect(() => {
    detail(undefined);
    if (!selected) return;
    const c = new AbortController();
    fetch('/api/forecast?id=' + selected.id, { signal: c.signal })
      .then((r) => r.json())
      .then((d) => {
        if (!c.signal.aborted) detail(d ?? undefined);
      })
      .catch(() => {});
    return () => c.abort();
  }, [selected]);
  const current = data?.spotId === selected?.id ? data : undefined;
  const openBreak = selected?.origin === 'personal' && current?.timezone
    ? personalSpot(selected.id, selected.name, current.timezone) : selected;
  const markers = useMemo(
    () =>
      openBreak && current
        ? {
            ...readings,
            [openBreak.id]: conditions(openBreak, profile, when, current, Date.now(),
              hour ? current.hours.find((reading) => Date.parse(reading.time) === Date.parse(hour)) ?? null : undefined),
          }
        : readings,
    [openBreak, current, profile, when, readings, hour],
  );
  const reading = selected
    ? (hour && !current ? conditions(selected, profile, when, undefined, Date.now(), null)
      : markers[selected.id] ?? conditions(selected, profile, when))
    : undefined;
  const list = area ? nearbyBreaks(area, profile.activity).map(({ spot }) => spot)
    : (breakIds.length ? spots : activitySpots)
      .filter((s) => breakIds.length ? breakIds.includes(s.id) : !region || s.region === region);
  function openMapList(list: FollowedList) {
    setMapLayer(list.id);
    setTab('List spots');
  }
  function showVenue(id: string) {
    const venue = spots.find((item) => item.id === id);
    if (venue) fly({ lon: venue.lon, lat: venue.lat, zoom: 5 });
  }
  function closeLists() {
    setTab('');
    document.querySelector<HTMLButtonElement>('.lists-trigger')?.focus();
  }
  function closeExplore() {
    setTab('');
    document.querySelector<HTMLButtonElement>('.explore-trigger')?.focus();
  }
  function openExplore() {
    setPinEditor({ phase: 'idle' });
    setMapLayer('explore');
    setRegion(area?.name || explored);
    setBreakIds([]);
    setListLimit(60);
    editProfile(false);
    setTab('Breaks');
  }
  function openTripPlanner() {
    setScope('trip:' + crypto.randomUUID());
    setPlanning(true);
    select(undefined);
    setTab('');
    editProfile(false);
  }
  function newConversation() {
    if (planning || route.length || session.tripId) {
      setScope('trip:' + crypto.randomUUID());
    } else {
      patchSession(EMPTY_SESSION);
    }
  }
  function openLibrary() {
    setPinEditor({ phase: 'idle' });
    setTab('Library');
    editProfile(false);
  }
  function setBookmark(id: string, selected: boolean) {
    try { localStorage.setItem(bookmarkPrefix + id, JSON.stringify(selected)); } catch {}
    save((all) => selected ? [...new Set([...all, id])] : all.filter((savedId) => savedId !== id));
  }
  function toggleBookmark(spot: Spot) {
    if (accountId) {
      if (saved.includes(spot.id)) {
        void alerts.stopWatching(spot.id, () => cloud.bookmark(spot, false));
      } else void cloud.bookmark(spot, true);
      return;
    }
    if (saved.includes(spot.id)) {
      alerts.clear(spot.id);
      setBookmark(spot.id, false);
    } else setBookmark(spot.id, true);
  }
  function openAlert(spot: Spot, time: string) {
    const style = alerts.preferences[spot.id];
    if (style) setActivityStyle(style);
    openSpot(spot);
    setHour(time);
  }
  useEffect(() => {
    function openLink(id: unknown, time: unknown) {
      if (typeof time !== 'string' || !Number.isFinite(Date.parse(time))) return;
      const spot = bookmarks.find((entry) => entry.id === id);
      if (spot) openAlert(spot, time);
    }
    const url = new URL(location.href);
    const id = url.searchParams.get('spot');
    if (id && (!accountId || cloud.data)) {
      const time = url.searchParams.get('at');
      const spot = bookmarks.find((entry) => entry.id === id) ?? spots.find((entry) => entry.id === id);
      if (spot) {
        if (time && Number.isFinite(Date.parse(time))) openAlert(spot, time);
        else openSpot(spot);
      }
      url.searchParams.delete('spot');
      url.searchParams.delete('at');
      history.replaceState(history.state, '', url);
    }
    function onNotification(event: MessageEvent) {
      if (event.data?.kind === 'spot-alert') openLink(event.data.spot, event.data.at);
    }
    navigator.serviceWorker?.addEventListener('message', onNotification);
    return () => navigator.serviceWorker?.removeEventListener('message', onNotification);
  }, [accountId, cloud.data, bookmarks, alerts.preferences, scope, selected]);
  function locate(lon: number, lat: number, name: string, timezone?: string) {
    setPinEditor({ phase: 'idle' });
    select(undefined);
    setPlanning(false);
    editProfile(false);
    setArea({ lon, lat, name, timezone });
    setRegion(name);
    setBreakIds([]);
    setListLimit(60);
    setMapLayer('explore');
    fly({ lon, lat, zoom: 9 });
    setTab('Breaks');
  }
  function placePin(lat: number, lon: number) {
    setPinEditor((editor) => editor.phase === 'placing'
      ? { phase: 'naming', activity: editor.activity, pin: { lat, lon, name: '' } } : editor);
  }
  async function savePin(pin: MapPlace) {
    if (pinEditor.phase !== 'naming') return;
    const id = personalSpotId(pin.lat, pin.lon, pinEditor.activity);
    const spot = personalSpot(id, pin.name, pin.timezone);
    if (!spot) return;
    if (accountId) {
      // Navigating away while the save is pending dismisses the editor. Do not pull the rider back.
      const stillNaming = () => {
        const editor = currentPinEditor.current;
        return editor.phase === 'naming' && editor.pin.lat === pin.lat && editor.pin.lon === pin.lon;
      };
      if (!cloudBusy && await cloud.bookmark(spot, true) && stillNaming()) openSpot(spot);
      return;
    }
    const entry = { id, name: spot.name, timezone: pin.timezone };
    try { localStorage.setItem(personalPrefix + id, JSON.stringify(entry)); } catch {}
    setPersonal((all) => [entry, ...all.filter((previous) => previous.id !== id)]);
    setBookmark(id, true);
    openSpot(spot);
  }
  return (
    <>
      <header className="top">
        <a className="brand" href={import.meta.env.BASE_URL}>
          <img src={import.meta.env.BASE_URL + 'favicon.svg'} alt="" />
          tidefolk
        </a>
        <nav aria-label="Atlas controls">
          {account.configured && (accountId
            ? <button className="account-trigger signed-in" type="button" aria-label="Your account" onClick={openAccount}>
                <UserRound size={17} /> <span>Account</span>
              </button>
            : <button className="account-trigger" type="button" disabled={account.busy}
                onClick={() => void account.signIn()}>
                <UserRound size={17} /> <span>{account.busy ? 'Opening Google…' : 'Sign in'}</span>
              </button>)}
          <button className="library-trigger" type="button" aria-label="Library" aria-expanded={tab === 'Library'}
            onClick={() => tab === 'Library' ? setTab('') : openLibrary()}>
            <LibraryBig size={18} /> <span>Library</span>
            {matchingAlert && <span className="library-alert-dot" role="img" aria-label="Upcoming conditions" />}
          </button>
          <button className="profile-trigger" type="button" aria-label={'Riding profile: ' + profileNames[activityStyle]}
            aria-expanded={editingProfile}
            onClick={() => { setPinEditor({ phase: 'idle' }); if (tab) setTab(''); editProfile(!editingProfile); }}>
            <SlidersHorizontal size={17} /> <span>{profileNames[activityStyle]}</span>
          </button>
        </nav>
      </header>
      <main>
        <Sponsor activity={profile.activity} />
        <AppStoreLink />
        <div className="mapcol">
          <AtlasMap
            target={target}
            followedList={mapList}
            competition={competition}
            exploring={exploring}
            bookmarks={saved}
            personal={personal}
            placingPin={placingPin}
            onPin={placePin}
            activity={profile.activity}
            showSwell={activityStyle !== 'freeride'}
            spot={tab ? undefined : selected}
            hour={reading?.hour}
            selectedId={tab ? undefined : selected?.id}
            panelOpen={(!!selected || planning) && !tab}
            readings={markers}
            route={route}
            onSpot={openSpot}
            onRegion={openRegion}
            onExplore={explore}
          />
          <div className="float">
            <Search choose={openSpot} locate={locate} activity={profile.activity} personal={personal} />
            {placingPin && <div className="notice pin-notice" role="status">
              Choose a point on the map.
              <button className="text-action" onClick={() => setPinEditor({ phase: 'idle' })}>Cancel</button>
            </div>}
          </div>
          <div className="map-actions">
            <div className="map-switch" role="group" aria-label="Map layer">
              <button type="button" className="explore-trigger" aria-pressed={exploring}
                aria-expanded={tab === 'Breaks'} aria-controls={tab === 'Breaks' ? 'map-explore' : undefined}
                onClick={() => tab === 'Breaks' && exploring ? closeExplore() : openExplore()}>
                <Compass size={16} /> Explore
              </button>
              <button type="button" className="lists-trigger" aria-expanded={listsOpen} data-active={!exploring}
                aria-controls={listsOpen ? 'map-lists' : undefined}
                onClick={() => {
                  if (listsOpen) closeLists();
                  else { setPinEditor({ phase: 'idle' }); editProfile(false); setTab('Lists'); }
                }}>
                <Layers size={16} /> Lists
              </button>
            </div>
            {tab === 'Breaks' && (
              <aside className="index map-menu" id="map-explore" aria-label="Explore breaks">
                <header>
                  <h2 ref={exploreHeading} tabIndex={-1}>{region || ('Explore ' + activityName.toLowerCase() + ' spots')}</h2>
                  <button aria-label="Close explore" onClick={closeExplore}><X size={18} /></button>
                </header>
                <div className="rows">
                  {list.slice(0, listLimit).map((s) => (
                    <button className="row" key={s.id} onClick={() => openSpot(s)}>
                      <span>
                        <strong>{s.name}</strong>
                        <small>{spotPlaces[s.id]} · {readings[s.id]?.label ?? s.country}</small>
                      </span>
                      <ArrowUpRight size={15} />
                    </button>
                  ))}
                  {!list.length && <p className="library-empty-note">No mapped {activityName.toLowerCase()} spots nearby.</p>}
                </div>
                <div className="map-menu-actions">
                  {list.length > listLimit && <button className="text-action" onClick={() => setListLimit(listLimit + 60)}>Show more</button>}
                  {region && <button className="text-action" onClick={() => { setRegion(''); setBreakIds([]); setArea(undefined); setListLimit(60); }}>
                    All {activityName.toLowerCase()} spots
                  </button>}
                  <button className="text-action" onClick={() => {
                    setPinEditor(area ? { phase: 'naming', activity: profile.activity, pin: area }
                      : { phase: 'placing', activity: profile.activity });
                    setTab('');
                  }}><MapPinPlus size={15} /> Add a spot</button>
                </div>
              </aside>
            )}
            {listsOpen && (
              <MapLists lists={[savedList, ...followedLists]} active={activeList}
                listed={tab === 'List spots' ? activeList : undefined}
                openList={openMapList} goBack={() => setTab('Lists')}
                close={closeLists}
                openSpot={(spot) => openSpot(spot, activeList)}
                readings={markers} origin={listOrigin} setOrigin={setListOrigin}
                personal={personal} season={season} showVenue={showVenue}
              />
            )}
          </div>
        </div>
        {tab === 'Library' && (
          <Library
            section={librarySection} setSection={setLibrarySection}
            bookmarks={bookmarks} alerts={alerts} openAlert={openAlert}
            guest={!accountId}
            loadingPlaces={cloudBusy} accountError={cloud.error}
            accountPanel={<AccountPanel session={account} library={cloud} bookmarks={bookmarks} openSpot={openSpot}
              browserSpots={localSaved.filter((id) => !saved.includes(id)).length}
              importPlaces={() => void cloud.importPlaces([...spots, ...browserPersonal]
                .filter((spot) => localSaved.includes(spot.id) && !saved.includes(spot.id)), readPreferences())} />}
            drafts={drafts} trips={trips} openSpot={openSpot} openTrip={openTrip}
            discover={() => setTab('Lists')}
            plan={openTripPlanner}
            close={() => { setTab(''); document.querySelector<HTMLButtonElement>('.library-trigger')?.focus(); }}
          />
        )}
        {selected && openBreak && reading && (
          <SpotPanel
            key={scope + '|' + selected.id}
            hidden={!!tab}
            messages={session.messages}
            saveMessages={(messages, route) => patchSession(route === undefined ? { messages } : { messages, route, style: activityStyle })}
            draft={session.draft}
            setDraft={(draft) => patchSession({ draft, style: session.style ?? activityStyle })}
            spot={openBreak}
            reading={reading}
            data={current}
            profile={profile}
            activityStyle={activityStyle}
            chooseActivity={setActivityStyle}
            when={when}
            setWhen={(time) => { setHour(undefined); setWhen(time); }}
            selectedHour={hour}
            selectHour={setHour}
            followedListId={mapList?.id}
            openNearby={(spot) => openSpot(spot, spotList)}
            backToList={spotList ? () => openMapList(spotList) : undefined}
            fitNearby={(breaks) => fly({ fit: breaks })}
            saved={saved.includes(selected.id)}
            toggle={() => toggleBookmark(selected)}
            alertActive={!!alerts.preferences[selected.id]}
            toggleAlert={() => alerts.toggle(selected)}
            actionsDisabled={cloudBusy}
            accountError={cloud.error}
            social={<LocalRiders spot={selected} session={account} library={cloud} saved={saved.includes(selected.id)} />}
            close={close}
            route={route}
            openStop={(id) => openSpot(spots.find((s) => s.id === id)!)}
            openMention={openMention}
            saveTrip={saveTrip}
            tripSaved={tripSaved}
            updateTrip={!!savedTrip}
            focusComposer={false}
            resetConversation={newConversation}
            signInToChat={signInToChat}
          />
        )}
        {newPin && (
          <aside className="index personal-editor" aria-label="Add a spot">
            <header><h2>Add a spot</h2><button aria-label="Close add spot" onClick={() => setPinEditor({ phase: 'idle' })}><X size={18} /></button></header>
            <form onSubmit={(event) => { event.preventDefault(); if (newPin.name.trim()) savePin(newPin); }}>
              <label>Spot name <input autoFocus required maxLength={100} value={newPin.name}
                onChange={(event) => setPinEditor((editor) => editor.phase === 'naming'
                  ? { ...editor, pin: { ...editor.pin, name: event.target.value } } : editor)} /></label>
              <small>{pinEditor.phase === 'naming' && pinEditor.activity === 'surf' ? 'Surf' : 'Windsurf'} · {newPin.lat.toFixed(4)}, {newPin.lon.toFixed(4)}</small>
              {cloud.error && <p role="alert">{cloud.error}</p>}
              <button className="plan-trip" type="submit" disabled={cloudBusy}>Save spot</button>
            </form>
          </aside>
        )}
        {planning && (
          <aside className="panel trip-planner" aria-label="Trip planner" hidden={!!tab}>
            <Planner key={scope} profile={profile} when="now" view={{ followedListId: mapList?.id }}
              messages={session.messages} saveMessages={(messages, route) => patchSession(route === undefined ? { messages } : { messages, route, style: activityStyle })}
              draft={session.draft} setDraft={(draft) => patchSession({ draft, style: session.style ?? activityStyle })}
              route={route}
              openStop={(id) => openSpot(spots.find((s) => s.id === id)!)}
              openMention={openMention}
              saveTrip={saveTrip} tripSaved={tripSaved} updateTrip={!!savedTrip}
              focusComposer resetConversation={newConversation} signInToChat={signInToChat}>
              <div className="spotbody">
                <header><h2>Plan a trip</h2><button aria-label="Close trip planner" onClick={close}><X size={18} /></button></header>
              </div>
            </Planner>
          </aside>
        )}
        {editingProfile && (
          <ProfileEditor style={activityStyle} choose={setActivityStyle}
            close={() => { editProfile(false); document.querySelector<HTMLButtonElement>('.profile-trigger')?.focus(); }}
          />
        )}
      </main>
    </>
  );
}
function Tidefolk() {
  const account = useAccountSession(launch.intent.signInError);
  if (account.checking) return <p className="account-startup" role="status">Opening Tidefolk…</p>;
  return <App key={account.id ?? 'guest'} account={account} />;
}
createRoot(document.getElementById('root')!).render(<Tidefolk />);
