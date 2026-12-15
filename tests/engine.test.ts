import { describe, expect, it } from 'vitest';
import { LocalHub } from '../src/net/transport';
import { HunterBot } from '../src/bot/hunterBot';
import { Session, type Input, type Start } from '../src/engine/session';
import { WalkDetector } from '../src/engine/motion';
import { activeCoins, blinkAt, coinAt, codename, modeById, setupFor, BLINK_SECONDS, MAX_HUNTERS } from '../src/engine/rules';

const still = (x = 0, y = 0): Input => ({ position: { x, y }, accuracy: 3, walking: false });
const walk = (x = 0, y = 0): Input => ({ position: { x, y }, accuracy: 3, walking: true });

function match(count: number, hunters = [0]) {
  const hub = new LocalHub();
  const sessions = Array.from({ length: count }, (_, i) =>
    new Session({ id: `p${i}`, name: `P${i}`, transport: hub.join(), sendEvery: 3, catchAfter: 5 }),
  );
  const game: Start = {
    seed: 7, mode: 'snap', radius: 60, headStart: 0,
    hunters: hunters.map((i) => `p${i}`),
    players: sessions.map((s) => ({ id: s.id, name: s.self.name })),
  };
  sessions.forEach((s) => s.begin(game, 0));
  return { hub, sessions };
}

describe('rules', () => {
  it('scales hunters and area with the group', () => {
    expect(setupFor(2)).toMatchObject({ hunters: 1, radius: 60 });
    expect(setupFor(12)).toMatchObject({ hunters: 2, radius: 150 });
    expect(setupFor(20)).toMatchObject({ hunters: 3, radius: 250 });
  });

  it('gives every phone the same coins, inside the circle', () => {
    for (let n = 0; n < 50; n++) {
      const a = coinAt(7, n, 60);
      expect(a).toEqual(coinAt(7, n, 60));
      expect(Math.hypot(a.x, a.y)).toBeLessThanOrEqual(60);
    }
    expect(activeCoins(new Set([0, 2]), 3)).toEqual([1, 3, 4]);
  });

  it('closes the hunters’ eyes for 15 seconds on schedule', () => {
    const mode = modeById('snap');
    expect(blinkAt(119, mode).on).toBe(false);
    expect(blinkAt(121, mode).on).toBe(true);
    expect(blinkAt(120 + BLINK_SECONDS + 1, mode).on).toBe(false);
  });

  it('never repeats a codename', () => {
    const names: string[] = [];
    for (let i = 0; i < 20; i++) names.push(codename(names));
    expect(new Set(names).size).toBe(20);
  });
});

describe('hiding', () => {
  it('hides after three still seconds and stops sending position', () => {
    const { sessions } = match(2);
    const [hunter, runner] = sessions;
    hunter.tick(still(50, 0), 0);
    runner.tick(walk(-20, 0), 0);
    hunter.tick(still(50, 0), 1);
    expect(hunter.visible.map((p) => p.id)).toEqual(['p1']);
    runner.tick(still(-20, 0), 1);
    runner.tick(still(-20, 0), 4.5);
    hunter.tick(still(50, 0), 4.5);
    expect(runner.hidden).toBe(true);
    expect(hunter.visible).toEqual([]);
  });

  it('keeps a runner visible outside the boundary', () => {
    const { sessions } = match(2);
    sessions[1].tick(still(90, 0), 0);
    sessions[1].tick(still(90, 0), 10);
    expect(sessions[1].hidden).toBe(false);
  });
});

describe('catching', () => {
  it('catches a frozen runner the hunter stays beside, and halves their coins', () => {
    const { sessions } = match(3);
    const [hunter, runner] = sessions;
    runner.self.coins = 5;
    for (let t = 0; t <= 9; t += 0.5) {
      hunter.tick(walk(5, 0), t);
      runner.tick(still(0, 0), t);
    }
    expect(runner.self.role).toBe('hunter');
    expect(runner.self.coins).toBeLessThanOrEqual(3);
    expect(hunter.players.get('p1')!.role).toBe('hunter');
  });

  it('does not catch with poor GPS', () => {
    const { sessions } = match(2);
    for (let t = 0; t <= 9; t += 0.5) {
      sessions[0].tick(walk(1, 0), t);
      sessions[1].tick({ ...still(), accuracy: 40 }, t);
    }
    expect(sessions[1].self.role).toBe('runner');
  });

  it('ends with the hunters winning when nobody is left', () => {
    const { sessions } = match(2);
    for (let t = 0; t <= 9; t += 0.5) {
      sessions[0].tick(walk(1, 0), t);
      sessions[1].tick(still(), t);
    }
    expect(sessions[0].winner).toBe('hunters');
  });

  it('sends a caught runner out instead once there are six hunters', () => {
    const { sessions } = match(9, [0, 1, 2, 3, 4, 5]);
    const runner = sessions[6];
    for (let t = 0; t <= 9; t += 0.5) {
      sessions[0].tick(walk(1, 0), t);
      runner.tick(still(), t);
    }
    expect(runner.self.role).toBe('out');
    expect(runner.hunterCount).toBe(MAX_HUNTERS);
  });
});

describe('20 players', () => {
  it('stays under the free plan’s 100 messages a second', () => {
    const { hub, sessions } = match(20, [0, 1, 2, 3, 4, 5]);
    hub.delivered = 0;
    const seconds = 60;
    for (let t = 0; t < seconds; t++) {
      // Hunters and runners far apart, every runner walking: the busiest case.
      sessions.forEach((s, i) => s.tick(walk(i < 6 ? 2000 : -30, i * 2), t));
    }
    expect(hub.delivered / seconds).toBeLessThan(100);
  });
});

describe('waiting room', () => {
  const join = (hub: LocalHub, id: string) =>
    new Session({ id, name: id, transport: hub.join(), sendEvery: 3, catchAfter: 5 });

  it('drops someone who leaves and ignores someone who arrives late', () => {
    const hub = new LocalHub();
    const host = join(hub, 'a');
    const friend = join(hub, 'b');
    const quitter = join(hub, 'c');
    expect(host.players.size).toBe(3);
    quitter.close();
    expect(host.players.size).toBe(2);
    host.start('snap', 1);
    expect(friend.game?.players.length).toBe(2);
    join(hub, 'd');
    expect(host.players.size).toBe(2);
  });
});

describe('dropping out and coming back', () => {
  const phone = (hub: LocalHub, id: string) =>
    new Session({ id, name: id, transport: hub.join(), sendEvery: 3, catchAfter: 5 });

  it('puts a returning player back with their role and coins', () => {
    const hub = new LocalHub();
    const a = phone(hub, 'a');
    let b = phone(hub, 'b');
    a.start('snap', 1, undefined, 150);
    expect(a.game).toMatchObject({ radius: 150, headStart: 60 });
    const role = a.players.get('b')!.role;
    a.players.get('b')!.coins = 4;
    b.close();
    expect(a.players.get('b')!.away).not.toBeNull();
    b = new Session({ id: 'b', name: 'New Name', transport: hub.join(), sendEvery: 3, catchAfter: 5 });
    expect(b.game?.radius).toBe(150);
    expect(b.self).toMatchObject({ role, coins: 4 });
    expect(a.players.get('b')!.away).toBeNull();
    expect([a.players.get('b')!.name, b.self.name]).toEqual(['b', 'b']);
  });

  it('shares everyone’s path when the game ends', () => {
    const { sessions } = match(2);
    for (let t = 0; t <= 9; t += 0.5) {
      sessions[0].tick(walk(1, 0), t);
      sessions[1].tick(still(), t);
    }
    sessions[0].tick(walk(1, 0), 10);
    expect([...sessions[0].trails.keys()].sort()).toEqual(['p0', 'p1']);
  });

  it('separates two players who picked the same codename', () => {
    const hub = new LocalHub();
    const make = (id: string) => new Session({ id, name: 'Frost Owl', transport: hub.join(), sendEvery: 3, catchAfter: 5 });
    const a = make('a');
    const b = make('b');
    expect(a.self.name).not.toBe(b.self.name);
  });
});

describe('computer hunter', () => {
  it('usually misses a runner who freezes as soon as they are seen', () => {
    let survived = 0;
    for (let seed = 1; seed <= 20; seed++) {
      const { sessions } = match(2);
      const [hunter, runner] = sessions;
      const bot = new HunterBot(hunter, seed, 2.6);
      bot.position = { x: 0, y: 40 };
      runner.tick(walk(0, -20), 0);
      for (let t = 0.1; t <= 25; t += 0.1) {
        runner.tick(t < 1 ? walk(0, -20) : still(0, -20), t);
        bot.step(0.1, t);
      }
      if (runner.self.role === 'runner') survived++;
    }
    expect(survived).toBeGreaterThanOrEqual(14);
  });
});

describe('walking detector', () => {
  it('tells walking from standing', () => {
    const d = new WalkDetector();
    for (let i = 0; i < 20; i++) d.addSample(i / 20, 9.8);
    expect(d.isWalking({ x: 0, y: 0 }, 0.9, 3)).toBe(false);
    for (let i = 0; i < 20; i++) d.addSample(1 + i / 20, i % 2 ? 13 : 7);
    expect(d.isWalking({ x: 0, y: 0 }, 2, 3)).toBe(true);
  });

  it('reveals someone who drifts while the phone reads still', () => {
    const d = new WalkDetector();
    expect(d.isWalking({ x: 0, y: 0 }, 0, 3)).toBe(false);
    expect(d.isWalking({ x: 30, y: 0 }, 1, 3)).toBe(true);
  });
});

describe('standing still on a real phone', () => {
  const shake = (d: WalkDetector, from: number, walking: boolean) => {
    for (let i = 0; i < 20; i++) d.addSample(from + i / 20, walking ? (i % 2 ? 13 : 7) : 9.8);
  };

  it('stays still while GPS catches up after you stop', () => {
    const d = new WalkDetector();
    shake(d, 0, false);
    // Phone GPS lags: the dot keeps sliding 10 m over the next few seconds.
    for (let t = 1; t <= 8; t++) expect(d.isWalking({ x: Math.min(14, t * 2), y: 0 }, t, 8)).toBe(false);
  });

  it('recovers after a GPS jump instead of staying visible for good', () => {
    const d = new WalkDetector();
    shake(d, 0, false);
    d.isWalking({ x: 0, y: 0 }, 1, 5);
    expect(d.isWalking({ x: 30, y: 0 }, 2, 5)).toBe(true);
    for (let t = 3; t < 7; t++) d.isWalking({ x: 30, y: 0 }, t, 5);
    expect(d.isWalking({ x: 30, y: 0 }, 8, 5)).toBe(false);
  });

  it('ignores the position it had before the game had a centre', () => {
    const d = new WalkDetector();
    shake(d, 0, false);
    d.isWalking(null, 1, 5); // still in the waiting room
    expect(d.isWalking({ x: 40, y: 25 }, 2, 5)).toBe(false);
  });
});

describe('a group on real phones', () => {
  const lobby = () => {
    const hub = new LocalHub();
    const make = (id: string, host = false) =>
      new Session({ id, name: id, transport: hub.join(), sendEvery: 1, catchAfter: 5, host });
    return { host: make('a', true), b: make('b'), c: make('c') };
  };

  it('drops players the server no longer has, so no ghosts join the game', () => {
    const { host } = lobby();
    host.receive({ type: 'roster', ids: ['a', 'c'] });
    expect([...host.players.keys()].sort()).toEqual(['a', 'c']);
  });

  it('forgets “host left” when the host comes back', () => {
    const { b } = lobby();
    b.receive({ type: 'bye', id: 'a' });
    expect(b.hostLeft).toBe(true);
    b.receive({ type: 'hello', id: 'a', name: 'a', reply: false, host: true });
    expect(b.hostLeft).toBe(false);
  });
});

