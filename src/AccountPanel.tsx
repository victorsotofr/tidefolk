import { useEffect, useState } from 'react';
import { ArrowUpRight, ListPlus, UserPlus, Users } from 'lucide-react';
import {
  configuredAccount, findRiders, joinedSpot, loadSponsorship, localRiders,
  type AccountLibrary, type AccountSession, type Rider, type Sponsorship,
} from './account';
import type { Activity, Spot } from './types';

function RiderList({ riders, library }: { riders: Rider[]; library: AccountLibrary }) {
  return <ul className="rider-list">
    {riders.map((rider) => {
      const following = !!library.data?.follows.some(({ id }) => id === rider.id);
      return <li key={rider.id}>
        <strong>@{rider.handle}</strong>
        <button type="button" className="account-action" disabled={library.busy || !library.data}
          onClick={() => void library.follow(rider.id, !following)}>
          {following ? 'Unfollow' : <><UserPlus size={15} /> Follow</>}
        </button>
      </li>;
    })}
  </ul>;
}

function RiderProfile({ library }: { library: AccountLibrary }) {
  const profile = library.data?.profile;
  const [handle, setHandle] = useState(profile?.handle ?? '');
  const [discoverable, setDiscoverable] = useState(profile?.discoverable ?? false);
  const changed = handle !== (profile?.handle ?? '') || discoverable !== (profile?.discoverable ?? false);
  return <form className="account-block" onSubmit={(event) => {
    event.preventDefault();
    void library.setProfile(handle, discoverable);
  }}>
    <h3>Rider profile</h3>
    <label>Handle<input value={handle} onChange={(event) => setHandle(event.target.value.toLowerCase())}
      pattern="[a-z0-9_]{3,24}" maxLength={24} placeholder="Your rider name" required /></label>
    <label className="rider-consent"><input type="checkbox" checked={discoverable}
      onChange={(event) => setDiscoverable(event.target.checked)} /> Let other riders find me</label>
    <p>Choose which saved spots you appear on. Turning this off clears your spot affiliations.</p>
    <button className="account-action" type="submit" disabled={library.busy || !changed}>Save profile</button>
  </form>;
}

function RiderSearch({ library, id }: { library: AccountLibrary; id: string }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<{ query: string; riders: Rider[]; failed?: boolean }>();
  const prefix = query.trim().toLowerCase();
  useEffect(() => {
    if (!/^[a-z0-9_]{3,24}$/.test(prefix)) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void findRiders(prefix, id, controller.signal).then((riders) => {
        if (!controller.signal.aborted) setResults({ query: prefix, riders });
      }).catch(() => {
        if (!controller.signal.aborted) setResults({ query: prefix, riders: [], failed: true });
      });
    }, 250);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [prefix, id]);
  return <section className="account-block">
    <h3>Riders</h3>
    <label>Find by handle<input type="search" value={query} maxLength={24} placeholder="At least 3 characters"
      onChange={(event) => setQuery(event.target.value)} /></label>
    {results && results.query === prefix && (results.riders.length
      ? <RiderList riders={results.riders} library={library} />
      : <p role="status">{results.failed ? 'Rider search is unavailable.' : 'No riders found.'}</p>)}
    <h4>Following</h4>
    {library.data?.follows.length ? <RiderList riders={library.data.follows} library={library} />
      : <p>Follow riders from search or from a spot.</p>}
  </section>;
}

function PrivateLists({ library, bookmarks, openSpot }: {
  library: AccountLibrary; bookmarks: Spot[]; openSpot: (spot: Spot) => void;
}) {
  const [name, setName] = useState('');
  const [open, setOpen] = useState<string>();
  const [candidate, setCandidate] = useState('');
  const [rename, setRename] = useState('');
  const [confirming, setConfirming] = useState(false);
  const list = library.data?.lists.find(({ id }) => id === open);
  const entries = new Set(list?.private_list_spots.map(({ spot_id }) => spot_id));
  const remaining = bookmarks.filter(({ id }) => !entries.has(id));
  return <section className="account-block">
    <h3>Private lists</h3>
    <form className="account-row" onSubmit={(event) => {
      event.preventDefault();
      if (name.trim()) void library.createList(name.trim()).then((saved) => { if (saved) setName(''); });
    }}>
      <input aria-label="New list name" value={name} onChange={(event) => setName(event.target.value)}
        maxLength={80} required placeholder="New list name" />
      <button className="account-action" type="submit" disabled={library.busy || !name.trim()}>
        <ListPlus size={16} /> Create
      </button>
    </form>
    {library.data?.lists.map((item) =>
      <button key={item.id} type="button" className="private-list-trigger" aria-expanded={open === item.id}
        onClick={() => {
          setOpen(open === item.id ? undefined : item.id);
          setRename(item.name);
          setCandidate('');
          setConfirming(false);
        }}>
        <strong>{item.name}</strong><span>{item.private_list_spots.length} {item.private_list_spots.length === 1 ? 'spot' : 'spots'}</span>
      </button>)}
    {list && <div className="private-list-detail" aria-label={list.name}>
      <ul className="rider-list">
        {[...entries].map((id) => {
          const spot = bookmarks.find((item) => item.id === id);
          return <li key={id}>
            {spot ? <button className="text-action" type="button" onClick={() => openSpot(spot)}>{spot.name}</button>
              : <span>Unavailable spot</span>}
            <button className="account-action" type="button" disabled={library.busy}
              aria-label={'Remove ' + (spot?.name ?? 'unavailable spot')}
              onClick={() => void library.setListSpot(list.id, id, false)}>Remove</button>
          </li>;
        })}
      </ul>
      <form className="account-row" onSubmit={(event) => {
        event.preventDefault();
        if (candidate) void library.setListSpot(list.id, candidate, true).then((saved) => { if (saved) setCandidate(''); });
      }}>
        <select aria-label="Add a saved spot" value={candidate} disabled={!remaining.length}
          onChange={(event) => setCandidate(event.target.value)}>
          <option value="">{remaining.length ? 'Choose a saved spot' : 'No more saved spots'}</option>
          {remaining.map((spot) => <option key={spot.id} value={spot.id}>{spot.name}</option>)}
        </select>
        <button className="account-action" type="submit" disabled={library.busy || !candidate}>Add</button>
      </form>
      <form className="account-row" onSubmit={(event) => {
        event.preventDefault();
        if (rename.trim()) void library.renameList(list.id, rename.trim());
      }}>
        <input aria-label="Rename list" required maxLength={80} value={rename} onChange={(event) => setRename(event.target.value)} />
        <button className="account-action" type="submit" disabled={library.busy || !rename.trim() || rename.trim() === list.name}>Rename</button>
      </form>
      {confirming ? <div className="account-row">
        <button className="account-action" type="button" disabled={library.busy} onClick={() => void library.deleteList(list.id)}>
          Delete list
        </button>
        <button className="text-action" type="button" onClick={() => setConfirming(false)}>Cancel</button>
      </div> : <button className="text-action" type="button" onClick={() => setConfirming(true)}>Delete this list…</button>}
    </div>}
  </section>;
}

function DeleteAccount({ session }: { session: AccountSession }) {
  const [confirming, setConfirming] = useState(false);
  if (!confirming) return <button className="text-action account-delete" type="button" disabled={session.busy}
    onClick={() => setConfirming(true)}>Delete account…</button>;
  return <div className="account-delete-confirm" role="group" aria-label="Delete account">
    <p>Delete your account, saved places, private lists and rider profile? This cannot be undone.
      Spots saved in this browser stay here.</p>
    <button className="account-action danger" type="button" disabled={session.busy}
      onClick={() => void session.deleteAccount()}>Delete account</button>
    <button className="text-action" type="button" onClick={() => setConfirming(false)}>Cancel</button>
  </div>;
}

export function AccountPanel({ session, library, bookmarks, browserSpots, importPlaces, openSpot }: {
  session: AccountSession; library: AccountLibrary; bookmarks: Spot[]; browserSpots: number;
  importPlaces: () => void; openSpot: (spot: Spot) => void;
}) {
  return <div className="library-content account-content">
    {session.error && <p className="account-error" role="alert">{session.error}</p>}
    {session.checking ? <p role="status">Checking sign-in…</p> : session.id ? <>
      <div className="account-row"><strong>Signed in</strong>
        <button className="account-action" type="button" disabled={session.busy}
          onClick={() => void session.signOut()}>Sign out</button>
      </div>
      {library.error && <p className="account-error" role="alert">{library.error}{' '}
        <button className="text-action" type="button" disabled={library.busy} onClick={() => void library.reload()}>Retry</button></p>}
      {library.data ? <>
        {browserSpots > 0 && <button className="account-action" type="button" disabled={library.busy}
          onClick={importPlaces}>Import {browserSpots} browser {browserSpots === 1 ? 'spot' : 'spots'}</button>}
        <PrivateLists library={library} bookmarks={bookmarks} openSpot={openSpot} />
        <RiderProfile key={library.data.profile?.handle + ':' + library.data.profile?.discoverable} library={library} />
        <RiderSearch library={library} id={session.id} />
      </> : !library.error && <p role="status">Loading your library…</p>}
      <DeleteAccount session={session} />
    </> : <>
      <h3>Your Tidefolk account</h3>
      <p>Save spots and private lists to your account, and find other riders.</p>
      {session.configured
        ? <button className="plan-trip" type="button" disabled={session.busy} onClick={() => void session.signIn()}>
            {session.busy ? 'Opening Google…' : 'Continue with Google'}
          </button>
        : <p>Google sign-in is unavailable here. You can save spots in this browser.</p>}
    </>}
  </div>;
}

export function LocalRiders({ spot, session, library, saved }: {
  spot: Spot; session: AccountSession; library: AccountLibrary; saved: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<{ riders: Rider[]; joined: boolean } | 'error'>();
  const [attempt, retry] = useState(0);
  const id = session.id;
  useEffect(() => {
    if (!id || !open || library.busy) return;
    const controller = new AbortController();
    void Promise.all([localRiders(spot.id, id, controller.signal), joinedSpot(spot.id, id, controller.signal)])
      .then(([riders, joined]) => { if (!controller.signal.aborted) setState({ riders, joined }); })
      .catch(() => { if (!controller.signal.aborted) setState('error'); });
    return () => controller.abort();
  }, [spot.id, id, open, library.busy, attempt]);
  if (!session.configured || spot.origin === 'personal') return null;
  return <details className="local-riders" onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary><Users size={17} /> Local riders</summary>
    {!id ? <button className="account-action" type="button" disabled={session.busy}
      onClick={() => void session.signIn()}>Sign in with Google</button> : <>
      {library.error && <p className="account-error" role="alert">{library.error}</p>}
      {state === 'error' ? <p role="status">Riders are unavailable.{' '}
        <button className="text-action" type="button" onClick={() => retry(attempt + 1)}>Retry</button></p>
        : state ? <>
          {state.riders.length ? <RiderList riders={state.riders} library={library} /> : <p>No riders are listed here yet.</p>}
          {saved && library.data?.profile?.discoverable
            ? <button className="account-action" type="button" disabled={library.busy}
              onClick={() => void library.joinSpot(spot.id, !state.joined)}>
              {state.joined ? 'Remove me from this spot' : 'List me as a rider here'}
            </button> : <p>Save this spot and enable rider discovery in your account to appear here.</p>}
        </> : <p role="status">Loading riders…</p>}
    </>}
  </details>;
}

export function Sponsor({ activity }: { activity: Activity }) {
  const [campaign, setCampaign] = useState<{ activity: Activity; content?: Sponsorship }>();
  useEffect(() => {
    if (!configuredAccount()) return;
    let controller: AbortController;
    function refresh() {
      controller?.abort();
      const next = new AbortController();
      controller = next;
      void loadSponsorship(activity, next.signal)
        .then((content) => { if (!next.signal.aborted) setCampaign({ activity, content }); })
        .catch(() => { if (!next.signal.aborted) setCampaign(undefined); });
    }
    refresh();
    const timer = setInterval(refresh, 5 * 60 * 1000);
    return () => { clearInterval(timer); controller.abort(); };
  }, [activity]);
  const content = campaign?.activity === activity ? campaign.content : undefined;
  return content ? <a className="sponsor" href={content.destination} target="_blank" rel="sponsored noopener noreferrer">
    <span>Sponsored · {content.brand}</span>
    <strong>{content.headline}</strong><ArrowUpRight size={15} aria-hidden="true" />
  </a> : null;
}

const iosUrl = import.meta.env.VITE_IOS_APP_URL;
export function AppStoreLink() {
  if (typeof iosUrl !== 'string' || !/^https:\/\/apps\.apple\.com\/[a-zA-Z0-9/_.-]+\/id\d+\/?$/.test(iosUrl)) return null;
  return <a className="app-store-link" href={iosUrl} target="_blank" rel="noopener noreferrer">
    Tidefolk for iOS <ArrowUpRight size={14} aria-hidden="true" />
  </a>;
}
