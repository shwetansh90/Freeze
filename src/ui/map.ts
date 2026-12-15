// The street map. Loaded only when a game has a real location, to keep the first load light.
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { toLatLng, type LatLng } from '../sensors/sensors';
import { theme, wantsSatellite } from '../storage';
import { addScenery, setBuilt } from './buildings';
import type { Built } from '../engine/session';

maplibregl.setWorkerUrl(workerUrl);

const STREETS = {
  day: 'https://tiles.openfreemap.org/styles/positron',
  night: 'https://tiles.openfreemap.org/styles/dark',
};
// What the photo cannot say: where the roads, greenery and water are, and what places are called.
const details = (night: boolean): maplibregl.LayerSpecification[] => {
  const text = { 'text-color': night ? '#cfe0ff' : '#ffffff', 'text-halo-color': '#05080fd9', 'text-halo-width': 1.4 };
  const roads: maplibregl.ExpressionSpecification = ['match', ['get', 'class'], ['path', 'track'], false, true];
  return [
    { id: 'green', type: 'fill', source: 'osm', 'source-layer': 'landcover', filter: ['match', ['get', 'class'], ['wood', 'grass'], true, false], paint: { 'fill-color': '#3fae5a', 'fill-opacity': night ? 0.12 : 0.2 } },
    { id: 'water', type: 'fill', source: 'osm', 'source-layer': 'water', paint: { 'fill-color': night ? '#0d3f6e' : '#3d9bd6', 'fill-opacity': 0.55 } },
    { id: 'roads', type: 'line', source: 'osm', 'source-layer': 'transportation', filter: roads, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': night ? '#4d6ea8' : '#ffffff', 'line-opacity': 0.55, 'line-width': ['interpolate', ['exponential', 2], ['zoom'], 14, 1.5, 19, 22] } },
    { id: 'paths', type: 'line', source: 'osm', 'source-layer': 'transportation', filter: ['!', roads], paint: { 'line-color': night ? '#6f8fc4' : '#ffe9c2', 'line-width': 2, 'line-dasharray': [2, 2] } },
    { id: 'road-names', type: 'symbol', source: 'osm', 'source-layer': 'transportation_name', layout: { 'symbol-placement': 'line', 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 11 }, paint: text },
    { id: 'place-names', type: 'symbol', source: 'osm', 'source-layer': 'poi', layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-max-width': 8 }, paint: text },
  ];
};

// Aerial photos, toned to match the time of day.
const satellite = (night: boolean): maplibregl.StyleSpecification => ({
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {
    // Roads, greenery, water and names from OpenStreetMap, refreshed weekly.
    osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
    imagery: {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 18,
      attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
    },
  },
  layers: [
    { id: 'ground', type: 'background', paint: { 'background-color': night ? '#0b101c' : '#d8d2c8' } },
    {
      id: 'imagery',
      type: 'raster',
      source: 'imagery',
      paint: night
        ? { 'raster-brightness-max': 0.38, 'raster-saturation': -0.45 }
        : { 'raster-brightness-max': 0.92, 'raster-saturation': 0.05, 'raster-contrast': 0.08 },
    },
    ...details(night),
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

type Options = {
  /** Tilted 3D view; flat otherwise. */
  tilt?: boolean;
  /** Whether fingers can move the map. */
  touch?: boolean;
  /** Aerial photos even if the player prefers the plain map. */
  photo?: boolean;
  built?: Built[];
};

export function createMap(container: HTMLElement, center: LatLng, radius: number, padding: Insets, options: Options = {}) {
  const { tilt = false, touch = false, photo = false } = options;
  let built = options.built ?? [];
  const style = () => (photo ? satellite(theme() === 'night') : chosenStyle());
  const map = new maplibregl.Map({
    container,
    style: style(),
    bounds: boundsOf(center, radius),
    fitBoundsOptions: { padding },
    interactive: touch,
    maxPitch: 65,
    attributionControl: { compact: true },
  });
  // The credit stays one tap away instead of covering the screen.
  map.once('load', () => container.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
  map.on('style.load', () => void addScenery(map, theme(), () => built, center));

  const fit = (nextRadius = radius) => {
    radius = nextRadius;
    map.resize();
    map.jumpTo({ bearing: 0, pitch: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
    map.fitBounds(boundsOf(center, radius), { animate: false, padding });
    if (tilt) map.setPitch(TILT);
  };

  const gestures = () => [map.dragPan, map.dragRotate, map.scrollZoom, map.touchZoomRotate, map.touchPitch, map.doubleClickZoom];
  let following = false;
  /** Glide the camera to sit behind `at`, facing `bearing` degrees. `step` is 0 to 1. */
  const follow = (at: LatLng, bearing: number, step: number) => {
    if (!following) for (const g of gestures()) g.disable();
    following = true;
    const now = map.getCenter();
    const turn = ((bearing - map.getBearing() + 540) % 360) - 180;
    map.jumpTo({
      center: [now.lng + (at.lng - now.lng) * step, now.lat + (at.lat - now.lat) * step],
      bearing: map.getBearing() + turn * step * 0.5,
      pitch: map.getPitch() + (62 - map.getPitch()) * step,
      zoom: map.getZoom() + (18.3 - map.getZoom()) * step,
      // Keeps you in the lower half, with the ground ahead in view.
      padding: { top: container.clientHeight * 0.36, bottom: container.clientHeight * 0.18, left: 0, right: 0 },
    });
  };
  const overview = () => {
    following = false;
    if (touch) for (const g of gestures()) g.enable();
    fit();
  };

  // A full reload of the style, so the buildings are added again.
  const restyle = () => map.setStyle(style(), { diff: false });
  const update = (next: Built[]) => {
    built = next;
    setBuilt(map, built);
  };
  // The camera swings down into the scene, once.
  if (tilt) map.once('load', () => !following && map.easeTo({ pitch: TILT, duration: 1600 }));
  return { map, fit, follow, overview, restyle, update };
}

export type GameMap = ReturnType<typeof createMap>;
