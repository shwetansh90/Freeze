import { useEffect, useRef, useState } from 'react';
import type { Session } from '../engine/session';
import { SimSensors, type Sensors } from '../sensors/sensors';
import { theme } from '../storage';
import { Field } from './Field';
import { Reveal } from './Reveal';
import { Score, moodFor, type Scene } from './score';
import { context, isMuted } from './sound';
import { Close, SoundButton } from './icons';

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function status(session: Session) {
  const role = session.self.role;
  if (role === 'out') return { tone: 'out', title: session.lastOut === 'zone' ? 'ZONED OUT' : 'CAUGHT', hint: `Back in the game in ${Math.ceil(session.respawnAt - session.elapsed)} s` };
  if (role === 'hunter') return { tone: 'hunter', title: 'HUNT', hint: 'Stay within 10 m of a runner to catch them' };
  if (session.hidden) return { tone: 'hidden', title: 'HIDDEN', hint: 'Stay still. They can’t see you.' };
  const left = session.hideIn;
  return {
    tone: 'moving',
    title: 'MOVING',
    hint: left !== null ? `Hold still… vanishing in ${Math.ceil(left)}` : 'Hold your phone steady to vanish',
  };
}

export function Game({ session, sensors, onQuit }: { session: Session; sensors: Sensors; onQuit: () => void }) {
  const state = status(session);
  const blink = session.blink;
  const role = session.self.role;
  const hunter = role === 'hunter';
  const near = session.nearestHunter;
  const starting = session.headStartLeft > 0;
  const blind = hunter && (starting || blink.on);
  const zone = session.zone;
  const burning = session.zoneLeft !== null;
  const outside = !zone.on && Math.hypot(session.me.position.x, session.me.position.y) > (session.game?.radius ?? Infinity);
  const edge = zone.radius - Math.hypot(session.me.position.x, session.me.position.y);
  const catching = session.catchProgress;
  const left = session.hideIn;

  // The soundtrack follows what is happening. It starts with the game and stops when you leave.
  const scene = useRef<Scene | undefined>(undefined);
  scene.current = { moving: session.me.walking, hidden: session.hidden, role, near, catching, blink: blink.on, burning };
  useEffect(() => {
    const audio = context();
    if (!audio) return;
    const score = new Score(audio);
    score.start(() => moodFor(scene.current!), isMuted);
    return () => score.stop();
  }, []);

  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setLeaving(false), 3000);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  // A short full-screen notice the moment you are caught.
  const [flash, setFlash] = useState(false);
  const before = useRef(role);
  useEffect(() => {
    if (role === 'out' || (before.current === 'runner' && role !== 'runner')) {
      if (before.current === role) return;
      setFlash(true);
      window.setTimeout(() => setFlash(false), 2600);
    }
    before.current = role;
  }, [role]);

  return (
    <main className={`game ${state.tone}${burning ? ' burning' : ''}`} data-look={theme()}>
      <Field session={session} />
      <div className="vignette" />
      {session.revealLeft > 0 && <Reveal session={session} />}

      <div className={blind ? 'lids shut' : 'lids'} aria-hidden={!blind}>
        <i />
        <i />
        {blind && (
          <div className="lids-text">
            <small>{starting ? 'Head start' : 'The Blink'}</small>
            <strong>{Math.ceil(starting ? session.headStartLeft : blink.endsIn)}</strong>
            <span>{starting ? 'Eyes closed. Let them scatter.' : 'Your eyes are shut. Runners are moving.'}</span>
          </div>
        )}
      </div>

      <header className="hud">
        <button className="icon-button glass" onClick={() => (leaving ? onQuit() : setLeaving(true))} aria-label="Leave game">
          <Close />
        </button>
        <div className="scores glass">
          <span title="Your coins">
            <i className="coin" /> {session.self.coins}
          </span>
          <time>{clock(starting ? session.remaining - session.headStartLeft : session.remaining)}</time>
          <span title="Hunters">
            <i className="red" /> {session.hunterCount}
          </span>
        </div>
        <SoundButton className="icon-button glass" />
      </header>

      <div className="banners" role="status">
        {leaving && <p className="banner danger">Tap ✕ again to leave the game</p>}
        {!hunter && starting && <p className="banner">Spread out! Hunters wake in {Math.ceil(session.headStartLeft)}</p>}
        {!hunter && !starting && blink.on && <p className="banner cream">THE BLINK · run now! {Math.ceil(blink.endsIn)}</p>}
        {!starting && !blink.on && blink.startsIn < 10 && <p className="banner cream">The Blink in {Math.ceil(blink.startsIn)}</p>}
        {!hunter && near !== null && near < 25 && !starting && <p className="banner danger">Hunter {Math.round(near)} m away</p>}
        {outside && <p className="banner danger">Outside the area: you stay visible</p>}
        {burning && <p className="banner danger">Outside the zone! {Math.ceil(session.zoneLeft!)} s to live</p>}
        {!burning && !starting && zone.on && zone.startsIn > 0 && zone.startsIn <= 30 && (
          <p className="banner cream">The zone starts closing in {Math.ceil(zone.startsIn)} s</p>
        )}
        {!burning && zone.on && zone.closing && edge < 20 && role !== 'out' && <p className="banner danger">Zone edge {Math.max(0, Math.round(edge))} m away, move in</p>}
        {session.building && !starting && <p className="banner cream">{session.building.floors} floors: pick yours. Hunters only catch on the same floor.</p>}
        {session.me.accuracy > 20 && <p className="banner">Weak GPS: catching is paused</p>}
      </div>

      {flash && (
        <div className="flash" role="alert">
          <strong>{session.lastOut === 'zone' ? 'ZONED OUT' : 'CAUGHT'}</strong>
          <span>{role === 'hunter' ? 'You’re a hunter now' : session.lastOut === 'zone' ? 'The zone got you. Back in 60 seconds' : 'Back in 60 seconds'}</span>
        </div>
      )}

      {session.building && role !== 'out' && (
        <div className="floors glass" role="group" aria-label="Floor">
          <button aria-label="Go up a floor" disabled={session.floor >= session.building.floors - 1} onClick={() => session.setFloor(session.floor + 1)}>
            ▲
          </button>
          <b>{session.floor === 0 ? 'G' : session.floor}</b>
          <small>of {session.building.floors - 1}</small>
          <button aria-label="Go down a floor" disabled={session.floor <= 0} onClick={() => session.setFloor(session.floor - 1)}>
            ▼
          </button>
        </div>
      )}

      <footer className="sheet glass">
        <div className="status">
          <h2>{state.title}</h2>
          <p>{state.hint}</p>
          {burning ? (
            <div className="meter danger">
              <i style={{ width: `${session.health}%` }} />
              <span>Zone damage: {Math.ceil(session.zoneLeft!)} s left</span>
            </div>
          ) : catching > 0 ? (
            <div className="meter danger">
              <i style={{ width: `${catching * 100}%` }} />
              <span>Being caught, move!</span>
            </div>
          ) : (
            role === 'runner' && (
              <div className="meter">
                <i style={{ width: `${session.hidden ? 100 : left !== null ? (1 - left / 3) * 100 : 0}%` }} />
              </div>
            )
          )}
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
      <b style={{ transform: `translate(${knob.x * 32}px, ${knob.y * 32}px)` }} />
    </div>
  );
}
