import { createClient } from '@supabase/supabase-js';
import { useEffect, useRef, useState } from 'react';
import type { ActiveStyle, Spot } from './types';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const client = url && key ? createClient(url, key, { auth: { flowType: 'pkce' } }) : undefined;

export type Rider = { id: string; handle: string; discoverable: boolean };
type SavedPlace = { spot_id: string; personal_name: string | null; personal_timezone: string | null; alert_style: ActiveStyle | null };
type PrivateList = { id: string; name: string; private_list_spots: { spot_id: string }[] };
type LibraryData = { places: SavedPlace[]; lists: PrivateList[]; profile?: Rider; follows: Rider[] };
type Result = { error: { code?: string } | null };
const loadError = 'Could not load your account library.';

/** Credentials for the assistant endpoint. Local accounts use the same-origin session cookie. */
export async function assistantHeaders(): Promise<Record<string, string>> {
  if (!client) return {};
  const { data } = await client.auth.getSession();
  return data.session ? { Authorization: 'Bearer ' + data.session.access_token } : {};
}

export function configuredAccount() {
  return !!client;
}

async function localRequest<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, options);
  if (!response.ok) throw new Error('Account request failed');
  return response.json();
}

function localPost(body: object): RequestInit {
  return { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

async function localChange(body: object): Promise<Result> {
  const response = await fetch('/api/account/library', localPost(body));
  return response.json();
}

/** Remove trips, drafts and alert delivery records kept in this browser for a deleted account. */
function forgetAccountStorage(id: string) {
  try {
    const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index) ?? '');
    for (const key of keys) {
      if (key.startsWith('tidefolk-account:' + id + ':') || key.startsWith('tidefolk-alert-sent:' + id + ':')) localStorage.removeItem(key);
    }
  } catch {}
}

async function deviceSubscription() {
  const registration = await navigator.serviceWorker?.getRegistration(import.meta.env.BASE_URL);
  return registration?.pushManager?.getSubscription();
}

async function unsubscribeDevicePush() {
  try {
    const subscription = await deviceSubscription();
    if (!subscription) return;
    await fetch('/api/account/push', localPost({ action: 'unsubscribe', endpoint: subscription.endpoint }));
    await subscription.unsubscribe();
  } catch {}
}

function keyBytes(base64url: string) {
  const text = atob(base64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - base64url.length % 4) % 4));
  return Uint8Array.from(text, (char) => char.charCodeAt(0));
}

/**
 * Register this device for closed-app alerts on the local account server.
 * Runs when a signed-in rider has an alert and notification permission. Hosted Supabase accounts have no sender yet.
 */
export async function syncDevicePush(signal: AbortSignal) {
  if (client || !('PushManager' in window) || Notification.permission !== 'granted') return false;
  const { publicKey } = await localRequest<{ publicKey: string | null }>('/api/account/push', { signal });
  if (!publicKey || signal.aborted) return false;
  await navigator.serviceWorker.register(import.meta.env.BASE_URL + 'notifications.js');
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  const key = keyBytes(publicKey);
  const current = subscription?.options.applicationServerKey;
  if (subscription && current && !key.every((byte, index) => new Uint8Array(current)[index] === byte)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  if (signal.aborted) return false;
  const response = await fetch('/api/account/push', { ...localPost({ action: 'subscribe', subscription: subscription.toJSON() }), signal });
  return response.ok;
}

export function useAccountSession(signInError = false) {
  const [session, setSession] = useState<{ configured: boolean; id?: string }>();
  const [error, setError] = useState(signInError ? 'Google sign-in could not finish. Try again.' : '');
  const [busy, setBusy] = useState(false);
  const sessionVersion = useRef(0);
  useEffect(() => {
    // A page restored from the back-forward cache after leaving for Google can start sign-in again.
    function restored(event: PageTransitionEvent) {
      if (event.persisted) setBusy(false);
    }
    window.addEventListener('pageshow', restored);
    if (client) {
      const { data: { subscription } } = client.auth.onAuthStateChange((_event, value) => {
        setSession({ configured: true, id: value?.user.id });
        setBusy(false);
      });
      return () => { subscription.unsubscribe(); window.removeEventListener('pageshow', restored); };
    }
    const controller = new AbortController();
    function restore() {
      const version = ++sessionVersion.current;
      void localRequest<{ configured: boolean; id?: string }>('/api/account/session', { signal: controller.signal })
        .then((value) => {
          if (!controller.signal.aborted && version === sessionVersion.current) setSession(value);
        })
        .catch(() => {
          if (controller.signal.aborted || version !== sessionVersion.current) return;
          setSession((previous) => previous ?? { configured: false });
        });
    }
    restore();
    window.addEventListener('focus', restore);
    return () => { controller.abort(); window.removeEventListener('focus', restore); window.removeEventListener('pageshow', restored); };
  }, []);
  async function signIn() {
    if (!session?.configured || busy) return;
    setError('');
    setBusy(true);
    const callback = new URL(import.meta.env.BASE_URL, location.origin);
    callback.searchParams.set('account', '1');
    const redirectTo = callback.href;
    try {
      if (client) {
        const { error } = await client.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
        if (!error) return;
      } else {
        const result = await localRequest<{ url: string }>('/api/auth/sign-in/social',
          localPost({ provider: 'google', callbackURL: redirectTo, errorCallbackURL: redirectTo, disableRedirect: true }));
        location.assign(result.url);
        return;
      }
    } catch {}
    setError('Google sign-in could not start. Try again.');
    setBusy(false);
  }
  async function signOut() {
    if (busy || !session?.id) return;
    setError('');
    setBusy(true);
    try {
      if (client) {
        const { error } = await client.auth.signOut({ scope: 'local' });
        if (error) throw error;
      } else {
        // Stop closed-app alerts for this account on this device before the session ends.
        await unsubscribeDevicePush();
        await localRequest('/api/auth/sign-out', localPost({}));
        sessionVersion.current++;
        setSession({ configured: true });
      }
    } catch { setError('Sign-out could not complete. Try again.'); }
    finally { setBusy(false); }
  }
  async function deleteAccount() {
    const id = session?.id;
    if (busy || !id) return false;
    setError('');
    setBusy(true);
    try {
      if (client) {
        const { error } = await client.rpc('delete_own_account');
        if (error) throw error;
        await client.auth.signOut({ scope: 'local' });
      } else {
        await unsubscribeDevicePush();
        await localRequest('/api/account/delete', localPost({}));
        sessionVersion.current++;
        setSession({ configured: true });
      }
      forgetAccountStorage(id);
      return true;
    } catch {
      setError('Your account could not be deleted. Try again.');
      return false;
    } finally { setBusy(false); }
  }
  return { id: session?.id, configured: !!session?.configured, checking: session === undefined, error, busy, signIn, signOut, deleteAccount };
}

const place = (spot: Spot, user_id: string) => ({
  user_id, spot_id: spot.id,
  personal_name: spot.origin === 'personal' ? spot.name : null,
  personal_timezone: spot.origin === 'personal' ? spot.timezone : null,
});

export function useAccountLibrary(id: string | undefined) {
  const [data, setData] = useState<LibraryData>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const generation = useRef(0);

  async function refresh() {
    if (!id) return false;
    const version = ++generation.current;
    if (!client) {
      const library = await localRequest<LibraryData>('/api/account/library');
      if (version !== generation.current) return false;
      setData(library);
      return true;
    }
    const results = await Promise.all([
      client.from('saved_spots').select('spot_id,personal_name,personal_timezone,alert_style').eq('user_id', id),
      client.from('private_lists').select('id,name,private_list_spots(spot_id)').eq('user_id', id).order('created_at'),
      client.from('rider_profiles').select('id,handle,discoverable').eq('id', id).maybeSingle(),
      client.from('rider_follows').select('rider_profiles!inner(id,handle,discoverable)').eq('follower_id', id),
    ]);
    if (version !== generation.current) return false;
    if (results.some((result) => result.error)) throw new Error('Library unavailable');
    const [places, lists, profile, follows] = results;
    setData({
      places: places.data ?? [],
      lists: lists.data ?? [],
      profile: profile.data ?? undefined,
      follows: (follows.data ?? []).map(({ rider_profiles }) => rider_profiles as unknown as Rider),
    });
    return true;
  }
  useEffect(() => {
    if (!id) return;
    let mounted = true;
    function reload() {
      if (pending.current) return;
      void refresh().then((current) => {
        // A later successful read resolves a load failure. Write errors stay until the next action.
        if (mounted && current) setError((message) => message === loadError ? '' : message);
      }, () => { if (mounted) setError(loadError); });
    }
    reload();
    window.addEventListener('focus', reload);
    return () => {
      mounted = false;
      generation.current++;
      window.removeEventListener('focus', reload);
    };
  }, [id]);

  async function run(operation: () => PromiseLike<Result> | Result, write = true) {
    if (!id || pending.current) return false;
    pending.current = true;
    setBusy(true);
    setError('');
    // Discard any read started before the next write.
    generation.current++;
    let succeeded = false;
    try {
      const { error } = await operation();
      if (error) {
        setError(error.code === '23505' ? 'That name is already in use.' : 'The change could not be saved. Try again.');
        return false;
      }
      succeeded = true;
      await refresh();
    } catch {
      setError(!write ? loadError : succeeded ? 'Saved. Reload the library to check your changes.' : 'The change could not be saved. Try again.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
    return succeeded;
  }

  return {
    data, error, busy,
    reload: () => run(() => ({ error: null }), false),
    bookmark: (spot: Spot, saved: boolean) => run(() => !client
      ? localChange({ action: 'bookmark', spotId: spot.id, saved, place: place(spot, id!) })
      : saved
      ? client!.from('saved_spots').upsert(place(spot, id!), { onConflict: 'user_id,spot_id', ignoreDuplicates: true })
      : client!.from('saved_spots').delete().eq('user_id', id!).eq('spot_id', spot.id)),
    importPlaces: (spots: Spot[], alerts: Record<string, ActiveStyle>) => run(() => {
      const places = spots.map((spot) => ({ ...place(spot, id!), alert_style: alerts[spot.id] ?? null }));
      return client ? client.from('saved_spots').upsert(places, { onConflict: 'user_id,spot_id', ignoreDuplicates: true })
        : localChange({ action: 'import', places });
    }),
    setAlert: (spot: Spot, style?: ActiveStyle) => run(async () => {
      if (!client) return localChange({ action: 'alert', spotId: spot.id, style: style ?? null });
      const { error, data } = await client!.from('saved_spots').update({ alert_style: style ?? null })
        .eq('user_id', id!).eq('spot_id', spot.id).select('spot_id').maybeSingle();
      return { error: error ?? (!data ? { code: 'missing_bookmark' } : null) };
    }),
    setProfile: (handle: string, discoverable: boolean) => run(() => !client
      ? localChange({ action: 'profile', handle, discoverable }) : client.from('rider_profiles')
      .upsert({ id, handle, discoverable }, { onConflict: 'id' })),
    createList: (name: string) => run(() => !client
      ? localChange({ action: 'create-list', name }) : client.from('private_lists').insert({ user_id: id, name })),
    renameList: (listId: string, name: string) => run(() => !client
      ? localChange({ action: 'rename-list', listId, name }) : client.from('private_lists')
      .update({ name }).eq('user_id', id!).eq('id', listId)),
    deleteList: (listId: string) => run(() => !client
      ? localChange({ action: 'delete-list', listId }) : client.from('private_lists').delete().eq('user_id', id!).eq('id', listId)),
    setListSpot: (listId: string, spotId: string, included: boolean) => run(() => !client
      ? localChange({ action: 'list-spot', listId, spotId, included }) : included
      ? client!.from('private_list_spots').upsert({ user_id: id, list_id: listId, spot_id: spotId },
          { onConflict: 'user_id,list_id,spot_id', ignoreDuplicates: true })
      : client!.from('private_list_spots').delete().eq('user_id', id!).eq('list_id', listId).eq('spot_id', spotId)),
    follow: (riderId: string, following: boolean) => run(() => !client
      ? localChange({ action: 'follow', riderId, following }) : following
      ? client!.from('rider_follows').upsert({ follower_id: id, rider_id: riderId },
          { onConflict: 'follower_id,rider_id', ignoreDuplicates: true })
      : client!.from('rider_follows').delete().eq('follower_id', id!).eq('rider_id', riderId)),
    joinSpot: (spotId: string, joined: boolean) => run(() => !client
      ? localChange({ action: 'join-spot', spotId, joined }) : joined
      ? client!.from('spot_riders').upsert({ rider_id: id, spot_id: spotId },
          { onConflict: 'rider_id,spot_id', ignoreDuplicates: true })
      : client!.from('spot_riders').delete().eq('rider_id', id!).eq('spot_id', spotId)),
  };
}

export async function localRiders(spotId: string, id: string, signal: AbortSignal) {
  if (!client) return (await localRequest<{ riders: Rider[] }>('/api/account/riders?spot=' + encodeURIComponent(spotId), { signal })).riders;
  const { data, error } = await client.from('spot_riders')
    .select('rider_profiles!inner(id,handle,discoverable)')
    .eq('spot_id', spotId).neq('rider_id', id)
    .order('rider_id').limit(50).abortSignal(signal);
  if (error) throw error;
  return (data ?? []).map(({ rider_profiles }) => rider_profiles as unknown as Rider);
}

export async function joinedSpot(spotId: string, id: string, signal: AbortSignal) {
  if (!client) return (await localRequest<{ joined: boolean }>('/api/account/riders?spot=' + encodeURIComponent(spotId), { signal })).joined;
  const { data, error } = await client.from('spot_riders').select('spot_id')
    .eq('spot_id', spotId).eq('rider_id', id).abortSignal(signal).maybeSingle();
  if (error) throw error;
  return !!data;
}

export async function findRiders(prefix: string, id: string, signal: AbortSignal): Promise<Rider[]> {
  if (!/^[a-z0-9_]{3,24}$/.test(prefix)) return [];
  if (!client) return (await localRequest<{ riders: Rider[] }>('/api/account/riders?prefix=' + encodeURIComponent(prefix), { signal })).riders;
  const { data, error } = await client.from('rider_profiles').select('id,handle,discoverable')
    .eq('discoverable', true).neq('id', id)
    .like('handle', prefix.replaceAll('_', '\\_') + '%').order('handle').limit(15).abortSignal(signal);
  if (error) throw error;
  return data ?? [];
}

export type Sponsorship = { brand: string; headline: string; destination: string };

export async function loadSponsorship(activity: Spot['activities'][number], signal: AbortSignal): Promise<Sponsorship | undefined> {
  if (!client) return;
  const { data } = await client.from('sponsorships')
    .select('brand,headline,destination')
    .or('activity.is.null,activity.eq.' + activity)
    .order('starts_at', { ascending: false }).order('id').limit(1).abortSignal(signal).maybeSingle();
  if (!data) return;
  try {
    const target = new URL(data.destination);
    if (target.protocol === 'https:' && !target.username && !target.password) return data;
  } catch {}
}

export type AccountSession = ReturnType<typeof useAccountSession>;
export type AccountLibrary = ReturnType<typeof useAccountLibrary>;
