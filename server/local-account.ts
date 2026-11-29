import { localAuth, localOrigin, localAccountRequest } from './local-auth.ts';
import { libraryAction, localLibrary } from './local-library.ts';

const headers = { 'Cache-Control': 'no-store' };
const json = (value: unknown, status = 200) => Response.json(value, { status, headers });

export async function fetchLocalAccount(request: Request) {
  const url = new URL(request.url);
  const origin = localOrigin();
  const sessionRequest = request.method === 'GET' && url.pathname === '/api/account/session';
  if (!origin || !localAccountRequest(request, origin)) return sessionRequest
    ? json({ configured: false }) : json({ error: { code: 'unavailable' } }, 404);
  if (request.method === 'POST' && request.headers.get('origin') !== origin) return json({ error: { code: 'origin' } }, 403);
  const { auth, database } = await localAuth(origin);
  if (url.pathname.startsWith('/api/auth/')) {
    if (!['GET /api/auth/callback/google', 'POST /api/auth/sign-in/social', 'POST /api/auth/sign-out']
      .includes(request.method + ' ' + url.pathname)) return json({ error: { code: 'unavailable' } }, 404);
    return auth.handler(new Request(new URL(url.pathname + url.search, origin), request));
  }

  const session = await auth.api.getSession({ headers: request.headers });
  if (sessionRequest) return json({ configured: true, id: session?.user.id });
  if (!session) return json({ error: { code: 'sign_in_required' } }, 401);

  const store = localLibrary(database);
  if (request.method === 'GET' && url.pathname === '/api/account/library') return json(store.get(session.user.id));
  if (request.method === 'GET' && url.pathname === '/api/account/riders') {
    const spot = url.searchParams.get('spot') ?? undefined;
    const prefix = url.searchParams.get('prefix') ?? undefined;
    if ((!spot && !prefix) || (spot && prefix)) return json({ error: { code: 'invalid_query' } }, 400);
    return json(store.riders(session.user.id, { spot, prefix }));
  }
  if (request.method !== 'POST' || url.pathname !== '/api/account/library') return json({ error: { code: 'unavailable' } }, 404);

  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let text = '';
  if (reader) for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 120_000) {
      await reader.cancel();
      return json({ error: { code: 'too_large' } }, 413);
    }
    text += decoder.decode(value, { stream: true });
  }
  let body: unknown;
  try { body = JSON.parse(text + decoder.decode()); }
  catch { return json({ error: { code: 'invalid_change' } }, 400); }
  const parsed = libraryAction.safeParse(body);
  if (!parsed.success) return json({ error: { code: 'invalid_change' } }, 400);
  try {
    store.change(session.user.id, parsed.data);
    return json({ error: null });
  } catch (error) {
    if (error instanceof Error && error.message === 'duplicate') return json({ error: { code: '23505' } }, 409);
    if (error instanceof Error && ['missing_bookmark', 'missing_list', 'invalid_change'].includes(error.message)) {
      return json({ error: { code: error.message } }, 409);
    }
    throw error;
  }
}
