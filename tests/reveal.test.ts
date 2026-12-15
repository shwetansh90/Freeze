import { describe, expect, it } from 'vitest';
import { LocalHub } from '../src/net/transport';
import { Session } from '../src/engine/session';
import { CHOSEN_REVEAL, HEAD_START, SPIN_EACH, SPIN_HOLD, coinAt, pickHunters, reelAt, reelPos, revealFor } from '../src/engine/rules';

const phone = (hub: LocalHub, id: string) => new Session({ id, name: id, transport: hub.join(), sendEvery: 3, catchAfter: 5 });
const room = (n: number) => {
  const hub = new LocalHub();
  return Array.from({ length: n }, (_, i) => phone(hub, `p${i}`));
};

describe('picking hunters', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];

  it('picks the right number of different players, the same way every time', () => {
    const one = pickHunters(ids, 1, 42);
    expect(one).toHaveLength(1);
    expect(pickHunters(ids, 1, 42)).toEqual(one);
    expect(pickHunters([...ids].reverse(), 1, 42)).toEqual(one);
    const three = pickHunters(ids, 3, 9);
    expect(new Set(three).size).toBe(3);
    expect(three.every((id) => ids.includes(id))).toBe(true);
    expect(pickHunters(ids, 99, 1)).toHaveLength(6);
  });

  it('gives everyone about the same chance', () => {
    const counts: Record<string, number> = {};
    const games = 6000;
    for (let seed = 0; seed < games; seed++) {
      const [id] = pickHunters(ids, 1, seed * 7 + 13);
      counts[id] = (counts[id] ?? 0) + 1;
    }
    for (const id of ids) {
      expect(counts[id]).toBeGreaterThan((games / ids.length) * 0.85);
      expect(counts[id]).toBeLessThan((games / ids.length) * 1.15);
    }
  });
});

describe('the wheel', () => {
  it('always stops exactly on the winner, and only moves forward', () => {
    for (const n of [2, 5, 6, 20]) {
      for (let target = 0; target < n; target++) {
        expect(reelAt(1, n, target)).toBe(target);
        expect(reelAt(2, n, target)).toBe(target);
        let last = -1;
        for (let p = 0; p <= 1; p += 0.02) {
          const pos = reelPos(p, n, target);
          expect(pos).toBeGreaterThanOrEqual(last);
          expect(reelAt(p, n, target)).toBeLessThan(n);
          last = pos;
        }
      }
    }
  });

  it('starts quickly and slows down', () => {
    const early = reelPos(0.1, 6, 3) - reelPos(0, 6, 3);
    const late = reelPos(1, 6, 3) - reelPos(0.9, 6, 3);
    expect(early).toBeGreaterThan(late * 5);
  });
});

describe('starting the game', () => {
  it('lets the wheel choose when the host does not, with a reveal then a 30 second head start', () => {
    const [host, b, c] = room(3);
    host.start('snap', 5, undefined, 60);
    for (const s of [b, c]) expect(s.game?.hunters).toEqual(host.game?.hunters);
    expect(host.game).toMatchObject({ pick: 'spin', headStart: HEAD_START });
    expect(host.game?.hunters).toHaveLength(1);
    expect(host.game?.reveal).toBe(revealFor('spin', 1));
    expect(host.game?.reveal).toBe(SPIN_EACH + SPIN_HOLD);
    expect(b.players.get(host.game!.hunters[0])!.role).toBe('hunter');
  });

  it('uses the hunters the host picked by hand', () => {
    const [host, b, c] = room(3);
    host.start('snap', 5, undefined, 60, undefined, ['p2']);
    expect(host.game).toMatchObject({ pick: 'chosen', hunters: ['p2'], reveal: CHOSEN_REVEAL });
    expect(c.self.role).toBe('hunter');
    expect(b.self.role).toBe('runner');
  });

  it('ignores a hand-picked list that is empty, unknown or everyone', () => {
    const [a] = room(3);
    a.start('snap', 5, undefined, 60, undefined, ['nobody']);
    expect(a.game?.pick).toBe('spin');
    const [b] = room(3);
    b.start('snap', 5, undefined, 60, undefined, ['p0', 'p1', 'p2']);
    expect(b.game?.hunters).toHaveLength(2); // at least one runner is always left
  });

  it('holds the clock at zero during the reveal, then counts the head start from 30', () => {
    const [host, b] = room(2);
    host.start('snap', 5, undefined, 60, undefined, ['p1']);
    const reveal = host.game!.reveal!;
    const t0 = host.startedAt - reveal;
    host.tick({ position: { x: 0, y: 0 }, accuracy: 3, walking: false }, t0 + 1);
    expect(host.revealLeft).toBeCloseTo(reveal - 1, 5);
    expect(host.headStartLeft).toBe(HEAD_START);
    expect(host.remaining).toBe(host.mode.minutes * 60 + HEAD_START);
    host.tick({ position: { x: 0, y: 0 }, accuracy: 3, walking: false }, t0 + reveal + 10);
    expect(host.revealLeft).toBe(0);
    expect(host.headStartLeft).toBeCloseTo(HEAD_START - 10, 5);
    expect(b.game?.pick).toBe('chosen');
  });

  it('does nothing in the game while the hunters are being chosen', () => {
    const [host] = room(2);
    host.start('snap', 5, undefined, 60, undefined, ['p1']);
    const c = coinAt(host.game!.seed, 0, 60);
    host.tick({ position: c, accuracy: 3, walking: false }, host.startedAt - 1);
    expect(host.self.coins).toBe(0);
    expect(host.trail).toHaveLength(0);
  });

  it('puts a late phone back on the same clock', () => {
    const hub = new LocalHub();
    const a = phone(hub, 'a');
    phone(hub, 'b');
    a.start('snap', 5, undefined, 60, undefined, ['b']);
    a.tick({ position: { x: 0, y: 0 }, accuracy: 3, walking: false }, a.startedAt - 2);
    const again = phone(hub, 'b');
    expect(again.game?.hunters).toEqual(['b']);
    expect(again.elapsed).toBeCloseTo(-2, 0);
  });
});
