import { describe, expect, it } from 'vitest';
import { LocalHub } from '../src/net/transport';
import { Session, type Input, type Start } from '../src/engine/session';
import { ZONE_SECONDS, classicCoins, coinAt, coinTarget, isMega, zoneAt } from '../src/engine/rules';
import { moodFor } from '../src/ui/score';

const at = (x: number, y = 0): Input => ({ position: { x, y }, accuracy: 3, walking: false });

function game(zone: boolean, headStart = 0) {
  const hub = new LocalHub();
  const ids = ['p0', 'p1'];
  const sessions = ids.map((id) => new Session({ id, name: id, transport: hub.join(), sendEvery: 3, catchAfter: 5 }));
  const start: Start = {
    seed: 7, mode: 'snap', radius: 60, headStart, hunters: ['p0'],
    players: ids.map((id) => ({ id, name: id })), zone,
  };
  sessions.forEach((s) => s.begin(start, 0));
  return sessions;
}
// Cold Snap is 10 minutes: the zone holds until 180 s and is at its smallest from 510 s.
const SMALL = 520;
// Jump the clock to late in the game while standing safely in the middle.
const warm = (s: Session) => s.tick(at(0), SMALL - 1);

describe('the closing zone', () => {
  it('holds, then shrinks evenly, then stays small', () => {
    expect(zoneAt(0, 0, 10, 60).radius).toBe(60);
    expect(zoneAt(179, 0, 10, 60).radius).toBe(60);
    const mid = zoneAt(345, 0, 10, 60);
    expect(mid.radius).toBeGreaterThan(20);
    expect(mid.radius).toBeLessThan(60);
    expect(mid.closing).toBe(true);
    expect(zoneAt(520, 0, 10, 60)).toMatchObject({ radius: 20, shut: true, closing: false });
    expect(zoneAt(0, 0, 10, 300).radius).toBe(300);
    expect(zoneAt(600, 0, 10, 300).radius).toBe(90);
    expect(zoneAt(100, 0, 10, 60).startsIn).toBe(80);
  });

  it('drains health outside and kills after 15 seconds', () => {
    const [, runner] = game(true);
    warm(runner);
    runner.tick(at(40), SMALL);
    expect(runner.zoneLeft).toBeLessThanOrEqual(ZONE_SECONDS);
    expect(runner.zoneLeft).toBeGreaterThan(ZONE_SECONDS - 2);
    expect(runner.drain()).toContain('zone');
    for (let t = 1; t <= 7; t++) runner.tick(at(40), SMALL + t);
    expect(runner.self.role).toBe('runner');
    expect(runner.zoneLeft).toBeLessThan(9);
    for (let t = 8; t <= 16; t++) runner.tick(at(40), SMALL + t);
    expect(runner.self.role).toBe('out');
    expect(runner.lastOut).toBe('zone');
    expect(runner.drain()).toContain('caught');
  });

  it('heals back inside, and the countdown restarts', () => {
    const [, runner] = game(true);
    warm(runner);
    runner.tick(at(40), SMALL);
    for (let t = 1; t <= 6; t++) runner.tick(at(40), SMALL + t);
    const hurt = runner.health;
    expect(hurt).toBeLessThan(65);
    for (let t = 7; t <= 12; t++) runner.tick(at(5), SMALL + t);
    expect(runner.health).toBeGreaterThan(hurt + 40);
    expect(runner.zoneLeft).toBeNull();
  });

  it('gives a little slack for weak GPS at the edge', () => {
    const [, runner] = game(true);
    warm(runner);
    runner.tick({ position: { x: 28, y: 0 }, accuracy: 12, walking: false }, SMALL);
    expect(runner.zoneLeft).toBeNull();
    runner.tick({ position: { x: 40, y: 0 }, accuracy: 12, walking: false }, SMALL + 1);
    expect(runner.zoneLeft).not.toBeNull();
  });

  it('does nothing when the zone is off, or during the head start', () => {
    const [, off] = game(false);
    for (let t = 0; t < 30; t++) off.tick(at(55), SMALL + t);
    expect(off.health).toBe(100);
    const [, early] = game(true, 600);
    for (let t = 0; t < 30; t++) early.tick(at(300), t);
    expect(early.health).toBe(100);
  });

  it('puts a hunter back as a hunter after the zone gets them', () => {
    const [hunter] = game(true);
    warm(hunter);
    hunter.tick(at(40), SMALL);
    for (let t = 1; t <= 16; t++) hunter.tick(at(40), SMALL + t);
    expect(hunter.self.role).toBe('out');
    hunter.tick(at(0), SMALL + 16 + 61);
    expect(hunter.self.role).toBe('hunter');
    expect(hunter.health).toBe(100);
  });

  it('halves coins on a zone death and keeps coins inside the zone', () => {
    const [, runner] = game(true);
    warm(runner);
    runner.self.coins = 6;
    runner.tick(at(40), SMALL);
    for (let t = 1; t <= 16; t++) runner.tick(at(40), SMALL + t);
    expect(runner.self.coins).toBe(3);
    const [, other] = game(true);
    warm(other);
    other.tick(at(0), SMALL);
    expect(other.coins.length).toBeGreaterThan(0);
    for (const c of other.coins) expect(Math.hypot(c.at.x, c.at.y)).toBeLessThanOrEqual(20);
  });

  it('cannot hide outside the zone', () => {
    const [, runner] = game(true);
    warm(runner);
    runner.tick(at(40), SMALL);
    runner.tick(at(40), SMALL + 6);
    expect(runner.hidden).toBe(false);
  });
});

describe('soundtrack in the zone', () => {
  it('goes frantic when you are burning, even standing still', () => {
    const m = moodFor({ moving: false, hidden: false, role: 'runner', near: null, catching: 0, blink: false, burning: true });
    expect(m.bpm).toBe(156);
  });
});

describe('Classic coins', () => {
  it('starts with more coins and adds one every 30 seconds, up to 12 extra', () => {
    expect(classicCoins(2, 0)).toBeGreaterThan(coinTarget(2));
    expect(classicCoins(2, 0)).toBe(9);
    expect(classicCoins(2, 120)).toBe(13);
    expect(classicCoins(2, 5000)).toBe(21);
    expect(classicCoins(2, -10)).toBe(9);
  });

  it('shows that many coins, all inside the zone, and more as time passes', () => {
    const [, r] = game(true);
    r.tick(at(0), 1);
    expect(r.coins).toHaveLength(9);
    r.tick(at(0), 301);
    expect(r.coins).toHaveLength(19);
    for (const c of r.coins) expect(Math.hypot(c.at.x, c.at.y)).toBeLessThanOrEqual(r.zoneRadius);
    warm(r);
    r.tick(at(0), SMALL);
    expect(r.coins.length).toBeGreaterThanOrEqual(21);
  });

  it('makes every sixth coin a mega coin worth three', () => {
    expect(isMega(5)).toBe(true);
    expect(isMega(4)).toBe(false);
    const [, a, ...rest] = game(true);
    expect(rest).toEqual([]);
    a.tick(at(0), 1);
    expect(a.coins.some((c) => c.mega)).toBe(true);
    const mega = coinAt(7, 5, 60);
    a.tick(at(mega.x, mega.y), 2);
    expect(a.taken.has(5)).toBe(true);
    expect(a.self.coins).toBeGreaterThanOrEqual(3);
    expect(a.drain()).toContain('mega');
  });

  it('lets you grab a mega coin from further away than a normal one', () => {
    const [, a] = game(true);
    a.tick(at(0), 1);
    const mega = coinAt(7, 5, 60);
    a.tick(at(mega.x + 7, mega.y), 2);
    expect(a.taken.has(5)).toBe(true);
    const [, b] = game(true);
    b.tick(at(0), 1);
    const plain = coinAt(7, 0, 60);
    b.tick(at(plain.x + 7, plain.y), 2);
    expect(b.taken.has(0)).toBe(false);
  });

  it('tells other phones the new total', () => {
    const [, a, ] = game(true);
    a.tick(at(0), 1);
    const mega = coinAt(7, 5, 60);
    a.tick(at(mega.x, mega.y), 2);
    expect(a.self.coins).toBeGreaterThanOrEqual(3);
  });

  it('leaves coins as they were when the zone is off', () => {
    const [, a] = game(false);
    a.tick(at(0), 1);
    expect(a.coins).toHaveLength(coinTarget(2));
    expect(a.coins.every((c) => !c.mega)).toBe(true);
  });
});
