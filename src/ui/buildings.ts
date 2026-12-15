// The 3D scene: buildings for any location from Overture Maps (Google, Microsoft and
// OpenStreetMap footprints), plus the ones a host has added by hand.
// Overture offers these tiles for looking around, not for heavy commercial use.
import type * as GeoJSON from 'geojson';
import * as maplibregl from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import type { Built } from '../engine/session';
import type { Theme } from '../storage';
import { REPLACED, blocks, courts, floorGlow, floorLines, names, onCampus, pitch, rooftops, trees } from './campus';

const HOST = 'https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com';
const FALLBACK = '2026-11-18.0';

maplibregl.addProtocol('pmtiles', new Protocol().tile);

/** Overture removes old releases, so ask which is newest. */
const release: Promise<string> = fetch(`${HOST}/?list-type=2&prefix=tiles/&delimiter=/`)
  .then((r) => r.text())
  .then((xml) => [...xml.matchAll(/<Prefix>tiles\/([\d.-]+)\/<\/Prefix>/g)].map((m) => m[1]).sort().pop() ?? FALLBACK)
  .catch(() => FALLBACK);

const LOOKS = {
  day: { low: '#e6dbc7', glass: '#4f6b85', roof: '#fbf7ef', added: '#ffb26b', shade: 0.32, sun: '#fff2dc', sky: '#7fb6e8', haze: '#dbe9f4' },
  night: { low: '#1f3155', glass: '#ffd27a', roof: '#2c4570', added: '#ff8a45', shade: 0.55, sun: '#9fc4ff', sky: '#070b18', haze: '#16233f' },
};

const HEIGHT: maplibregl.ExpressionSpecification = [
  // Most footprints carry no height, so they get about three floors.
  'case', ['has', 'height'], ['get', 'height'], ['has', 'num_floors'], ['*', ['get', 'num_floors'], 3.2], 10,
];

/** A square of wall with one window, repeated over every side of a building. */
function facade(map: maplibregl.Map, name: string, wall: string, glass: string) {
  if (map.hasImage(name)) return name;
  const tile = document.createElement('canvas');
  tile.width = tile.height = 16;
  const g = tile.getContext('2d')!;
  g.fillStyle = wall;
  g.fillRect(0, 0, 16, 16);
  g.fillStyle = glass;
  g.fillRect(3, 4, 10, 8);
  g.fillStyle = 'rgba(255,255,255,.28)';
  g.fillRect(3, 4, 10, 2);
  map.addImage(name, g.getImageData(0, 0, 16, 16));
  return name;
}

/** Rishihood's red brick, with a cream jaali screen beside each window. */
function brick(map: maplibregl.Map, look: Theme) {
  const name = `brick-${look}`;
  if (map.hasImage(name)) return name;
  const night = look === 'night';
  const tile = document.createElement('canvas');
  tile.width = tile.height = 24;
  const g = tile.getContext('2d')!;
  g.fillStyle = night ? '#4a2219' : '#b4553a';
  g.fillRect(0, 0, 24, 24);
  g.fillStyle = 'rgba(0,0,0,.16)';
  for (let y = 3; y < 24; y += 4) g.fillRect(0, y, 24, 1);
  g.fillStyle = night ? '#8a6a48' : '#ead9b8';
  g.fillRect(3, 4, 8, 17);
  g.fillStyle = night ? '#3a281c' : '#a8825a';
  for (let y = 6; y < 20; y += 3) for (let x = 4 + (y % 2); x < 10; x += 3) g.fillRect(x, y, 1, 1);
  g.fillStyle = night ? '#ffd27a' : '#35505f';
  g.fillRect(13, 5, 8, 15);
  g.fillStyle = night ? '#4a2219' : '#d9cdbb';
  g.fillRect(16, 5, 1, 15);
  map.addImage(name, g.getImageData(0, 0, 24, 24));
  return name;
}

/** The campus model: grounds, brick blocks, rooftops, trees and block names. */
function addCampus(map: maplibregl.Map, look: Theme) {
  if (map.getSource('campus')) return;
  const night = look === 'night';
  map.addSource('campus-pitch', { type: 'geojson', data: pitch() });
  map.addLayer({ id: 'pitch', type: 'fill', source: 'campus-pitch', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': ['coalesce', ['get', 'color'], night ? '#143d24' : '#4f9a4a'], 'fill-opacity': night ? 0.75 : 0.95 } });
  map.addLayer({ id: 'pitch-lines', type: 'line', source: 'campus-pitch', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': '#fff', 'line-opacity': night ? 0.45 : 0.9, 'line-width': 1.6 } });

  map.addSource('campus-courts', { type: 'geojson', data: courts() });
  map.addLayer({ id: 'courts', type: 'fill', source: 'campus-courts', filter: ['==', ['get', 'kind'], 'area'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': night ? 0.75 : 0.95 } });
  map.addLayer({ id: 'court-lines', type: 'line', source: 'campus-courts', filter: ['==', ['get', 'kind'], 'line'], paint: { 'line-color': '#fff', 'line-width': 1.4, 'line-opacity': night ? 0.6 : 1 } });
  map.addLayer({ id: 'court-fence', type: 'fill-extrusion', source: 'campus-courts', filter: ['==', ['get', 'kind'], 'fence'], paint: { 'fill-extrusion-color': '#3a4d42', 'fill-extrusion-height': 3.6, 'fill-extrusion-opacity': 0.4 } });
  map.addLayer({ id: 'court-props', type: 'fill-extrusion', source: 'campus-courts', filter: ['==', ['get', 'kind'], 'prop'], paint: { 'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'height'] } });

  map.addSource('campus', { type: 'geojson', data: blocks() });
  map.addLayer({ id: 'campus-shadow', type: 'fill', source: 'campus', paint: { 'fill-color': '#000', 'fill-opacity': LOOKS[look].shade, 'fill-translate': [14, 11], 'fill-translate-anchor': 'map' } });
  map.addLayer({ id: 'campus-walls', type: 'fill-extrusion', source: 'campus', paint: { 'fill-extrusion-pattern': brick(map, look), 'fill-extrusion-height': ['get', 'height'], 'fill-extrusion-vertical-gradient': true } });
  map.addSource('campus-floors', { type: 'geojson', data: floorLines() });
  map.addLayer({ id: 'campus-floor-lines', type: 'fill-extrusion', source: 'campus-floors', paint: { 'fill-extrusion-color': night ? '#8a7560' : '#fff6e4', 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'height'], 'fill-extrusion-opacity': 0.9 } });
  map.addSource('floor-glow', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
  map.addLayer({ id: 'floor-glow', type: 'fill-extrusion', source: 'floor-glow', paint: { 'fill-extrusion-color': '#ffe27a', 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'height'], 'fill-extrusion-opacity': 0.8 } });
  map.addLayer({ id: 'campus-roof', type: 'fill-extrusion', source: 'campus', paint: { 'fill-extrusion-color': night ? '#3b3f4a' : '#b9b2a6', 'fill-extrusion-base': ['get', 'height'], 'fill-extrusion-height': ['+', ['get', 'height'], 0.7] } });

  for (const [id, data] of [['campus-rooftops', rooftops()], ['campus-trees', trees()]] as const) {
    map.addSource(id, { type: 'geojson', data });
    map.addLayer({ id, type: 'fill-extrusion', source: id, paint: { 'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'height'], 'fill-extrusion-opacity': night ? 0.6 : 1 } });
  }

  map.addSource('campus-names', { type: 'geojson', data: names() });
  map.addLayer({
    id: 'campus-names',
    type: 'symbol',
    source: 'campus-names',
    minzoom: 15.5,
    layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-max-width': 8 },
    paint: { 'text-color': '#ffffff', 'text-halo-color': '#05080fe6', 'text-halo-width': 1.6 },
  });
}

/** Ground shadow, walls with windows and a roof slab, so blocks read as buildings. */
function addBlocks(map: maplibregl.Map, source: string, look: Theme, layer?: string, roof?: string) {
  const { low, glass, shade } = LOOKS[look];
  const from = { source, ...(layer && { 'source-layer': layer }), minzoom: 14 };
  map.addLayer({
    ...from,
    id: `${source}-shadow`,
    type: 'fill',
    paint: { 'fill-color': '#000', 'fill-opacity': shade, 'fill-translate': [9, 7], 'fill-translate-anchor': 'map' },
  });
  map.addLayer({
    ...from,
    id: `${source}-walls`,
    type: 'fill-extrusion',
    paint: {
      'fill-extrusion-pattern': facade(map, `facade-${look}`, low, glass),
      'fill-extrusion-height': HEIGHT,
      'fill-extrusion-vertical-gradient': true,
    },
  });
  map.addLayer({
    ...from,
    id: `${source}-roof`,
    type: 'fill-extrusion',
    paint: {
      'fill-extrusion-color': roof ?? LOOKS[look].roof,
      'fill-extrusion-base': HEIGHT,
      'fill-extrusion-height': ['+', HEIGHT, 0.7],
    },
  });
}

const features = (built: Built[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: built.map((b) => ({
    type: 'Feature',
    properties: { height: b.floors * 3.2 },
    geometry: { type: 'Polygon', coordinates: [[...b.ring, b.ring[0]]] },
  })),
});

/** Lights the floor you are on, or nothing when you are outside. */
export function setFloorGlow(map: maplibregl.Map, at: { index: number; floor: number } | null) {
  (map.getSource('floor-glow') as maplibregl.GeoJSONSource | undefined)?.setData(at ? floorGlow(at.index, at.floor) : { type: 'FeatureCollection', features: [] });
}

export function setBuilt(map: maplibregl.Map, built: Built[]) {
  (map.getSource('built') as maplibregl.GeoJSONSource | undefined)?.setData(features(built));
}

/** Names stay readable above the buildings. */
function raiseNames(map: maplibregl.Map) {
  for (const id of ['road-names', 'place-names', 'campus-names']) if (map.getLayer(id)) map.moveLayer(id);
}

export async function addScenery(map: maplibregl.Map, look: Theme, built: () => Built[], at: { lat: number; lng: number }) {
  const campus = onCampus(at);
  const { sun, sky, haze } = LOOKS[look];
  map.setLight({ anchor: 'map', color: sun, intensity: 0.5, position: [1.3, 220, 40] });
  map.setSky({ 'sky-color': sky, 'horizon-color': haze, 'fog-color': haze, 'fog-ground-blend': 0.6, 'sky-horizon-blend': 0.6 });
  if (!map.getSource('built')) {
    map.addSource('built', { type: 'geojson', data: features(built()) });
    addBlocks(map, 'built', look, undefined, LOOKS[look].added);
  }
  if (campus) addCampus(map, look);
  raiseNames(map);
  const url = `pmtiles://${HOST}/tiles/${await release}/buildings.pmtiles`;
  // The map may have been closed or restyled while we were asking.
  if (!map.style || map.getSource('buildings')) return;
  map.addSource('buildings', {
    type: 'vector',
    url,
    attribution: 'Buildings © Overture Maps, Google, Microsoft, OpenStreetMap',
  });
  addBlocks(map, 'buildings', look, 'building');
  // Where the campus is modelled, the plain footprints step aside.
  if (campus)
    for (const part of ['shadow', 'walls', 'roof']) map.setFilter(`buildings-${part}`, ['!', ['in', ['get', 'id'], ['literal', REPLACED]]]);
  raiseNames(map);
}
