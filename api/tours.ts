import { loadTour, loadTourEvent } from '../server/tours.ts';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const tour = params.get('series');
  if (tour !== 'wsl' && tour !== 'pwa') return new Response('Unknown tour', { status: 400 });
  const id = params.get('event');
  const data = id ? await loadTourEvent(tour, id) : await loadTour(tour);
  if (!data) return new Response('Tour data unavailable', { status: 503 });
  return Response.json(data, { headers: { 'Cache-Control': 'public, max-age=30, s-maxage=120, stale-while-revalidate=240' } });
}
export default { fetch: GET };
