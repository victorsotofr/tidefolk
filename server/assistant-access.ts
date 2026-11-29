import { localAuth, localOrigin } from './local-auth.ts';

/**
 * The assistant is for signed-in riders whenever an account backend is configured.
 * Without any account backend (local development and the browser fixtures) it stays open.
 */
export async function assistantAllowed(request: Request) {
  const origin = localOrigin();
  if (origin) {
    const { auth } = await localAuth(origin);
    return !!await auth.api.getSession({ headers: request.headers });
  }
  const url = process.env.VITE_SUPABASE_URL, key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (url && key) {
    const authorization = request.headers.get('authorization');
    if (!authorization?.startsWith('Bearer ')) return false;
    try {
      const user = await fetch(new URL('/auth/v1/user', url), {
        headers: { apikey: key, Authorization: authorization }, signal: AbortSignal.timeout(5000),
      });
      return user.ok;
    } catch { return false; }
  }
  return true;
}
