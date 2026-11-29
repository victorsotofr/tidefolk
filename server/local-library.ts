import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { spots } from '../src/catalogue.ts';
import { personalSpot } from '../src/personalSpots.ts';

const id = z.string().min(1).max(160);
const bookmark = z.object({
  spot_id: id,
  personal_name: z.string().trim().min(1).max(100).nullable(),
  personal_timezone: z.string().max(100).nullable(),
  alert_style: z.enum(['surf', 'wave', 'freeride']).nullable().default(null),
}).refine((place) => place.personal_name
  ? !!personalSpot(place.spot_id, place.personal_name, place.personal_timezone ?? undefined)
  : spots.some((spot) => spot.id === place.spot_id));
const name = z.string().trim().min(1).max(80);
const handle = z.string().regex(/^[a-z0-9_]{3,24}$/);
export const libraryAction = z.discriminatedUnion('action', [
  z.object({ action: z.literal('bookmark'), place: bookmark.optional(), spotId: id, saved: z.boolean() }),
  z.object({ action: z.literal('import'), places: z.array(bookmark).max(500) }),
  z.object({ action: z.literal('alert'), spotId: id, style: z.enum(['surf', 'wave', 'freeride']).nullable() }),
  z.object({ action: z.literal('create-list'), name }),
  z.object({ action: z.literal('rename-list'), listId: id, name }),
  z.object({ action: z.literal('delete-list'), listId: id }),
  z.object({ action: z.literal('list-spot'), listId: id, spotId: id, included: z.boolean() }),
  z.object({ action: z.literal('profile'), handle, discoverable: z.boolean() }),
  z.object({ action: z.literal('follow'), riderId: id, following: z.boolean() }),
  z.object({ action: z.literal('join-spot'), spotId: id, joined: z.boolean() }),
]);
type Action = z.infer<typeof libraryAction>;
type Place = z.infer<typeof bookmark>;
type Rider = { id: string; handle: string; discoverable: boolean };
type List = { id: string; name: string; private_list_spots: { spot_id: string }[] };
type Library = { places: Place[]; lists: List[]; profile?: Rider; follows: string[]; joined: string[] };

function read(database: DatabaseSync, userId: string): Library {
  const row = database.prepare('SELECT library FROM local_libraries WHERE user_id = ?').get(userId);
  return row ? JSON.parse(String(row.library)) : { places: [], lists: [], follows: [], joined: [] };
}

function visibleProfile(database: DatabaseSync, userId: string) {
  const profile = read(database, userId).profile;
  return profile?.discoverable ? profile : undefined;
}

export function localLibrary(database: DatabaseSync) {
  database.exec(`CREATE TABLE IF NOT EXISTS local_libraries (
    user_id TEXT PRIMARY KEY REFERENCES user(id) ON DELETE CASCADE,
    library TEXT NOT NULL CHECK(json_valid(library))
  )`);
  return {
    get(userId: string) {
      const { places, lists, profile, follows } = read(database, userId);
      return { places, lists, profile, follows: follows.flatMap((id) => visibleProfile(database, id) ?? []) };
    },
    riders(userId: string, query: { spot?: string; prefix?: string }) {
      const { spot, prefix } = query;
      if (prefix && !handle.safeParse(prefix).success) return { riders: [], joined: false };
      const rows = database.prepare(`
        SELECT json_extract(library, '$.profile') AS profile
        FROM local_libraries
        WHERE user_id <> ? AND json_extract(library, '$.profile.discoverable') = 1
        AND (? IS NULL OR EXISTS (SELECT 1 FROM json_each(library, '$.joined') WHERE value = ?))
        AND (? IS NULL OR instr(json_extract(library, '$.profile.handle'), ?) = 1)
        ORDER BY json_extract(library, '$.profile.handle') LIMIT 50
      `).all(userId, spot ?? null, spot ?? null, prefix ?? null, prefix ?? null);
      return { riders: rows.map((row) => JSON.parse(String(row.profile))), joined: !!spot && read(database, userId).joined.includes(spot) };
    },
    change(userId: string, action: Action) {
      // Read and write under one lock so different tabs cannot overwrite other changes.
      database.exec('BEGIN IMMEDIATE');
      try {
        const state = read(database, userId);
        const list = 'listId' in action ? state.lists.find((item) => item.id === action.listId) : undefined;
        const place = 'spotId' in action ? state.places.find((item) => item.spot_id === action.spotId) : undefined;
        const include = (item: Place) => {
          if (!state.places.some((entry) => entry.spot_id === item.spot_id)) state.places.push(item);
        };
        function checkName(name: string) {
          if (state.lists.some((item) => item !== list && item.name.toLowerCase() === name.toLowerCase())) {
            throw Error('duplicate');
          }
        }
        switch (action.action) {
          case 'bookmark':
            if (action.saved) {
              if (!action.place || action.place.spot_id !== action.spotId) throw Error('invalid_change');
              include(action.place);
            } else {
              state.places = state.places.filter((item) => item !== place);
              state.joined = state.joined.filter((id) => id !== action.spotId);
              for (const list of state.lists) list.private_list_spots = list.private_list_spots.filter(({ spot_id }) => spot_id !== action.spotId);
            }
            break;
          case 'import': action.places.forEach(include); break;
          case 'alert':
            if (!place) throw Error('missing_bookmark');
            place.alert_style = action.style;
            break;
          case 'create-list':
            checkName(action.name);
            state.lists.push({ id: randomUUID(), name: action.name, private_list_spots: [] });
            break;
          case 'rename-list':
            if (!list) throw Error('missing_list');
            checkName(action.name);
            list.name = action.name;
            break;
          case 'delete-list': state.lists = state.lists.filter((item) => item !== list); break;
          case 'list-spot':
            if (!list || (action.included && !place)) throw Error('invalid_change');
            list.private_list_spots = list.private_list_spots.filter(({ spot_id }) => spot_id !== action.spotId);
            if (action.included) list.private_list_spots.push({ spot_id: action.spotId });
            break;
          case 'profile':
            if (action.discoverable && database.prepare(`
              SELECT 1 FROM local_libraries WHERE user_id <> ?
              AND json_extract(library, '$.profile.handle') = ?
              AND json_extract(library, '$.profile.discoverable') = 1`).get(userId, action.handle)) throw Error('duplicate');
            state.profile = { id: userId, handle: action.handle, discoverable: action.discoverable };
            if (!action.discoverable) state.joined = [];
            break;
          case 'follow':
            state.follows = state.follows.filter((id) => id !== action.riderId);
            if (action.following) {
              if (userId === action.riderId || !visibleProfile(database, action.riderId)) throw Error('invalid_change');
              state.follows.push(action.riderId);
            }
            break;
          case 'join-spot':
            state.joined = state.joined.filter((id) => id !== action.spotId);
            if (action.joined) {
              if (!place || place.personal_name || !state.profile?.discoverable) throw Error('invalid_change');
              state.joined.push(action.spotId);
            }
            break;
        }
        database.prepare(`
          INSERT INTO local_libraries VALUES (?, ?)
          ON CONFLICT(user_id) DO UPDATE SET library = excluded.library
        `).run(userId, JSON.stringify(state));
        database.exec('COMMIT');
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    },
  };
}
