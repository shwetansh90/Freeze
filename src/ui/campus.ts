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

const BLOCKS: { name?: string; floors: number; ring: XY[]; solar?: boolean; academic?: boolean }[] = [
  { name: 'Academic Block A', academic: true, floors: 6, ring: [[-43.2, -137.7], [-53.7, -137.7], [-54.2, -94.9], [-67.8, -95.4], [-67.8, -86.6], [-39.6, -86], [-39.6, -101.7], [-43.2, -101.7]] },
  { name: 'Academic Block B', academic: true, floors: 6, ring: [[-21.3, -133.6], [-21.3, -122.6], [16.3, -122.6], [16.8, -142.4], [1.7, -143], [1.7, -136.2], [-9.3, -136.2], [-9.3, -141.9], [-16.1, -141.9], [-16.1, -133.6]] },
  { name: 'Academic Block C', academic: true, floors: 5, ring: [[17.4, -106.4], [-10.9, -106.4], [-11.4, -78.7], [16.8, -78.2]] },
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
  [[50, -58], [50, 22]],
  [[102, -58], [102, 22]],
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

export const STOREY = 3.3;

/**
 * The academic block standing at a point (metres from the game centre), if any. Only these have
 * floors you can choose between; floors in other buildings will come once their data is known.
 */
export function floorsAt(center: { lat: number; lng: number }, p: { x: number; y: number }): { index: number; floors: number } | null {
  const e = (center.lng - ORIGIN.lng) * M_PER_LNG + p.x;
  const n = (center.lat - ORIGIN.lat) * M_PER_LAT + p.y;
  const index = BLOCKS.findIndex((b) => b.academic && inside([e, n], b.ring));
  return index < 0 ? null : { index, floors: BLOCKS[index].floors };
}

/** A ledge at every floor, so each block reads as stacked storeys. */
export function floorLines() {
  const features: GeoJSON.Feature[] = [];
  for (const b of BLOCKS) {
    const [ce, cn] = centre(b.ring);
    const grow = (r: XY[], by: number): XY[] =>
      r.map(([e, n]) => {
        const d = Math.hypot(e - ce, n - cn) || 1;
        return [e + ((e - ce) / d) * by, n + ((n - cn) / d) * by];
      });
    const ring = grow(b.ring, 0.45);
    for (let f = 1; f <= b.floors; f++) features.push(polygon(ring, { base: f * STOREY - 0.3, height: f * STOREY - 0.05 }));
  }
  return collection(features);
}

/** A glowing band around the floor a player is standing on. */
export function floorGlow(index: number, floor: number) {
  const b = BLOCKS[index];
  const [ce, cn] = centre(b.ring);
  const ring = b.ring.map(([e, n]): XY => {
    const d = Math.hypot(e - ce, n - cn) || 1;
    return [e + ((e - ce) / d) * 0.9, n + ((n - cn) / d) * 0.9];
  });
  return collection([polygon(ring, { base: floor * STOREY, height: (floor + 1) * STOREY - 0.3 })]);
}

export const blocks = () => collection(BLOCKS.map((b) => polygon(b.ring, { height: b.floors * STOREY })));

/** Stair towers and solar panels sitting on the roofs. */
export const rooftops = () =>
  collection(
    BLOCKS.map((b) => {
      const [e, n] = centre(b.ring);
      const top = b.floors * STOREY + 0.7;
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
    ...([['Tennis courts', 75, -35], ['Basketball courts', 75, -1], ['Football ground', 89.5, 99]] as const).map(([name, e, n]) => ({
      type: 'Feature' as const,
      properties: { name },
      geometry: { type: 'Point' as const, coordinates: lngLat([e, n]) },
    })),
  ]);

/** Two tennis courts, then two basketball courts, in a row from the south: fenced, floodlit, on lawn. */
export function courts() {
  const features: GeoJSON.Feature[] = [];
  const line = (points: XY[]): GeoJSON.Feature => ({ type: 'Feature', properties: { kind: 'line' }, geometry: { type: 'LineString', coordinates: points.map(lngLat) } });
  const area = (ring: XY[], color: string): GeoJSON.Feature => polygon(ring, { kind: 'area', color });
  const prop = (ring: XY[], base: number, height: number, color: string): GeoJSON.Feature => polygon(ring, { kind: 'prop', base, height, color });
  const fence = (ring: XY[]): GeoJSON.Feature => polygon(ring, { kind: 'fence' });
  const rect = (e: number, n: number, w: number, l: number): XY[] => box(e - w / 2, n - l / 2, e + w / 2, n + l / 2);
  const outline = (ring: XY[]) => line([...ring, ring[0]]);
  const ring = (e: number, n: number, r: number): XY[] => Array.from({ length: 21 }, (_, i): XY => [e + Math.cos((i / 20) * Math.PI * 2) * r, n + Math.sin((i / 20) * Math.PI * 2) * r]);
  const E = 75; // the middle of the courts, east to west

  features.push(area(box(47, -60, 103, 24), '#5aa650'));
  features.push(area(box(57, -52, 93, 16), '#6f7782'));

  // Tennis, 23.77 by 10.97 m, lying east to west; net across the middle.
  for (const n of [-43.5, -26.5]) {
    features.push(area(rect(E, n, 32, 15), '#3f7f55'), area(rect(E, n, 23.77, 10.97), '#2f6aa8'), outline(rect(E, n, 23.77, 10.97)));
    features.push(line([[E - 11.9, n - 4.1], [E + 11.9, n - 4.1]]), line([[E - 11.9, n + 4.1], [E + 11.9, n + 4.1]]));
    features.push(line([[E - 6.4, n - 4.1], [E - 6.4, n + 4.1]]), line([[E + 6.4, n - 4.1], [E + 6.4, n + 4.1]]), line([[E - 6.4, n], [E + 6.4, n]]));
    features.push(prop(box(E - 0.04, n - 5.5, E + 0.04, n + 5.5), 0.1, 1, '#f2f2f2'));
    for (const side of [-1, 1]) features.push(prop(box(E - 0.12, n + side * 5.6 - 0.12, E + 0.12, n + side * 5.6 + 0.12), 0, 1.1, '#222'));
    // Umpire's chair.
    features.push(prop(box(E - 0.5, n + 6.4, E + 0.5, n + 7.2), 0, 2.4, '#d8d8d8'));
  }

  // Basketball, 28 by 15 m, lying east to west; a painted key and a hoop at each end.
  for (const n of [-9.5, 7.5]) {
    features.push(area(rect(E, n, 32, 16), '#9a4a37'), area(rect(E, n, 28, 15), '#bf5a3f'));
    for (const end of [-1, 1]) {
      features.push(area(rect(E + end * 11.1, n, 5.8, 4.9), '#8f3b2b'), outline(rect(E + end * 11.1, n, 5.8, 4.9)));
      // Pole, backboard and rim.
      features.push(prop(box(E + end * 15.3 - 0.15, n - 0.15, E + end * 15.3 + 0.15, n + 0.15), 0, 3.2, '#2a3139'));
      features.push(prop(box(E + end * 14.55 - 0.05, n - 0.9, E + end * 14.55 + 0.05, n + 0.9), 2.9, 3.9, '#eef3f8'));
      features.push(prop(box(E + end * 13.9 - 0.25, n - 0.25, E + end * 13.9 + 0.25, n + 0.25), 3.0, 3.1, '#e8601c'));
    }
    features.push(outline(rect(E, n, 28, 15)), line([[E, n - 7.5], [E, n + 7.5]]), line(ring(E, n, 1.8)));
  }

  // Chain-link fence round each pair, with posts every 3 m and a gap at each end of the row.
  for (const [n1, n2] of [[-52, -18], [-18, 16]] as const) {
    const t = 0.08;
    features.push(fence(box(57, n1, 93, n1 + t)), fence(box(57, n2 - t, 93, n2)), fence(box(57, n1, 57 + t, n2)), fence(box(93 - t, n1, 93, n2)));
    for (let e = 57; e <= 93; e += 3) for (const n of [n1, n2]) features.push(prop(box(e - 0.07, n - 0.07, e + 0.07, n + 0.07), 0, 3.7, '#2b3b33'));
    for (let n = n1 + 3; n < n2; n += 3) for (const e of [57, 93]) features.push(prop(box(e - 0.07, n - 0.07, e + 0.07, n + 0.07), 0, 3.7, '#2b3b33'));
  }

  // Floodlights on tall poles.
  for (const [e, n] of [[55, -54], [95, -54], [55, -18], [95, -18], [55, 18], [95, 18]] as XY[]) {
    features.push(prop(box(e - 0.18, n - 0.18, e + 0.18, n + 0.18), 0, 11, '#444b54'));
    features.push(prop(box(e - 0.9, n - 0.4, e + 0.9, n + 0.4), 11, 11.7, '#fff4b8'));
  }

  // A small bleacher along the east side, and benches at the south end.
  for (let step = 0; step < 4; step++) features.push(prop(box(96 + step * 1.1, -20, 97.1 + step * 1.1, 6), 0, 0.5 + step * 0.45, step % 2 ? '#9aa3ad' : '#b8c0c8'));
  for (const e of [62, 70, 80, 88]) features.push(prop(box(e - 1.2, -56.5, e + 1.2, -56), 0.45, 0.9, '#6b4a2f'), prop(box(e - 1.1, -56.4, e - 1.0, -56.1), 0, 0.45, '#333'), prop(box(e + 1.0, -56.4, e + 1.1, -56.1), 0, 0.45, '#333'));

  // Football: goals at both ends.
  const me = (PITCH.e1 + PITCH.e2) / 2;
  for (const n of [PITCH.n1, PITCH.n2]) {
    for (const side of [-1, 1]) features.push(prop(box(me + side * 3.66 - 0.06, n - 0.06, me + side * 3.66 + 0.06, n + 0.06), 0, 2.44, '#fff'));
    features.push(prop(box(me - 3.72, n - 0.06, me + 3.72, n + 0.06), 2.38, 2.5, '#fff'));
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
    ...Array.from({ length: 10 }, (_, i) => polygon(box(e1, n1 + ((n2 - n1) * i) / 10, e2, n1 + ((n2 - n1) * (i + 1)) / 10), { color: i % 2 ? '#4a9d4c' : '#3d8c42' })),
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
