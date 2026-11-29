import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync, StatementSync } from 'node:sqlite';
import { betterAuth } from 'better-auth';
import { getMigrations } from 'better-auth/db/migration';

const basePath = '/api/auth';
export function localOrigin() {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, TIDEFOLK_AUTH_ORIGIN, TIDEFOLK_TEST_PROVIDER } = process.env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || TIDEFOLK_TEST_PROVIDER === '1' || process.env.VERCEL) return;
  let origin: URL;
  try { origin = new URL(TIDEFOLK_AUTH_ORIGIN || 'http://127.0.0.1:5188'); }
  catch { return; }
  if (origin.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(origin.hostname) ||
    origin.pathname !== '/' || origin.search || origin.hash || origin.username || origin.password) return;
  return origin.origin;
}

export const unsupportedRuntime = typeof StatementSync.prototype.columns !== 'function'
  ? 'Google sign-in needs Node 22.18 or newer (node:sqlite statement columns). Current: ' + process.version : undefined;

async function initialize(origin: string) {
  if (unsupportedRuntime) throw new Error(unsupportedRuntime);
  const directory = process.env.TIDEFOLK_LOCAL_DATA_DIR || '.tidefolk';
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const database = new DatabaseSync(join(directory, 'accounts.sqlite'));
  database.exec(`
    PRAGMA busy_timeout=5000;
    PRAGMA foreign_keys=ON;
    PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS auth_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  `);
  database.prepare("INSERT OR IGNORE INTO auth_settings VALUES ('secret', ?)").run(randomBytes(32).toString('base64url'));
  const result = database.prepare("SELECT value FROM auth_settings WHERE key='secret'").get();
  const auth = betterAuth({
    appName: 'Tidefolk', baseURL: origin, basePath, database,
    advanced: { cookiePrefix: 'tidefolk-local' },
    secret: process.env.BETTER_AUTH_SECRET || String(result?.value),
    socialProviders: { google: {
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    } },
  });
  try {
    const migrations = await getMigrations(auth.options);
    await migrations.runMigrations();
    return { auth, database };
  } catch (error) {
    database.close();
    throw error;
  }
}

let current: ReturnType<typeof initialize> | undefined;
export function localAuth(origin: string) {
  current ??= initialize(origin).catch((error) => {
    current = undefined;
    throw error;
  });
  return current;
}

export function localAccountRequest(request: Request, origin: string) {
  const url = new URL(request.url);
  return (request.headers.get('host') ?? url.host) === new URL(origin).host;
}
