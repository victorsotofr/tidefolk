import type { ErrorEvent, LayerSpecification, Map, StyleSpecification } from 'maplibre-gl';

const styleUrl = 'https://tiles.openfreemap.org/styles/positron';
const paperId = 'coastal-paper';
const imageryId = 'coastal-imagery';
const detailZoom = 3;
export type BasemapState = 'loading' | 'detailed' | 'fallback';

export function loadCoastalMap(map: Map, report: (state: BasemapState) => void) {
  const controller = new AbortController();
  const sources: string[] = [];
  const layers: string[] = [];
  const vectors = new Set<string>();
  const receivedTiles = new Set<string>();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let installed = false;
  let loading = false;
  const failures = new Set<string>();
  let detailed = false;
  let lastAttempt = 0;
  let state: BasemapState = 'loading';

  function setState(next: BasemapState) {
    if (next === state) return;
    state = next;
    report(next);
  }

  function showDetail(show: boolean) {
    if (!installed || detailed === show) return;
    detailed = show;
    // Tile-backed layers can draw as they arrive. The full-viewport land colour
    // only covers the fallback once those layers cover the current view.
    map.setPaintProperty(paperId, 'background-opacity', show
      ? ['interpolate', ['linear'], ['zoom'], detailZoom, 0, 4.4, 1]
      : 0);
  }

  function addLayer(layer: LayerSpecification) {
    layers.push(layer.id);
    map.addLayer(layer, map.getLayer('trip') ? 'trip' : undefined);
  }

  async function install() {
    const now = Date.now();
    if (loading || installed || controller.signal.aborted || now - lastAttempt < 1000) return;
    lastAttempt = now;
    loading = true;
    failures.clear();
    setState('loading');
    try {
      const response = await fetch(styleUrl, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
      });
      if (!response.ok) throw new Error('Coastal style unavailable');
      const style: StyleSpecification = await response.json();
      if (controller.signal.aborted) return;
      const detailLayers = style.layers.filter((layer) => layer.type !== 'background' &&
        !(layer.type === 'symbol' && layer.layout?.['icon-image']));
      const used = new Set(detailLayers.flatMap((layer) => 'source' in layer ? [layer.source] : []));
      const imagery = style.sources.ne2_shaded?.type === 'raster' ? 'ne2_shaded' : undefined;
      if (imagery) used.add(imagery);
      for (const id of used) {
        const source = style.sources[id];
        if (source.type === 'vector') vectors.add(id);
        sources.push(id);
        map.addSource(id, source);
      }
      if (!vectors.size) throw new Error('Coastal style has no vector sources');
      if (style.glyphs) map.setGlyphs(style.glyphs);
      if (imagery) addLayer({
        id: imageryId, type: 'raster', source: imagery, minzoom: 2.5,
        paint: {
          'raster-opacity': ['interpolate', ['linear'], ['zoom'], 2.5, 0, 4, 1],
          'raster-saturation': -0.25,
          'raster-fade-duration': reducedMotion ? 0 : 300,
        },
      });
      addLayer({
        id: paperId, type: 'background', minzoom: detailZoom,
        paint: {
          'background-color': '#f1f3f4',
          'background-opacity': 0,
          'background-opacity-transition': { duration: reducedMotion ? 0 : 240, delay: 0 },
        },
      });
      for (const layer of detailLayers) {
        addLayer(layer.type === 'fill' && layer.id === 'water'
          ? { ...layer, minzoom: Math.max(detailZoom, layer.minzoom ?? 0),
            paint: { ...layer.paint, 'fill-color': '#b5d4f0' } }
          : { ...layer, minzoom: Math.max(detailZoom, layer.minzoom ?? 0) });
      }
      installed = true;
    } catch {
      if (controller.signal.aborted) return;
      for (const id of layers.splice(0).reverse()) if (map.getLayer(id)) map.removeLayer(id);
      for (const id of sources.splice(0).reverse()) if (map.getSource(id)) map.removeSource(id);
      vectors.clear();
      receivedTiles.clear();
      setState('fallback');
    } finally {
      loading = false;
    }
  }

  const tileArrived = (event: { sourceId?: string; coord?: unknown }) => {
    if (event.sourceId && event.coord && vectors.has(event.sourceId)) {
      receivedTiles.add(event.sourceId);
      failures.delete(event.sourceId);
    }
  };
  const checkCoverage = () => {
    if (!installed || map.getZoom() < detailZoom) return;
    const ready = !failures.size && [...vectors].every((id) => receivedTiles.has(id) && map.isSourceLoaded(id));
    showDetail(ready);
    setState(failures.size ? 'fallback' : ready ? 'detailed' : 'loading');
  };
  const onError = (event: ErrorEvent) => {
    if ('sourceId' in event && typeof event.sourceId === 'string' && vectors.has(event.sourceId)) {
      failures.add(event.sourceId);
      checkCoverage();
    }
  };
  const onMoveEnd = () => { if (map.getZoom() >= detailZoom) void install(); };

  map.on('load', install);
  map.on('moveend', onMoveEnd);
  map.on('sourcedata', tileArrived);
  map.on('error', onError);
  map.on('render', checkCoverage);
  return () => {
    controller.abort();
    map.off('load', install);
    map.off('moveend', onMoveEnd);
    map.off('sourcedata', tileArrived);
    map.off('error', onError);
    map.off('render', checkCoverage);
  };
}
