// Trace a building the map does not know about yet: tap its corners, pick its height.
import { useEffect, useRef, useState } from 'react';
import type { GeoJSONSource } from 'maplibre-gl';
import { MAX_BUILT, MAX_CORNERS, type Built } from '../engine/session';
import type { LatLng } from '../sensors/sensors';
import type { GameMap } from './map';

const FLOORS = [1, 3, 6];
type Corner = [number, number];

export function BuildEditor({ center, radius, built, onChange, onClose }: {
  center: LatLng;
  radius: number;
  built: Built[];
  onChange: (next: Built[]) => void;
  onClose: () => void;
}) {
  const holder = useRef<HTMLDivElement>(null);
  const map = useRef<GameMap | null>(null);
  const [corners, setCorners] = useState<Corner[]>([]);
  const [floors, setFloors] = useState(3);
  const draft = useRef(corners);
  draft.current = corners;

  const drawDraft = () => {
    const points = draft.current;
    (map.current?.map.getSource('draft') as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: [
        ...(points.length > 1
          ? [{ type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: points.length > 2 ? [...points, points[0]] : points } }]
          : []),
        ...points.map((p) => ({ type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: p } })),
      ],
    });
  };

  useEffect(() => {
    let gone = false;
    void import('./map').then(({ createMap }) => {
      if (gone || !holder.current) return;
      const made = createMap(holder.current, center, radius, { top: 90, bottom: 200, left: 10, right: 10 }, { touch: true, photo: true, built });
      map.current = made;
      made.map.dragRotate.disable();
      made.map.on('load', () => {
        made.map.addSource('draft', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
        made.map.addLayer({ id: 'draft-line', type: 'line', source: 'draft', paint: { 'line-color': '#ff7a2f', 'line-width': 3 } });
        made.map.addLayer({ id: 'draft-dot', type: 'circle', source: 'draft', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 6, 'circle-color': '#fff', 'circle-stroke-color': '#ff7a2f', 'circle-stroke-width': 3 } });
        drawDraft();
      });
      made.map.on('click', (e) => {
        if (draft.current.length >= MAX_CORNERS) return;
        const round = (n: number) => Math.round(n * 1e6) / 1e6;
        setCorners([...draft.current, [round(e.lngLat.lng), round(e.lngLat.lat)]]);
      });
    });
    return () => {
      gone = true;
      map.current?.map.remove();
      map.current = null;
    };
    // The map is made once for the life of the editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(drawDraft, [corners]);
  useEffect(() => map.current?.update(built), [built]);

  const full = built.length >= MAX_BUILT;
  return (
    <div className="editor" role="dialog" aria-label="Add new buildings">
      <div ref={holder} className="map" />
      <p className="editor-help glass">
        {full ? `You have ${MAX_BUILT} added buildings, the most a game can carry.` : 'Zoom in and tap each corner of the building.'}
      </p>
      <div className="editor-tools glass">
        <div className="chips">
          {FLOORS.map((n) => (
            <button key={n} type="button" className={floors === n ? 'chip on' : 'chip'} onClick={() => setFloors(n)}>
              {n} floor{n > 1 ? 's' : ''}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="button primary"
          disabled={corners.length < 3 || full}
          onClick={() => {
            onChange([...built, { ring: corners, floors }]);
            setCorners([]);
          }}
        >
          Add building
        </button>
        <div className="chips">
          <button type="button" className="chip" disabled={!corners.length && !built.length} onClick={() => (corners.length ? setCorners(corners.slice(0, -1)) : onChange(built.slice(0, -1)))}>
            {corners.length ? 'Undo corner' : 'Remove last'}
          </button>
          <button type="button" className="chip" onClick={onClose}>
            Done ({built.length})
          </button>
        </div>
      </div>
    </div>
  );
}
