import { spots, spotPlaces } from '../src/catalogue.ts';
import { followedLists } from '../src/followedLists.ts';
import { normalize, searchSpots } from '../src/spotSearch.ts';

export function GET(req: Request) {
  if (req.method !== 'GET') return new Response('Use GET', { status: 405, headers: { Allow: 'GET' } });
  const url = new URL(req.url);
  const q = normalize(url.searchParams.get('q')?.trim() ?? '');
  const filter = url.searchParams.get('activity');
  const activity = filter === 'surf' || filter === 'windsurf' ? filter : undefined;
  const id = url.searchParams.get('id');
  const list = url.searchParams.get('list');
  if ([id, list, q || null].filter(Boolean).length > 1 || q.length > 100 ||
    (filter && !activity)) {
    return new Response('Invalid search', { status: 400 });
  }
  const tour = list && followedLists.find(({ id, tour }) => id === list || tour === list);
  if (list && !tour) return new Response('Unknown list', { status: 404 });
  const candidates = activity ? spots.filter((spot) => spot.activities.includes(activity)) : spots;
  const selected = id ? candidates.filter((spot) => spot.id === id)
    : tour ? tour.spotIds.flatMap((key) => candidates.find((spot) => spot.id === key) ?? [])
    : searchSpots(candidates, q).slice(0, 30);
  if (id && !selected.length) return new Response('Unknown spot', { status: 404 });
  return Response.json({
    schemaVersion: 1,
    spots: selected.map((spot) => ({
      ...spot,
      place: spotPlaces[spot.id],
      path: '/?spot=' + encodeURIComponent(spot.id),
    })),
    ...(!id && !q && !list ? { publicLists: followedLists.map(({ id, name }) => ({ id, name })) } : {}),
  }, { headers: { 'Cache-Control': 'public, max-age=60, s-maxage=600' } });
}

export default { fetch: GET };
