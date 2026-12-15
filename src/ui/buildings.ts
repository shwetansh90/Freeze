// 3D buildings for any location, from Overture Maps (Google, Microsoft and OpenStreetMap footprints).
// Overture offers these tiles for looking around, not for heavy commercial use.
import * as maplibregl from 'maplibre-gl';
import { Protocol } from 'pmtiles';
import type { Theme } from '../storage';

const HOST = 'https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com';
const FALLBACK = '2026-11-18.0';

maplibregl.addProtocol('pmtiles', new Protocol().tile);

/** Overture removes old releases, so ask which is newest. */
const release: Promise<string> = fetch(`${HOST}/?list-type=2&prefix=tiles/&delimiter=/`)
  .then((r) => r.text())
  .then((xml) => [...xml.matchAll(/<Prefix>tiles\/([\d.-]+)\/<\/Prefix>/g)].map((m) => m[1]).sort().pop() ?? FALLBACK)
  .catch(() => FALLBACK);

const COLORS: Record<Theme, string> = { day: '#f2ede4', night: '#2a3d63' };

export async function addBuildings(map: maplibregl.Map, look: Theme) {
  const url = `pmtiles://${HOST}/tiles/${await release}/buildings.pmtiles`;
  // The map may have been closed or restyled while we were asking.
  if (!map.style || map.getSource('buildings')) return;
  map.addSource('buildings', {
    type: 'vector',
    url,
    attribution: 'Buildings © Overture Maps, Google, Microsoft, OpenStreetMap',
  });
  map.addLayer({
    id: 'buildings',
    type: 'fill-extrusion',
    source: 'buildings',
    'source-layer': 'building',
    minzoom: 14,
    paint: {
      'fill-extrusion-color': COLORS[look],
      // Most footprints carry no height, so they get about three floors.
      'fill-extrusion-height': ['case', ['has', 'height'], ['get', 'height'], ['has', 'num_floors'], ['*', ['get', 'num_floors'], 3.2], 10],
      'fill-extrusion-opacity': 0.82,
      'fill-extrusion-vertical-gradient': true,
    },
  });
}
