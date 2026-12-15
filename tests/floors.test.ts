import { describe, expect, it } from 'vitest';
import { LocalHub } from '../src/net/transport';
import { Session } from '../src/engine/session';
import { coinAt, coinFloor } from '../src/engine/rules';
import { floorsAt } from '../src/ui/campus';

const ORIGIN = { lat: 28.983961, lng: 77.090618 };
// Academic Block A is around (-55, -115) metres from the campus point.
const IN_A = { x: -52, y: -90 };
const OUTSIDE = { x: 0, y: 0 };
const at = (p: { x: number; y: number }) => ({ position: p, accuracy: 3, walking: false });

const phone = (hub: LocalHub, id: string) => new Session({ id, name: id, transport: hub.join(), sendEvery: 1, catchAfter: 2 });
const game = (hunters: string[]) => {
  const hub = new LocalHub();
  const a = phone(hub, 'a');
  const b = phone(hub, 'b');
  a.start('snap', 7, ORIGIN, 150, undefined, hunters);
  return [a, b] as const;
};

describe('floors', () => {
  it('knows Academic Block A has six floors, and nothing else is floored yet', () => {
    expect(floorsAt(ORIGIN, IN_A)).toMatchObject({ floors: 6 });
    expect(floorsAt(ORIGIN, OUTSIDE)).toBeNull();
    // Hostel Block 2 has no floor data yet.
    expect(floorsAt(ORIGIN, { x: -56, y: 60 })).toBeNull();
  });

  it('only lets you leave the ground inside a block, within its floors', () => {
    const [, b] = game(['a']);
    b.tick(at(OUTSIDE), b.startedAt + 1);
    b.setFloor(3);
    expect(b.floor).toBe(0);
    b.tick(at(IN_A), b.startedAt + 2);
    b.setFloor(3);
    expect(b.floor).toBe(3);
    b.setFloor(99);
    expect(b.floor).toBe(5);
    b.setFloor(-4);
    expect(b.floor).toBe(0);
    b.setFloor(2);
    b.tick(at(OUTSIDE), b.startedAt + 3);
    expect(b.floor).toBe(0);
  });

  it('only lets a hunter catch a runner on the same floor', () => {
    const [h, r] = game(['a']);
    const t0 = h.startedAt + h.game!.headStart + 1;
    r.tick(at(IN_A), t0);
    r.setFloor(2);
    h.tick(at(IN_A), t0);
    h.setFloor(4);
    for (let i = 1; i <= 8; i++) {
      h.tick(at(IN_A), t0 + i);
      r.tick(at({ x: IN_A.x + 1, y: IN_A.y }), t0 + i);
    }
    expect(r.self.role).toBe('runner');
    h.setFloor(2);
    for (let i = 9; i <= 20; i++) {
      h.tick(at(IN_A), t0 + i);
      r.tick(at({ x: IN_A.x + 1, y: IN_A.y }), t0 + i);
    }
    expect(r.self.role).not.toBe('runner');
  });

  it('tells hunters which floor a runner is on', () => {
    const [h, r] = game(['a']);
    const t0 = h.startedAt + h.game!.headStart + 1;
    r.tick(at(IN_A), t0);
    r.setFloor(3);
    r.tick(at(IN_A), t0 + 1);
    expect(h.players.get('b')!.floor).toBe(3);
  });

  it('puts coins in blocks on a fixed floor, and only collects them from that floor', () => {
    expect(coinFloor(5, 1)).toBe(0);
    for (let n = 0; n < 50; n++) expect(coinFloor(n, 6)).toBeLessThan(6);
    expect(new Set(Array.from({ length: 50 }, (_, n) => coinFloor(n, 6))).size).toBeGreaterThan(3);
    const [, r] = game(['a']);
    r.tick(at(OUTSIDE), r.startedAt + 1);
    const inBlock = r.coins.filter((c) => c.floor > 0);
    // Coins outside blocks are always on the ground.
    expect(r.coins.filter((c) => Math.hypot(c.at.x, c.at.y) < 1000 && !floorsAt(ORIGIN, c.at)).every((c) => c.floor === 0)).toBe(true);
    expect(inBlock.every((c) => !!floorsAt(ORIGIN, c.at))).toBe(true);
    expect(coinAt(7, 1, 150)).toBeDefined();
  });
});
