// The 3D scene: buildings for any location from Overture Maps (Google, Microsoft and
// OpenStreetMap footprints), plus the ones a host has added by hand.
// Overture offers these tiles for looking around, not for heavy commercial use.
import type * as GeoJSON from 'geojson';
import * as maplibregl from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import type { Built } from '../engine/session';
import type { Theme } from '../storage';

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

export function setBuilt(map: maplibregl.Map, built: Built[]) {
  (map.getSource('built') as maplibregl.GeoJSONSource | undefined)?.setData(features(built));
}

/** Names stay readable above the buildings. */
function raiseNames(map: maplibregl.Map) {
  for (const id of ['road-names', 'place-names']) if (map.getLayer(id)) map.moveLayer(id);
}

export async function addScenery(map: maplibregl.Map, look: Theme, built: () => Built[]) {
  const { sun, sky, haze } = LOOKS[look];
  map.setLight({ anchor: 'map', color: sun, intensity: 0.5, position: [1.3, 220, 40] });
  map.setSky({ 'sky-color': sky, 'horizon-color': haze, 'fog-color': haze, 'fog-ground-blend': 0.6, 'sky-horizon-blend': 0.6 });
  if (!map.getSource('built')) {
    map.addSource('built', { type: 'geojson', data: features(built()) });
    addBlocks(map, 'built', look, undefined, LOOKS[look].added);
  }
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
  raiseNames(map);
}
