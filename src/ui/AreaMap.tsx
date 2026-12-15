// The host's preview of the play area: their surroundings with the boundary drawn on top.
import { useEffect, useRef } from 'react';
import type { Built } from '../engine/session';
import type { LatLng } from '../sensors/sensors';
import type { GameMap } from './map';
import { SatelliteButton } from './SatelliteButton';

const NONE = { top: 0, bottom: 0, left: 0, right: 0 };

export function AreaMap({ center, radius, built }: { center: LatLng; radius: number; built: Built[] }) {
  const holder = useRef<HTMLDivElement>(null);
  const map = useRef<GameMap | null>(null);
  const size = useRef(radius);
  size.current = radius;
  const added = useRef(built);
  added.current = built;

  useEffect(() => {
    let gone = false;
    void import('./map').then(({ createMap }) => {
      if (!gone && holder.current) map.current = createMap(holder.current, center, size.current, NONE, { built: added.current }) // flat, so the drawn ring is true;
    });
    return () => {
      gone = true;
      map.current?.map.remove();
      map.current = null;
    };
    // The host stands still while choosing, so the first fix is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => map.current?.fit(radius), [radius]);
  useEffect(() => map.current?.update(built), [built]);

  return (
    <figure className="area">
      <div ref={holder} />
      <i className="area-ring" />
      <i className="area-you" />
      <figcaption>{radius} m radius</figcaption>
      <SatelliteButton className="area-layer" onChange={() => map.current?.restyle()} />
    </figure>
  );
}
