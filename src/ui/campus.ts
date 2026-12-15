// Rishihood University, Sonipat, modelled from the university's site plan and lined up with
// satellite imagery. Positions are metres east and north of the campus point.
// Only blocks that show in the January 2025 imagery are built here.
import type * as GeoJSON from 'geojson';

const ORIGIN = { lat: 28.983961, lng: 77.090618 };
const M_PER_LAT = 111320;
const M_PER_LNG = Math.cos((ORIGIN.lat * Math.PI) / 180) * M_PER_LAT;

type XY = [number, number];
const box = (e1: number, n1: number, e2: number, n2: number): XY[] => [[e1, n1], [e2, n1], [e2, n2], [e1, n2]];
const lngLat = ([e, n]: XY): XY => [ORIGIN.lng + e / M_PER_LNG, ORIGIN.lat + n / M_PER_LAT];

/** Whether a game centred here should show the campus. */
export const onCampus = (at: { lat: number; lng: number }) =>
  Math.hypot((at.lat - ORIGIN.lat) * M_PER_LAT, (at.lng - ORIGIN.lng) * M_PER_LNG) < 700;

/** Footprints in the open data that this model replaces. */
export const REPLACED = [
  '3526f8ba-52c5-4019-a1b7-5c78a016e0da',
  '300748ba-ade1-4f3e-a640-034c91d6d8d3',
  '88813c5b-4352-4793-af3e-58dc1875c2ca',
  '8f7a14e7-520e-402e-84ec-4fc9aaf39d0f',
  'de7d4c24-e103-4a30-b381-dd5de18ae367',
  '07811c71-2289-4c70-a966-38e68b478a49',
];

const BLOCKS: { name?: string; floors: number; ring: XY[]; solar?: boolean }[] = [
  { name: 'Academic Block A', floors: 7, ring: [[-43.2, -137.7], [-53.7, -137.7], [-54.2, -94.9], [-67.8, -95.4], [-67.8, -86.6], [-39.6, -86], [-39.6, -101.7], [-43.2, -101.7]] },
  { name: 'Academic Block B', floors: 6, ring: [[-21.3, -133.6], [-21.3, -122.6], [16.3, -122.6], [16.8, -142.4], [1.7, -143], [1.7, -136.2], [-9.3, -136.2], [-9.3, -141.9], [-16.1, -141.9], [-16.1, -133.6]] },
  { name: 'Academic Block C', floors: 5, ring: [[17.4, -106.4], [-10.9, -106.4], [-11.4, -78.7], [16.8, -78.2]] },
  { name: 'Hostel Block 1', floors: 7, ring: [[-60, 104.6], [-59.4, 132.8], [-47.4, 132.3], [-47.9, 104.1]] },
  { name: 'Hostel Block 2', floors: 7, ring: box(-67, 28, -45, 96) },
  { name: 'Hostel Block 3', floors: 7, ring: box(-65, -63, -40, 19) },
  { name: 'Hostel Block 4', floors: 7, ring: box(52, -149, 70, -74) },
  { name: 'Sports Block', floors: 3, ring: [[103.5, 34.1], [104.1, 25.8], [100.4, 25.8], [99.9, 48.2], [97.3, 48.2], [97.3, 52.9], [84.7, 52.4], [84.7, 59.2], [108.2, 59.7], [108.8, 34.1]] },
  { floors: 3, ring: box(60, 24, 97, 52), solar: true },
];

const PITCH = { e1: 63, n1: 62, e2: 116, n2: 136 };
// Tree-lined walks, each from one end to the other.
const AVENUES: [XY, XY][] = [
  [[-71, -154], [-71, 168]],
  [[49, -150], [49, 98]],
  [[57, -62], [57, 168]],
  [[121, -154], [121, 168]],
  [[-64, -153], [116, -153]],
  [[-36, -70], [46, -70]],
  [[-36, 17], [46, 17]],
  [[-64, 104], [46, 104]],
  [[-64, 170], [116, 170]],
];

const centre = (ring: XY[]): XY => [
  (Math.min(...ring.map((p) => p[0])) + Math.max(...ring.map((p) => p[0]))) / 2,
  (Math.min(...ring.map((p) => p[1])) + Math.max(...ring.map((p) => p[1]))) / 2,
];

function inside([x, y]: XY, ring: XY[]) {
  let within = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [a, b] = ring[i];
    const [c, d] = ring[j];
    if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) within = !within;
  }
  return within;
}

const polygon = (ring: XY[], properties: GeoJSON.GeoJsonProperties = {}): GeoJSON.Feature => ({
  type: 'Feature',
  properties,
  geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]].map(lngLat)] },
});
const collection = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });

export const blocks = () => collection(BLOCKS.map((b) => polygon(b.ring, { height: b.floors * 3.3 })));

/** Stair towers and solar panels sitting on the roofs. */
export const rooftops = () =>
  collection(
    BLOCKS.map((b) => {
      const [e, n] = centre(b.ring);
      const top = b.floors * 3.3 + 0.7;
      return b.solar
        ? polygon(box(e - 15, n - 11, e + 15, n + 11), { base: top, height: top + 0.5, color: '#2b3f63' })
        : polygon(box(e - 4, n - 4, e + 4, n + 4), { base: top, height: top + 3, color: '#a94d33' });
    }),
  );

export const names = () =>
  collection([
    ...BLOCKS.filter((b) => b.name).map((b) => ({
      type: 'Feature' as const,
      properties: { name: b.name },
      geometry: { type: 'Point' as const, coordinates: lngLat(centre(b.ring)) },
    })),
    ...([['Tennis courts', 66, -18], ['Basketball courts', 84, -18], ['Football ground', 89.5, 99]] as const).map(([name, e, n]) => ({
      type: 'Feature' as const,
      properties: { name },
      geometry: { type: 'Point' as const, coordinates: lngLat([e, n]) },
    })),
  ]);

/** Two tennis courts (west) and two basketball courts (east), each running north to south. */
export function courts() {
  const features: GeoJSON.Feature[] = [];
  const line = (points: XY[]): GeoJSON.Feature => ({ type: 'Feature', properties: { kind: 'line' }, geometry: { type: 'LineString', coordinates: points.map(lngLat) } });
  const area = (ring: XY[], color: string): GeoJSON.Feature => polygon(ring, { kind: 'area', color });
  const rect = (e: number, n: number, w: number, l: number): XY[] => box(e - w / 2, n - l / 2, e + w / 2, n + l / 2);
  const outline = (ring: XY[]) => line([...ring, ring[0]]);
  features.push(area(box(57, -52, 93, 16), '#6f7782'));
  for (const n of [-35, -1]) {
    // Tennis: 10.97 by 23.77 m, net across the middle, service boxes 6.4 m either side.
    features.push(area(rect(66, n, 16, 30), '#4f8f62'), area(rect(66, n, 10.97, 23.77), '#3a74b8'), outline(rect(66, n, 10.97, 23.77)));
    features.push(line([[60, n], [72, n]]), line([[60.5, n - 6.4], [71.5, n - 6.4]]), line([[60.5, n + 6.4], [71.5, n + 6.4]]), line([[66, n - 6.4], [66, n + 6.4]]));
    // Basketball: 15 by 28 m, a key and a hoop at each end.
    features.push(area(rect(84, n, 15, 28), '#c4553a'), outline(rect(84, n, 15, 28)), line([[76.5, n], [91.5, n]]));
    features.push(line(Array.from({ length: 21 }, (_, i): XY => [84 + Math.cos((i / 20) * Math.PI * 2) * 1.8, n + Math.sin((i / 20) * Math.PI * 2) * 1.8])));
    for (const end of [-1, 1]) {
      features.push(outline(rect(84, n + end * 11.05, 4.9, 5.8)));
      features.push(polygon(box(83.1, n + end * 14.9, 84.9, n + end * 15.05), { kind: 'prop', base: 2.9, height: 3.9, color: '#e8eef5' }));
      features.push(polygon(box(83.85, n + end * 15.2, 84.15, n + end * 15.5), { kind: 'prop', base: 0, height: 3, color: '#222a33' }));
    }
    // The net.
    features.push(polygon(box(60.2, n - 0.05, 71.8, n + 0.05), { kind: 'prop', base: 0, height: 1, color: '#f4f4f4' }));
  }
  return collection(features);
}

export function pitch() {
  const { e1, n1, e2, n2 } = PITCH;
  const me = (e1 + e2) / 2;
  const mn = (n1 + n2) / 2;
  const line = (points: XY[]): GeoJSON.Feature => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: points.map(lngLat) } });
  const circle = Array.from({ length: 25 }, (_, i): XY => [me + Math.cos((i / 24) * Math.PI * 2) * 8, mn + Math.sin((i / 24) * Math.PI * 2) * 8]);
  return collection([
    polygon(box(e1, n1, e2, n2)),
    line([...box(e1 + 2, n1 + 2, e2 - 2, n2 - 2), [e1 + 2, n1 + 2]]),
    line([[e1 + 2, mn], [e2 - 2, mn]]),
    line(circle),
    line([[me - 12, n1 + 2], [me - 12, n1 + 14], [me + 12, n1 + 14], [me + 12, n1 + 2]]),
    line([[me - 12, n2 - 2], [me - 12, n2 - 14], [me + 12, n2 - 14], [me + 12, n2 - 2]]),
  ]);
}

/** Trunks and canopies every few metres along the walks, never inside a building. */
export function trees() {
  const features: GeoJSON.Feature[] = [];
  const round = ([e, n]: XY, r: number): XY[] => Array.from({ length: 7 }, (_, i): XY => [e + Math.cos((i / 7) * Math.PI * 2) * r, n + Math.sin((i / 7) * Math.PI * 2) * r]);
  let count = 0;
  for (const [a, b] of AVENUES) {
    const steps = Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10);
    for (let i = 0; i <= steps; i++) {
      const at: XY = [a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps];
      if (BLOCKS.some((block) => inside(at, block.ring))) continue;
      const tall = 4.5 + ((count++ * 7) % 5) * 0.5;
      features.push(polygon(round(at, 0.3), { base: 0, height: 2.2, color: '#6b4a2f' }));
      features.push(polygon(round(at, 1.9), { base: 2.2, height: tall, color: count % 3 ? '#3f7d3a' : '#589a45' }));
      features.push(polygon(round(at, 1.0), { base: tall, height: tall + 1.1, color: '#6aab4f' }));
    }
  }
  return collection(features);
}
