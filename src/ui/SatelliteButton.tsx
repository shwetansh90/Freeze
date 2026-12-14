import { useState } from 'react';
import { saveSatellite, wantsSatellite } from '../storage';

export function SatelliteButton({ className, onChange }: { className: string; onChange: (on: boolean) => void }) {
  const [on, setOn] = useState(wantsSatellite);
  return (
    <button
      type="button"
      className={className}
      onClick={() => {
        saveSatellite(!on);
        setOn(!on);
        onChange(!on);
      }}
    >
      {on ? 'Streets' : 'Satellite'}
    </button>
  );
}
