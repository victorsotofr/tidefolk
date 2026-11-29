import { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
maplibregl.setWorkerUrl(workerUrl);
import { Plus, Minus, RotateCcw } from 'lucide-react';
import { spots } from './catalogue';
import type { Activity, ForecastHour, Spot } from './types';
import type { FollowedList } from './followedLists';
import { nearbyBreaks } from './nearby';
import { directionLayers, spaceNearbyPins, swellExposure } from './mapDirections';
import type { Reading, Stop } from './conditions';
import type { TourEvent } from './tours';
import { loadCoastalMap, type BasemapState } from './coastalMap';
export type Target = { lon: number; lat: number; zoom: number } | { fit: Spot[] };
const grid: number[][][] = [];
for (let lon = -180; lon < 180; lon += 15)
  grid.push(Array.from({ length: 179 }, (_, i) => [lon, i - 89]));
for (let lat = -75; lat <= 75; lat += 15)
  grid.push(Array.from({ length: 361 }, (_, i) => [i - 180, lat]));
function homeCamera(node: HTMLDivElement, followedList: FollowedList | undefined, bookmarks: string[], exploring: boolean, personal: Spot[]) {
  const home = !followedList && !exploring ? [...spots, ...personal].find((s) => s.id === bookmarks.at(-1)) : undefined;
  return {
    center: home
      ? new maplibregl.LngLat(home.lon, home.lat)
      : followedList?.center ?? [-15, 18] as [number, number],
    zoom: Math.log2((Math.min(node.clientHeight * 0.84,
      node.clientWidth * (node.clientWidth <= 740 ? 0.84 : 0.96)) * Math.PI) / 512),
  };
}
export function AtlasMap(props: {
  target: Target | null;
  followedList?: FollowedList;
  competition?: TourEvent;
  exploring: boolean;
  bookmarks: string[];
  personal: Spot[];
  placingPin: boolean;
  onPin: (lat: number, lon: number) => void;
  activity: Activity;
  showSwell: boolean;
  spot?: Spot;
  hour?: ForecastHour;
  selectedId?: string;
  panelOpen: boolean;
  readings: Record<string, Reading>;
  route: Stop[];
  onSpot: (s: Spot) => void;
  onExplore: (r: string) => void;
  onRegion: (r: string, ids: string[]) => void;
}) {
  const node = useRef<HTMLDivElement>(null),
    map = useRef<maplibregl.Map | null>(null),
    latest = useRef(props),
    previousMode = useRef(props.exploring ? 'explore' : props.followedList?.id ?? 'saved');
  latest.current = props;
  const [ready, setReady] = useState(false),
    [failed, fail] = useState(false),
    [coastal, coast] = useState(false),
    [detailZoom, setDetailZoom] = useState(false),
    [showDirections, setShowDirections] = useState(false),
    [localCenter, setLocalCenter] = useState<{ lon: number; lat: number }>(),
    [basemap, setBasemap] = useState<BasemapState>('loading');
  useEffect(() => {
    if (!node.current) return;
    let m: maplibregl.Map;
    try {
      m = new maplibregl.Map({
        container: node.current,
        ...homeCamera(node.current, latest.current.followedList, latest.current.bookmarks, latest.current.exploring, latest.current.personal),
        minZoom: -2,
        attributionControl: false,
        cancelPendingTileRequestsWhileZooming: false,
        canvasContextAttributes: { antialias: true },
        style: {
          version: 8,
          projection: { type: 'globe' },
          sources: {
            relief: {
              type: 'raster',
              tiles: [
                new URL(
                  import.meta.env.BASE_URL + 'data/relief.webp',
                  location.href,
                ).href,
              ],
              tileSize: 512,
              minzoom: 0,
              maxzoom: 0,
            },
            sea: {
              type: 'geojson',
              data: import.meta.env.BASE_URL + 'data/ocean.json',
            },
            land: {
              type: 'geojson',
              data: import.meta.env.BASE_URL + 'data/world.json',
            },
            grid: {
              type: 'geojson',
              data: {
                type: 'Feature',
                properties: {},
                geometry: { type: 'MultiLineString', coordinates: grid },
              },
            },
          },
          layers: [
            {
              id: 'ocean',
              type: 'background',
              paint: { 'background-color': '#a5c9eb' },
            },
            {
              id: 'land',
              type: 'fill',
              source: 'land',
              paint: {
                'fill-color': '#eff0e8',
                'fill-outline-color': '#b4c0c8',
              },
            },
            {
              id: 'terrain',
              type: 'raster',
              source: 'relief',
              paint: {
                'raster-opacity': ['interpolate', ['linear'], ['zoom'], 3, 0.86, 5, 0],
                'raster-saturation': -0.25,
              },
            },
            {
              id: 'sea',
              type: 'fill',
              source: 'sea',
              paint: {
                'fill-color': '#a4c8e9',
                'fill-opacity': 1,
              },
            },
            {
              id: 'grid',
              type: 'line',
              source: 'grid',
              paint: {
                'line-color': '#597fa6',
                'line-width': 0.65,
                'line-opacity': ['interpolate', ['linear'], ['zoom'], 2.5, 0.18, 4.5, 0],
              },
            },
          ],
        },
      });
    } catch {
      fail(true);
      return;
    }
    map.current = m;
    const stopCoastalMap = loadCoastalMap(m, setBasemap);
    const surface = node.current.parentElement;
    let disposed = false;
    function updateSky() {
      if (!surface) return;
      const level = Math.max(0, Math.min(1, (4.1 - m.getZoom()) / 1.6));
      surface.style.setProperty('--space-opacity', level.toFixed(3));
      surface.dataset.space = String(level > 0.5);
    }
    updateSky();
    m.on('zoom', updateSky);
    m.on('load', () => {
      if (!disposed) setReady(true);
    });
    m.on('click', ({ lngLat }) => {
      if (latest.current.placingPin) latest.current.onPin(lngLat.lat, lngLat.lng);
    });
    m.on('moveend', () => {
      const close = m.getZoom() > 4;
      coast(close);
      setDetailZoom(m.getZoom() >= 8);
      const center = m.getCenter();
      setShowDirections(m.getZoom() >= 9);
      setLocalCenter(close ? { lon: center.lng, lat: center.lat } : undefined);
      if (!close) latest.current.onExplore('');
      if (close) {
        const relevant = spots.filter((s) => !s.facility && s.activities.includes(latest.current.activity));
        const nearest = relevant.reduce((a, b) =>
          m.getCenter().distanceTo(new maplibregl.LngLat(a.lon, a.lat)) <
          m.getCenter().distanceTo(new maplibregl.LngLat(b.lon, b.lat))
            ? a
            : b,
        );
        const distance = center.distanceTo(new maplibregl.LngLat(nearest.lon, nearest.lat));
        latest.current.onExplore(distance <= 90000 ? nearest.region : '');
      }
    });
    return () => {
      disposed = true;
      stopCoastalMap();
      m.remove();
      map.current = null;
    };
  }, []);
  useEffect(() => {
    const m = map.current;
    const mode = props.exploring ? 'explore' : props.followedList?.id ?? 'saved';
    if (!m || !node.current || !ready || previousMode.current === mode) return;
    previousMode.current = mode;
    if (m.getZoom() > 4 || latest.current.panelOpen) return;
    m.flyTo({
      ...homeCamera(node.current, props.followedList, latest.current.bookmarks, props.exploring, latest.current.personal),
      duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 650,
    });
  }, [props.exploring, props.followedList, ready]);
  useEffect(() => {
    if (!props.target || !map.current || !ready) return;
    const m = map.current;
    const panelOpen = latest.current.panelOpen;
    const duration = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 850;
    if ('fit' in props.target) {
      const bounds = new maplibregl.LngLatBounds();
      for (const s of props.target.fit) bounds.extend([s.lon, s.lat]);
      m.fitBounds(bounds, {
        maxZoom: 12,
        padding: {
          top: 76,
          bottom: panelOpen && innerWidth <= 740 ? Math.round(innerHeight * 0.63) : 85,
          left: 44,
          right: panelOpen && innerWidth > 740 ? 415 : 44,
        },
        duration,
      });
      return;
    }
    m.flyTo({
      center: [props.target.lon, props.target.lat],
      zoom: props.target.zoom,
      offset:
        panelOpen && props.target.zoom >= 12
          ? innerWidth > 740
            ? [-190, 0]
            : [0, -innerHeight * 0.23]
          : [0, 0],
      duration,
    });
  }, [props.target, ready]);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready) return;
    const markers: maplibregl.Marker[] = [];
    const nearbyPins: maplibregl.Marker[] = [];
    const bookmarkIds = new Set(props.bookmarks);
    const savedLayer = !props.followedList && !props.exploring;
    const all = [...spots, ...props.personal];
    const visible = m.getBounds();
    const candidates = all.filter((s) => props.exploring
      ? !s.facility && s.activities.includes(props.activity)
      : savedLayer ? bookmarkIds.has(s.id) : props.followedList?.spotIds.includes(s.id));
    const showClusters = !coastal || (props.exploring && !detailZoom);
    const featured = props.competition && all.find((spot) => spot.id === props.competition?.spotId && spot.id !== props.selectedId);
    if (featured && props.competition) {
      const button = document.createElement('button');
      button.className = 'marker tour-marker';
      const status = props.competition.status;
      const label = status === 'Completed' ? 'Latest' : status === 'Upcoming' ? 'Next' : status;
      button.textContent = label + ' · ' + featured.name;
      button.onclick = () => latest.current.onSpot(featured);
      markers.push(new maplibregl.Marker({ element: button, opacityWhenCovered: 0 }).setLngLat([featured.lon, featured.lat]).addTo(m));
    }
    const localIds = new Set(localCenter
      ? nearbyBreaks(localCenter, props.activity).map(({ spot }) => spot.id)
      : []);
    if (showClusters) {
      const groups: Spot[][] = [];
      for (const s of candidates) {
        if (s.id === featured?.id) continue;
        if (coastal && !visible.contains([s.lon, s.lat])) continue;
        if (s.id === props.selectedId || props.route.some((stop) => stop.id === s.id)) continue;
        const group = groups.find(([first]) => {
          const distance = new maplibregl.LngLat(first.lon, first.lat).distanceTo(new maplibregl.LngLat(s.lon, s.lat));
          return ((!coastal && first.region === s.region) || first.country === s.country) &&
            distance < (coastal ? 1200000 / 2 ** (m.getZoom() - 4) : 800000);
        });
        if (group) group.push(s);
        else groups.push([s]);
      }
      for (const group of groups) {
        const [first] = group;
        const el = document.createElement('button');
        const single = group.length === 1;
        el.className = 'marker cluster' + (savedLayer
          ? ' saved-cluster' + (single ? ' saved-single' : '')
          : single ? ' tour-single' : '');
        const content = document.createElement('span');
        content.className = 'cluster-mark';
        content.textContent = single ? '' : String(group.length);
        el.append(content);
        const area = group.some((s) => s.region !== first.region) ? first.country : first.region;
        const label = single
          ? first.name
          : area + ' · ' + group.length + (props.exploring ? ' breaks' : savedLayer ? ' saved breaks' : ' list spots');
        el.setAttribute('aria-label', label);
        el.dataset.label = label;
        el.onclick = () => group.length === 1
          ? latest.current.onSpot(first)
          : latest.current.onRegion(first.region, group.map((s) => s.id));
        markers.push(new maplibregl.Marker({ element: el, opacityWhenCovered: 0 })
          .setLngLat([first.lon, first.lat]).addTo(m));
      }
    }
    if (!coastal) {
      const labels: [string, number, number][] = [
        ['North Atlantic', -42, 28],
        ['South Atlantic', -25, -25],
        ['Africa', 20, 8],
        ['Europe', 30, 54],
        ['South America', -60, -13],
        ['North Pacific', -155, 24],
        ['Indian Ocean', 75, -16],
        ['Australia', 132, -25],
      ];
      for (const [name, lon, lat] of labels) {
        const el = document.createElement('span');
        el.className = 'geo-label';
        el.textContent = name;
        markers.push(
          new maplibregl.Marker({ element: el, opacityWhenCovered: 0 })
            .setLngLat([lon, lat])
            .addTo(m),
        );
      }
    }
    const layerIds = new Set(candidates.map((s) => s.id));
    for (const s of all) {
      if (s.id === featured?.id) continue;
      const index = props.route.findIndex((stop) => stop.id === s.id);
      const stop = props.route[index];
      const bookmarked = bookmarkIds.has(s.id);
      const selected = s.id === props.selectedId;
      const inLayer = layerIds.has(s.id);
      const nearby = !inLayer && detailZoom && localIds.has(s.id);
      if (!stop && !selected && (showClusters || (!nearby && (!inLayer || !visible.contains([s.lon, s.lat]))))) continue;
      const reading = props.readings[s.id];
      const el = document.createElement('button');
      // With a spot open, neighbours shrink to dots so the open spot and its forecast stay readable.
      const compact = !!props.selectedId && !selected && !stop;
      el.className = 'marker pin ' + (stop ? 'routepin' : (reading?.tone ?? 'neutral')) +
        (bookmarked ? ' bookmarked' : nearby ? ' nearby-pin' : ' discovery-pin') +
        (selected ? ' selected-pin' : '') + (selected && showDirections ? ' direction-anchor' : '') +
        (compact ? ' compact-pin' : '');
      const name = document.createElement('span');
      name.className = 'pin-name';
      name.textContent = stop
        ? index + 1 + ' · ' + s.name
        : s.name + (!nearby && reading?.label ? ' · ' + reading.label : '');
      el.append(name);
      el.setAttribute('aria-label', stop
        ? s.name + ' · ' + stop.date + ' · ' + stop.window
        : s.name + (bookmarked ? ' · saved' : nearby && !selected ? ' · nearby' : ''));
      el.onclick = () => latest.current.onSpot(s);
      const marker = new maplibregl.Marker({
        element: el,
        opacityWhenCovered: 0,
      }).setLngLat([s.lon, s.lat]).addTo(m);
      markers.push(marker);
      if (showDirections && !stop && !selected && !compact) nearbyPins.push(marker);
    }
    const coords = props.route
      .map((x) => spots.find((s) => s.id === x.id)!)
      .map((s) => [s.lon, s.lat]);
    const data = {
      type: 'FeatureCollection' as const,
      features:
        coords.length < 2
          ? []
          : [
              {
                type: 'Feature' as const,
                properties: {},
                geometry: { type: 'LineString' as const, coordinates: coords },
              },
            ],
    };
    if (m.getSource('route'))
      (m.getSource('route') as maplibregl.GeoJSONSource).setData(data);
    else {
      m.addSource('route', { type: 'geojson', data });
      m.addLayer({
        id: 'trip',
        type: 'line',
        source: 'route',
        paint: {
          'line-color': '#1c5eb7',
          'line-width': 3,
          'line-opacity': 0.85,
        },
      });
    }
    const selectedPin = all.find((spot) => spot.id === props.selectedId);
    const releasePins = selectedPin && nearbyPins.length ? spaceNearbyPins(m, selectedPin, nearbyPins) : undefined;
    return () => {
      releasePins?.();
      markers.forEach((marker) => marker.remove());
    };
  }, [ready, coastal, props.readings, props.route, props.followedList, props.competition, props.exploring, props.bookmarks, props.personal, props.selectedId, showDirections, detailZoom, localCenter, props.activity]);
  useEffect(() => {
    const m = map.current;
    const { spot, hour } = props;
    if (!m || !ready || !spot || !showDirections) return;
    const element = document.createElement('div');
    element.className = 'spot-directions';
    element.setAttribute('aria-hidden', 'true');
    const exposure = swellExposure(spot, props.activity, props.showSwell);
    const draw = () => directionLayers(element, hour, m.getBearing(), props.showSwell, m.getContainer().clientWidth <= 740 ? 0.74 : 1, exposure);
    draw();
    const marker = new maplibregl.Marker({ element, opacityWhenCovered: 0 })
      .setLngLat([spot.lon, spot.lat]).addTo(m);
    m.on('rotate', draw);
    m.on('resize', draw);
    return () => {
      m.off('rotate', draw);
      m.off('resize', draw);
      marker.remove();
    };
  }, [props.spot, props.hour, props.showSwell, props.activity, ready, showDirections]);
  useEffect(() => {
    const m = map.current;
    if (!m || !ready || !props.route.length) return;
    const bounds = new maplibregl.LngLatBounds();
    for (const stop of props.route) {
      const s = spots.find((s) => s.id === stop.id)!;
      bounds.extend([s.lon, s.lat]);
    }
    const desktop = window.innerWidth > 740;
    m.fitBounds(bounds, {
      maxZoom: 12,
      padding: {
        top: 85,
        bottom: desktop ? 90 : Math.round(innerHeight * 0.56),
        left: 58,
        right: desktop ? 405 : 40,
      },
      duration: matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 0
        : 650,
    });
  }, [props.route, ready]);
  return (
    <section className="maparea" data-globe={!coastal} data-basemap={basemap} data-placing={props.placingPin}
      aria-label={props.activity === 'surf' ? 'Surf atlas map' : 'Windsurf atlas map'}>
      <img
        className="fallback"
        hidden={ready}
        src={import.meta.env.BASE_URL + 'globe.svg'}
        alt="World globe"
      />
      <div className="canvas" ref={node} />
      <div className="tools">
        <button aria-label="Zoom in" onClick={() => map.current?.zoomIn()}>
          <Plus />
        </button>
        <button aria-label="Zoom out" onClick={() => map.current?.zoomOut()}>
          <Minus />
        </button>
        <button
          aria-label="Reset globe"
          onClick={() => {
            if (!node.current) return;
            map.current?.flyTo({
              ...homeCamera(node.current, props.followedList, props.bookmarks, props.exploring, props.personal),
              duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 650,
            });
          }}
        >
          <RotateCcw />
        </button>
      </div>
      <div className="credit">
        {failed
          ? 'Map unavailable · browse the index'
          : coastal && basemap === 'fallback'
            ? 'Coastal tiles unavailable · '
            : ''}
        Natural Earth · <a href="https://openfreemap.org">OpenFreeMap</a> ·{' '}
        <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>
        {' · '}<a href="https://equipements.sports.gouv.fr/" title="Ministère chargé des Sports">Data ES</a>
      </div>
    </section>
  );
}
