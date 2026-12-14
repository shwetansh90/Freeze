import { useEffect, useRef, useState } from 'react';
import { HunterBot } from './bot/hunterBot';
import { DEMO_MODE, MAX_PLAYERS, MODES, codename, gameCode, setupFor, type ModeId } from './engine/rules';
import { Session, type Start } from './engine/session';
import { LocalHub, type Transport } from './net/transport';
import { connect } from './net/online';
import { PhoneSensors, SimSensors, keepAwake, type Sensors } from './sensors/sensors';
import { Game } from './ui/Game';
import { Results } from './ui/Results';
import { play, unlockSound } from './ui/sound';

type Screen = 'home' | 'lobby' | 'game' | 'results';
type Run = { session: Session; sensors: Sensors; bots: HunterBot[]; release: () => void };

const newId = () => Math.random().toString(36).slice(2, 10);

export function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [frame, setFrame] = useState(0);
  const [code, setCode] = useState('');
  const [host, setHost] = useState(false);
  const [mode, setMode] = useState<ModeId>('snap');
  const [safe, setSafe] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const run = useRef<Run | null>(null);

  useEffect(() => {
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.5, (now - last) / 1000);
      last = now;
      const r = run.current;
      if (!r) return;
      const { session, sensors, bots } = r;
      session.tick(sensors.read(dt, session.game?.center));
      bots.forEach((b) => b.step(dt));
      session.drain().forEach(play);
      if (session.game) setScreen((s) => (session.over ? 'results' : s === 'lobby' ? 'game' : s));
      setFrame((f) => f + 1);
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

  const quit = () => {
    const r = run.current;
    run.current = null;
    r?.sensors.stop();
    r?.session.close();
    r?.release();
    setError('');
    setScreen('home');
  };

  const guard = async (task: () => Promise<void>) => {
    setError('');
    setBusy(true);
    unlockSound();
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  /** A game against the computer hunter, at your desk or outside. */
  const solo = (outside: boolean) =>
    guard(async () => {
      const phone = outside ? await PhoneSensors.create() : null;
      const sensors = phone ?? new SimSensors();
      const hub = new LocalHub();
      const make = (id: string, name: string, transport: Transport) =>
        new Session({ id, name, transport, sendEvery: 0.5, catchAfter: 3 });
      const session = make('you', 'You', hub.join());
      const botSession = make('bot', 'The Hunter', hub.join());
      const bot = new HunterBot(botSession, Date.now() % 100000, outside ? 1.1 : 2.6);
      bot.position = { x: 0, y: 35 };
      const game: Start = {
        seed: Date.now() % 100000,
        mode: outside ? 'snap' : DEMO_MODE.id,
        radius: 60,
        headStart: outside ? 30 : 5,
        hunters: ['bot'],
        players: [{ id: 'you', name: 'You' }, { id: 'bot', name: 'The Hunter' }],
        center: phone?.here ?? undefined,
      };
      session.begin(game);
      botSession.begin(game);
      run.current = { session, sensors, bots: [bot], release: outside ? await keepAwake() : () => {} };
      setScreen('game');
    });

  const friends = (asHost: boolean, joinCode: string) =>
    guard(async () => {
      if (!safe) throw new Error('Tick the safety box first.');
      if (joinCode.length !== 6) throw new Error('Game codes have 6 characters.');
      const sensors = await PhoneSensors.create();
      const transport = await connect(joinCode, (reason) => {
        quit();
        setError(reason);
      });
      const session = new Session({ id: newId(), name: codename([]), transport, sendEvery: 3, catchAfter: 5 });
      run.current = { session, sensors, bots: [], release: await keepAwake() };
      setHost(asHost);
      setCode(joinCode);
      setScreen('lobby');
    });

  const startGame = () => {
    const { session, sensors } = run.current!;
    const phone = sensors as PhoneSensors;
    session.start(mode, Date.now() % 100000, phone.here!);
  };

  const session = run.current?.session;

  if (screen === 'game' && session) return <Game session={session} sensors={run.current!.sensors} frame={frame} onQuit={quit} />;
  if (screen === 'results' && session) return <Results session={session} onDone={quit} />;

  if (screen === 'lobby' && session) {
    const players = [...session.players.values()];
    const names = players.filter((p) => p.id !== session.id).map((p) => p.name);
    const setup = setupFor(players.length);
    return (
      <main className="page">
        <p className="muted">Game code</p>
        <h1 className="code">{code}</h1>
        <p>
          You are <b>{session.self.name}</b>{' '}
          <button className="link" onClick={() => session.rename(codename([...names, session.self.name]))}>
            change
          </button>
        </p>
        {names.includes(session.self.name) && <p className="note">Someone has your name. Tap change.</p>}
        <ul className="ranking">
          {players.map((p) => (
            <li key={p.id} className={p.id === session.id ? 'me' : ''}>
              <span>{p.name}</span>
            </li>
          ))}
        </ul>
        <p className="muted">
          {players.length}/{MAX_PLAYERS} players · {setup.hunters} hunter{setup.hunters > 1 ? 's' : ''} · {setup.radius} m area
        </p>
        {host ? (
          <>
            <div className="modes">
              {MODES.map((m) => (
                <button key={m.id} className={m.id === mode ? 'mode on' : 'mode'} onClick={() => setMode(m.id)}>
                  <b>{m.name}</b>
                  <small>{m.minutes} min</small>
                </button>
              ))}
            </div>
            <p className="muted">Stand in the middle of your play area, then start.</p>
            <button className="primary" disabled={players.length < 2 || players.length > MAX_PLAYERS} onClick={startGame}>
              {players.length < 2 ? 'Waiting for a friend…' : 'Start game'}
            </button>
          </>
        ) : (
          <p>Waiting for the host to start…</p>
        )}
        <button className="link" onClick={quit}>
          Leave
        </button>
      </main>
    );
  }

  return (
    <main className="page home">
      <div className="eye" aria-hidden="true" />
      <h1 className="brand">BLINK</h1>
      <p className="tagline">Move and you’re seen. Stop and you vanish.</p>

      <button className="primary" onClick={() => solo(false)} disabled={busy}>
        Try the demo
      </button>
      <p className="muted">3 minutes at your desk. Arrow keys or the stick; let go to freeze.</p>

      <section className="card">
        <h3>Play with friends, outside</h3>
        <label className="check">
          <input type="checkbox" checked={safe} onChange={(e) => setSafe(e.target.checked)} />
          <span>I’ll stay off roads and stairs and play in an open, familiar place.</span>
        </label>
        <button className="secondary" onClick={() => friends(true, gameCode())} disabled={busy}>
          Create a game
        </button>
        <div className="join">
          <input placeholder="CODE" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} aria-label="Game code" />
          <button className="secondary" onClick={() => friends(false, code)} disabled={busy}>
            Join
          </button>
        </div>
        <button className="link" onClick={() => solo(true)} disabled={busy}>
          Or play solo outside
        </button>
      </section>

      {error && <p className="error">{error}</p>}

      <ol className="how">
        <li><b>Walk</b> and the hunter sees you.</li>
        <li><b>Freeze</b> for 3 seconds and you vanish.</li>
        <li><b>Grab coins</b> before they reach you.</li>
      </ol>
    </main>
  );
}
