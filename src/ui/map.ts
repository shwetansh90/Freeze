// The street map. Loaded only when a game has a real location, to keep the first load light.
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { toLatLng, type LatLng } from '../sensors/sensors';
import { theme, wantsSatellite } from '../storage';

maplibregl.setWorkerUrl(workerUrl);

const STREETS = {
  day: 'https://tiles.openfreemap.org/styles/positron',
  night: 'https://tiles.openfreemap.org/styles/dark',
};
// Aerial photos, dimmed a little so the dots stay easy to see.
const SATELLITE: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    imagery: {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 18,
      attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
    },
  },
  layers: [{ id: 'imagery', type: 'raster', source: 'imagery', paint: { 'raster-brightness-max': 0.7, 'raster-saturation': -0.2 } }],
};
const chosenStyle = () => (wantsSatellite() ? SATELLITE : STREETS[theme()]);

export type Insets = { top: number; bottom: number; left: number; right: number };

export function boundsOf(center: LatLng, radius: number): [[number, number], [number, number]] {
  const r = radius * 1.07;
  const a = toLatLng(center, { x: -r, y: -r });
  const b = toLatLng(center, { x: r, y: r });
  return [[a.lng, a.lat], [b.lng, b.lat]];
}

export function createMap(container: HTMLElement, center: LatLng, radius: number, padding: Insets) {
  const map = new maplibregl.Map({
    container,
    style: chosenStyle(),
    bounds: boundsOf(center, radius),
    fitBoundsOptions: { padding },
    interactive: false,
    attributionControl: { compact: true },
  });
  // The credit stays one tap away instead of covering the screen.
  map.once('load', () => container.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
  const fit = (nextRadius = radius) => {
    radius = nextRadius;
    map.resize();
    map.fitBounds(boundsOf(center, radius), { animate: false, padding });
  };
  const restyle = () => map.setStyle(chosenStyle());
  return { map, fit, restyle };
}

export type GameMap = ReturnType<typeof createMap>;
