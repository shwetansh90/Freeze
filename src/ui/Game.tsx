import { useRef, useState } from 'react';
import type { Session } from '../engine/session';
import { SimSensors, type Sensors } from '../sensors/sensors';
import { Field } from './Field';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function status(session: Session) {
  const role = session.self.role;
  if (role === 'out') return { tone: 'out', title: 'CAUGHT', hint: `Back in ${Math.ceil(session.respawnAt - session.elapsed)}s` };
  if (role === 'hunter') return { tone: 'hunter', title: 'HUNT', hint: 'Get inside 10 m of a runner' };
  if (session.hidden) return { tone: 'hidden', title: 'HIDDEN', hint: 'Stay still. They can’t see you.' };
  return { tone: 'moving', title: 'MOVING', hint: session.me.walking ? 'The hunter can see you' : 'Hold still to vanish…' };
}

export function Game({ session, sensors, frame, onQuit }: { session: Session; sensors: Sensors; frame: number; onQuit: () => void }) {
  const state = status(session);
  const blink = session.blink;
  const hunter = session.self.role === 'hunter';
  const near = session.nearestHunter;
  const starting = session.headStartLeft > 0;

  return (
    <main className={`game ${state.tone}`}>
      <Field session={session} frame={frame} />

      <header className="hud">
        <span className="pill big">{clock(session.remaining)}</span>
        <span className="pill">
          <i className="coin" /> {session.self.coins}
        </span>
        <span className="pill">
          <i className="red" /> {session.hunterCount}
        </span>
        <button className="pill" onClick={onQuit}>
          Quit
        </button>
      </header>

      <div className="banners">
        {starting && <p className="banner">{hunter ? 'Count down' : 'Spread out'}: {Math.ceil(session.headStartLeft)}</p>}
        {!starting && blink.on && <p className="banner dark">{hunter ? 'BLACKOUT: you see nothing' : 'BLACKOUT: run!'} {Math.ceil(blink.endsIn)}</p>}
        {!starting && !blink.on && blink.startsIn < 10 && <p className="banner">Blackout in {Math.ceil(blink.startsIn)}</p>}
        {!hunter && near !== null && near < 25 && <p className="banner danger">Hunter {Math.round(near)} m away</p>}
        {session.me.accuracy > 20 && <p className="banner">Weak GPS: catching is paused</p>}
      </div>

      <footer>
        <div className="status">
          <h2>{state.title}</h2>
          <p>{state.hint}</p>
        </div>
        {sensors instanceof SimSensors && <Stick sensors={sensors} />}
      </footer>
    </main>
  );
}

function Stick({ sensors }: { sensors: SimSensors }) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const pad = useRef<HTMLDivElement>(null);

  const move = (e: React.PointerEvent) => {
    const box = pad.current!.getBoundingClientRect();
    let x = (e.clientX - box.left - box.width / 2) / (box.width / 2);
    let y = (e.clientY - box.top - box.height / 2) / (box.height / 2);
    const length = Math.hypot(x, y);
    if (length > 1) [x, y] = [x / length, y / length];
    sensors.stick = { x, y: -y };
    setKnob({ x, y });
  };
  const release = () => {
    sensors.stick = { x: 0, y: 0 };
    setKnob({ x: 0, y: 0 });
  };

  return (
    <div
      ref={pad}
      className="stick"
      aria-label="Drag to walk, let go to freeze"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={(e) => e.buttons && move(e)}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <b style={{ transform: `translate(${knob.x * 34}px, ${knob.y * 34}px)` }} />
    </div>
  );
}
