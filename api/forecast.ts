import { spots } from '../src/catalogue.ts';
import { defaults, profileValid } from '../src/engine.ts';
import { conditions } from '../src/conditions.ts';
import { snapshot } from '../server/forecast.ts';
import { personalSpot } from '../src/personalSpots.ts';
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const id = q.get('id');
  const spot = id ? spots.find((s) => s.id === id) ?? personalSpot(id) : undefined;
  if (spot) return Response.json((await snapshot(spot)) ?? null);
  let profile =
    Object.values(defaults).find((p) => p.style === q.get('style')) ??
    defaults.surf;
  if (q.has('profile')) {
    try {
      const p = JSON.parse(q.get('profile')!);
      if (!profileValid(p)) throw Error();
      profile = p;
    } catch {
      return new Response('Invalid riding profile', { status: 400 });
    }
  }
  const entries = await Promise.all(
    spots
      .filter((s) => s.region === q.get('region') && s.activities.includes(profile.activity))
      .slice(0, 12)
      .map(async (s) => [
        s.id,
        conditions(
          s,
          profile,
          q.get('when') === 'tomorrow' ? 'tomorrow' : 'now',
          await snapshot(s),
        ),
      ]),
  );
  return Response.json(Object.fromEntries(entries));
}
export default { fetch: GET };
