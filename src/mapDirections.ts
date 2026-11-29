import { Marker, type Map } from 'maplibre-gl';
import type { Activity, ForecastHour, Spot } from './types';
import { swellWindowGeometry } from './engine';

export function swellExposure(spot: Spot, activity: Activity, showSwell: boolean) {
  return showSwell ? (activity === 'surf' ? spot.surfReference?.swell : undefined) ?? spot.swellWindow : undefined;
}

export function directionLayers(el: HTMLElement, hour: ForecastHour | undefined, rotation: number, showSwell: boolean, scale: number, exposure?: [number, number]) {
  const arrows = [
    { kind: 'swell', bearing: showSwell ? hour?.swellDirection : undefined, start: 15, end: 40 },
    { kind: 'wind', bearing: hour?.windDirection, start: 49, end: 68 },
  ];
  const fragment = document.createDocumentFragment();
  const radius = 51 * scale;
  const dial = document.createElement('span');
  dial.className = 'direction-dial';
  dial.style.setProperty('--dial-radius', radius + 'px');
  if (exposure) {
    const sector = swellWindowGeometry(exposure);
    dial.dataset.exposure = exposure.join('-');
    dial.style.setProperty('--sector-start', sector.start - rotation + 'deg');
    dial.style.setProperty('--sector-width', sector.span + 'deg');
  }
  fragment.append(dial);
  ['N', 'E', 'S', 'W'].forEach((label, i) => {
    const tick = document.createElement('span');
    const angle = (i * 90 - rotation) * Math.PI / 180;
    tick.className = 'direction-tick';
    tick.textContent = label;
    tick.style.left = Math.sin(angle) * (radius + 9) + 'px';
    tick.style.top = -Math.cos(angle) * (radius + 9) + 'px';
    fragment.append(tick);
  });
  for (const { kind, bearing, start, end } of arrows) {
    if (bearing == null) continue;
    const axis = document.createElement('span');
    axis.className = 'direction-axis';
    axis.style.transform = 'rotate(' + (bearing - rotation) + 'deg)';
    axis.dataset.bearing = String(bearing);
    const arrow = document.createElement('span');
    arrow.className = 'map-arrow direction-' + kind;
    arrow.style.bottom = start * scale + 'px';
    arrow.style.height = (end - start) * scale + 'px';
    axis.append(arrow);
    fragment.append(axis);
  }
  el.replaceChildren(fragment);
}

type Box = { x: number; y: number; w: number; h: number };
const overlaps = (a: Box, b: Box) =>
  Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 4 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + 4;

export function spaceNearbyPins(map: Map, spot: Spot, pins: Marker[]) {
  const shifted = pins.map((pin) => {
    const position = document.createElement('span');
    position.className = 'nearby-location';
    position.setAttribute('aria-hidden', 'true');
    const line = document.createElement('span');
    position.append(line);
    const ground = new Marker({ element: position, opacityWhenCovered: 0 }).setLngLat(pin.getLngLat()).addTo(map);
    return { pin, ground, position, line };
  });
  function layout() {
    const radius = map.getContainer().clientWidth <= 740 ? 40 : 60;
    const center = map.project([spot.lon, spot.lat]);
    const occupied: Box[] = [{ x: center.x, y: center.y, w: radius * 2, h: radius * 2 }];
    for (const { pin, position, line } of shifted) {
      const { x, y } = map.project(pin.getLngLat());
      const element = pin.getElement();
      const w = element.offsetWidth, h = element.offsetHeight;
      const step = h + 6;
      const side = x < center.x ? -1 : 1;
      const across = side * (w + 10);
      const offsets = [[0, 0], [0, -step], [0, step], [across, 0], [across, -step],
        [across, step], [0, -2 * step], [0, 2 * step], [-across, -step], [-across, step]];
      const [dx, dy] = offsets.find(([dx, dy]) =>
        x + dx - w / 2 > 0 && x + dx + w / 2 < map.getContainer().clientWidth &&
        !occupied.some((box) => overlaps(box, { x: x + dx, y: y + dy, w, h }))) ?? offsets[0];
      occupied.push({ x: x + dx, y: y + dy, w, h });
      pin.setOffset([dx, dy]);
      position.style.visibility = dx || dy ? 'visible' : 'hidden';
      line.style.width = Math.hypot(dx, dy) + 'px';
      line.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)';
    }
  }
  layout();
  map.on('moveend', layout);
  return () => {
    map.off('moveend', layout);
    shifted.forEach(({ ground }) => ground.remove());
  };
}
