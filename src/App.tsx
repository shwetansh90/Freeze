import { useEffect, useRef, useState } from 'react';
import { HunterBot } from './bot/hunterBot';
import { DEMO_MODE, codename, gameCode, type ModeId } from './engine/rules';
import { Session, type Start, type Built } from './engine/session';
import { LocalHub, type Transport } from './net/transport';
import { connect } from './net/online';
import { PhoneSensors, SimSensors, keepAwake, type Sensors } from './sensors/sensors';
import { clearSeat, loadSeat, saveSeat } from './storage';
import { Game } from './ui/Game';
import { Home } from './ui/Home';
import { Lobby } from './ui/Lobby';
import { Results } from './ui/Results';
import { play, unlockSound } from './ui/sound';

type Screen = 'home' | 'lobby' | 'game' | 'results';
type Run = { session: Session; sensors: Sensors; bots: HunterBot[]; release: () => void };

const newId = () => Math.random().toString(36).slice(2, 10);
const invited = () => (new URLSearchParams(location.search).get('code') ?? '').toUpperCase().slice(0, 6);

export function App() {
  const [screen, setScreen] = useState<Screen>('home');
  const [, setFrame] = useState(0);
  const [code, setCode] = useState(invited);
  const [host, setHost] = useState(false);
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
      if (session.over) clearSeat(); // a finished game can't be rejoined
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
    clearSeat();
    setError('');
    setScreen('home');
    window.scrollTo(0, 0);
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
        zone: true,
      };
      session.begin(game);
      botSession.begin(game);
      run.current = { session, sensors, bots: [bot], release: outside ? await keepAwake() : () => {} };
      setScreen('game');
      window.scrollTo(0, 0);
    });

  const friends = (asHost: boolean, joinCode: string, rejoin = false) =>
    guard(async () => {
      if (!safe && !rejoin) throw new Error('Tick the safety box first.');
      if (joinCode.length !== 6) throw new Error('Game codes have 6 characters.');
      const kept = loadSeat();
      const seat = kept?.code === joinCode ? kept : { code: joinCode, id: newId(), secret: crypto.randomUUID(), host: asHost };
      const sensors = await PhoneSensors.create();
      const transport = await connect(joinCode, seat.secret, (reason) => {
        quit();
        setError(reason);
      });
      const session = new Session({ id: seat.id, name: codename([]), transport, sendEvery: 1, catchAfter: 5, host: seat.host });
      run.current = { session, sensors, bots: [], release: await keepAwake() };
      // Lets the browser tests read what each tab knows. Not in the published build.
      if (import.meta.env.DEV) Object.assign(window, { __blink: session });
      saveSeat(seat);
      setHost(seat.host);
      setCode(joinCode);
      setScreen('lobby');
      window.scrollTo(0, 0);
    });

  const startGame = (mode: ModeId, radius: number, built: Built[], hunters?: string[]) => {
    const { session, sensors } = run.current!;
    session.start(mode, Date.now() % 100000, (sensors as PhoneSensors).here!, radius, built, hunters);
  };

  const r = run.current;
  if (r && screen === 'game') return <Game session={r.session} sensors={r.sensors} onQuit={quit} />;
  if (r && screen === 'results') return <Results session={r.session} solo={r.bots.length > 0} onDone={quit} />;
  if (r && screen === 'lobby') {
    return <Lobby session={r.session} code={code} host={host} here={(r.sensors as PhoneSensors).here} onStart={startGame} onLeave={quit} />;
  }

  return (
    <Home
      code={code}
      safe={safe}
      busy={busy}
      error={error}
      onCode={setCode}
      onSafe={setSafe}
      onDemo={() => solo(false)}
      onSolo={() => solo(true)}
      onCreate={() => friends(true, gameCode())}
      onJoin={() => friends(false, code)}
      onRejoin={() => friends(false, loadSeat()!.code, true)}
    />
  );
}
