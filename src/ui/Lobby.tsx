import { useState } from 'react';
import { MAX_HUNTERS, MAX_PLAYERS, MODES, codename, setupFor, type ModeId } from '../engine/rules';
import { MAX_BUILT, type Built, type Session } from '../engine/session';
import { saveBuildings, savedBuildings } from '../storage';
import { BuildEditor } from './BuildEditor';
import type { LatLng } from '../sensors/sensors';
import { AreaMap } from './AreaMap';
import { Back, Link, Shuffle, SoundButton } from './icons';

const SIZES = [60, 150, 250];
const hue = (name: string) => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 0);

export const Avatar = ({ name }: { name: string }) => (
  <i className="avatar" style={{ background: `hsl(${hue(name)} 70% 62%)` }}>
    {name.split(' ').map((w) => w[0]).join('').slice(0, 2)}
  </i>
);

type Props = {
  session: Session;
  code: string;
  host: boolean;
  here: LatLng | null;
  onStart: (mode: ModeId, radius: number, built: Built[], hunters?: string[]) => void;
  onLeave: () => void;
};

export function Lobby({ session, code, host, here, onStart, onLeave }: Props) {
  const [mode, setMode] = useState<ModeId>('snap');
  const [picked, setPicked] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [how, setHow] = useState<'spin' | 'pick'>('spin');
  const [chosen, setChosen] = useState<string[]>([]);
  const players = [...session.players.values()];
  const setup = setupFor(players.length);
  const radius = picked ?? setup.radius;
  const names = players.map((p) => p.name);
  const [built, setBuiltState] = useState<Built[]>(savedBuildings);
  const [editing, setEditing] = useState(false);
  const setBuilt = (next: Built[]) => {
    saveBuildings(next);
    setBuiltState(next);
  };
  // Only the buildings around this game are sent to the others.
  const nearby = here ? built.filter((b) => Math.abs(b.ring[0][1] - here.lat) < 0.006 && Math.abs(b.ring[0][0] - here.lng) < 0.007) : [];

  const invite = async () => {
    const url = `${location.origin}/?code=${code}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Blink', text: `Join my Blink game: ${code}`, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      }
    } catch {
      /* closing the share sheet is not an error */
    }
  };

  return (
    <main className="page">
      <header className="bar">
        <button className="icon-button" onClick={onLeave} aria-label="Leave game">
          <Back />
        </button>
        <span className="muted">Waiting room</span>
        <SoundButton />
      </header>

      <section className="card code-card">
        <span className="muted">Game code</span>
        <h1 aria-label={code.split('').join(' ')}>{code}</h1>
        <button className="chip" onClick={invite}>
          <Link /> {copied ? 'Link copied' : 'Invite friends'}
        </button>
      </section>

      {session.hostLeft && <p className="alert">The host left. Go back and make a new game.</p>}

      <section className="section">
        <h2>
          Players <span>{players.length}/{MAX_PLAYERS}</span>
        </h2>
        <ul className="roster">
          {players.map((p) => (
            <li key={p.id} className={p.id === session.id ? 'me' : ''}>
              <Avatar name={p.name} />
              <span>{p.name}</span>
              {p.id === session.id && (
                <button className="icon-button small" onClick={() => session.rename(codename(names))} aria-label="Give me another codename">
                  <Shuffle />
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {host ? (
        <>
          <section className="section">
            <h2>
              Play area <span>{setup.hunters} hunter{setup.hunters > 1 ? 's' : ''} to start</span>
            </h2>
            {here && <AreaMap center={here} radius={radius} built={built} />}
            {here && (
              <button type="button" className="chip" onClick={() => setEditing(true)}>
                Add a new building{nearby.length > 0 && ` · ${nearby.length} added`}
              </button>
            )}
            {here && editing && <BuildEditor center={here} radius={radius} built={built} onChange={setBuilt} onClose={() => setEditing(false)} />}
            <div className="chips">
              <button className={picked === null ? 'chip on' : 'chip'} onClick={() => setPicked(null)}>
                Auto
              </button>
              {SIZES.map((size) => (
                <button key={size} className={picked === size ? 'chip on' : 'chip'} onClick={() => setPicked(size)}>
                  {size} m
                </button>
              ))}
            </div>
            <input type="range" min={40} max={400} step={10} value={radius} onChange={(e) => setPicked(Number(e.target.value))} aria-label="Play area radius in metres" />
            <p className="muted">Stand in the middle of where you want to play.</p>
          </section>

          <section className="section">
            <h2>Mode</h2>
            <div className="modes">
              {MODES.map((m) => (
                <button key={m.id} className={m.id === mode ? 'mode on' : 'mode'} aria-pressed={m.id === mode} onClick={() => setMode(m.id)}>
                  <b>{m.name}</b>
                  <small>Blink every {m.blinkEvery / 60} min</small>
                  <span>{m.minutes} min</span>
                </button>
              ))}
            </div>
          </section>

          <div className="dock">
            <button className="button primary" disabled={players.length < 2 || !here} onClick={() => setChoosing(true)}>
              {players.length < 2 ? 'Waiting for a friend…' : 'Start game'}
            </button>
          </div>
          {choosing && (
            <div className="choose" role="dialog" aria-label="Who will hunt?">
              <h2>Who will hunt?</h2>
              <div className="chips">
                <button className={how === 'spin' ? 'chip on' : 'chip'} aria-pressed={how === 'spin'} onClick={() => setHow('spin')}>
                  Spin the wheel
                </button>
                <button className={how === 'pick' ? 'chip on' : 'chip'} aria-pressed={how === 'pick'} onClick={() => setHow('pick')}>
                  I’ll choose
                </button>
              </div>
              {how === 'spin' ? (
                <p className="muted">
                  The wheel picks {setup.hunters} hunter{setup.hunters > 1 ? 's' : ''} at random, and everyone has the same chance. Then a 30 second head start begins.
                </p>
              ) : (
                <>
                  <p className="muted">
                    Tap who hunts: {chosen.length} of up to {Math.min(MAX_HUNTERS, players.length - 1)}.
                  </p>
                  <ul className="roster">
                    {players.map((p) => {
                      const on = chosen.includes(p.id);
                      return (
                        <li key={p.id} className={on ? 'me' : ''}>
                          <button
                            type="button"
                            className="pick-row"
                            aria-pressed={on}
                            disabled={!on && chosen.length >= Math.min(MAX_HUNTERS, players.length - 1)}
                            onClick={() => setChosen(on ? chosen.filter((id) => id !== p.id) : [...chosen, p.id])}
                          >
                            <Avatar name={p.name} />
                            <span>{p.name}</span>
                            <b>{on ? 'Hunter' : ''}</b>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </>
              )}
              <button
                className="button primary"
                disabled={how === 'pick' && chosen.length === 0}
                onClick={() => onStart(mode, radius, nearby.slice(-MAX_BUILT), how === 'pick' ? chosen : undefined)}
              >
                {how === 'spin' ? 'Spin and start' : 'Start with these hunters'}
              </button>
              <button className="link" onClick={() => setChoosing(false)}>
                Back
              </button>
            </div>
          )}
        </>
      ) : (
        <p className="waiting">
          <i /> Waiting for the host to start…
        </p>
      )}
    </main>
  );
}
