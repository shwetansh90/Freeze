// The street map. Loaded only when a game has a real location, to keep the first load light.
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { toLatLng, type LatLng } from '../sensors/sensors';
import { theme, wantsSatellite } from '../storage';
import { addBuildings } from './buildings';

maplibregl.setWorkerUrl(workerUrl);

const STREETS = {
  day: 'https://tiles.openfreemap.org/styles/positron',
  night: 'https://tiles.openfreemap.org/styles/dark',
};
// Aerial photos, toned to match the time of day.
const satellite = (night: boolean): maplibregl.StyleSpecification => ({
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
  layers: [
    { id: 'ground', type: 'background', paint: { 'background-color': night ? '#05080f' : '#c9d6dd' } },
    {
      id: 'imagery',
      type: 'raster',
      source: 'imagery',
      paint: night
        ? { 'raster-brightness-max': 0.38, 'raster-saturation': -0.45 }
        : { 'raster-brightness-max': 0.92, 'raster-saturation': 0.05, 'raster-contrast': 0.08 },
    },
  ],
});
const chosenStyle = () => (wantsSatellite() ? satellite(theme() === 'night') : STREETS[theme()]);
const TILT = 55;

export type Insets = { top: number; bottom: number; left: number; right: number };

export function boundsOf(center: LatLng, radius: number): [[number, number], [number, number]] {
  const r = radius * 1.07;
  const a = toLatLng(center, { x: -r, y: -r });
  const b = toLatLng(center, { x: r, y: r });
  return [[a.lng, a.lat], [b.lng, b.lat]];
}

export function createMap(container: HTMLElement, center: LatLng, radius: number, padding: Insets, tilt = true) {
  const map = new maplibregl.Map({
    container,
    style: chosenStyle(),
    bounds: boundsOf(center, radius),
    fitBoundsOptions: { padding },
    interactive: false,
    maxPitch: 60,
    attributionControl: { compact: true },
  });
  // The credit stays one tap away instead of covering the screen.
  map.once('load', () => container.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
  map.on('style.load', () => void addBuildings(map, theme()));
  // The camera swings down into the scene, once.
  if (tilt) map.once('load', () => map.easeTo({ pitch: TILT, duration: 1600 }));
  const fit = (nextRadius = radius) => {
    radius = nextRadius;
    map.resize();
    map.fitBounds(boundsOf(center, radius), { animate: false, padding });
    if (tilt) map.setPitch(TILT);
  };
  // A full reload of the style, so the buildings are added again.
  const restyle = () => map.setStyle(chosenStyle(), { diff: false });
  return { map, fit, restyle };
}

export type GameMap = ReturnType<typeof createMap>;
