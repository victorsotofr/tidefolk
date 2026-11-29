type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

// Earlier builds seeded this record at startup, indistinguishable from a rider's own save.
export const legacyStarterKey = 'tidefolk-bookmark:cote-des-basques';
export const starterCleanupKey = 'tidefolk-starter-cleanup';

/** Remove the old automatic starter bookmark once per browser. Later saves of the same spot are kept. */
export function clearLegacyStarter(storage: StorageLike) {
  try {
    if (storage.getItem(starterCleanupKey)) return false;
    const seeded = storage.getItem(legacyStarterKey) === 'true' &&
      storage.getItem('tidefolk-alert-pref:cote-des-basques') === null;
    if (seeded) storage.removeItem(legacyStarterKey);
    storage.setItem(starterCleanupKey, '1');
    return seeded;
  } catch {
    return false;
  }
}

export type LaunchIntent = { account: boolean; signInError: boolean };

/** Read one-shot OAuth return parameters and drop them from the address so a reload cannot replay them. */
export function consumeLaunchIntent(href: string): { intent: LaunchIntent; cleaned?: string } {
  const url = new URL(href);
  const hash = new URLSearchParams(url.hash.slice(1));
  const intent = {
    account: url.searchParams.has('account'),
    signInError: !!(url.searchParams.get('error') || hash.get('error')),
  };
  if (!intent.account && !url.searchParams.has('error') && !hash.has('error')) return { intent };
  for (const key of ['account', 'error', 'error_description', 'error_code']) url.searchParams.delete(key);
  if (hash.has('error')) url.hash = '';
  return { intent, cleaned: url.pathname + url.search + url.hash };
}
