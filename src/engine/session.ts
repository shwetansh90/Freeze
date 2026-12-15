// One device's view of a game. Each phone owns its own player: it decides when it is
// hidden, what it collected and whether it was caught. A hidden player sends nothing.
import {
  CATCH_RADIUS, COIN_RADIUS, HIDE_AFTER, MAX_ACCURACY, MAX_HUNTERS, HEAD_START, RESPAWN_SECONDS, STALE_HUNTER, VISIBLE_FOR, ZONE_REGEN, ZONE_SECONDS,
  MEGA_RADIUS, MEGA_VALUE, activeCoins, coinFloor, blinkAt, classicCoins, codename, coinAt, coinTarget, distance, isMega, modeById, pickHunters, revealFor, setupFor, zoneAt, type ModeId, type Point,
} from './rules';
import type { Message, Transport } from '../net/transport';
import { floorsAt } from '../ui/campus';

export type Role = 'runner' | 'hunter' | 'out';

export type Player = {
  id: string;
  name: string;
  role: Role;
  coins: number;
  seen: Point | null;
  seenAt: number;
  /** The floor they were on when last seen. */
  floor: number;
  away: number | null; // game time at which their phone dropped
};

/** x, y, hidden (0/1), hunting (0/1) */
export type TrailPoint = [number, number, 0 | 1, 0 | 1];

const AWAY_GRACE = 60;

/** A building the host traced by hand: corners as [lng, lat]. */
export type Built = { ring: [number, number][]; floors: number };
// Small enough that the start message stays within the server's size limit.
export const MAX_BUILT = 20;
export const MAX_CORNERS = 10;

export type Start = {
  seed: number;
  mode: ModeId;
  radius: number;
  headStart: number;
  hunters: string[];
  players: { id: string; name: string }[];
  center?: { lat: number; lng: number };
  built?: Built[];
  /** Classic: the area closes in and the outside hurts. */
  zone?: boolean;
  /** How the hunters were chosen, and how long the reveal runs before the head start begins. */
  pick?: 'spin' | 'chosen';
  reveal?: number;
};

export type Input = { position: Point; accuracy: number; walking: boolean };

export type GameEvent = 'coin' | 'mega' | 'hidden' | 'seen' | 'caught' | 'blink' | 'near' | 'over' | 'zone';

export type SessionOptions = {
  id: string;
  name: string;
  transport: Transport;
  sendEvery: number; // seconds between position messages
  catchAfter: number; // seconds a hunter must stay close
  host?: boolean;
};

export class Session {
  readonly id: string;
  players = new Map<string, Player>();
  game: Start | null = null;
  startedAt = 0;
  elapsed = 0;
  taken = new Set<number>();
  me: Input = { position: { x: 0, y: 0 }, accuracy: 0, walking: false };
  hidden = false;
  /** 0 is the ground floor. Only inside a building with floors can it be anything else. */
  floor = 0;
  over = false;
  winner: 'hunters' | 'coins' | null = null;
  respawnAt = 0;
  health = 100;
  lastOut: 'catch' | 'zone' = 'catch';
  trail: { p: Point; hidden: boolean; role: Role }[] = [];
  events: GameEvent[] = [];
  trails = new Map<string, TrailPoint[]>();
  hostId: string | null = null;
  hostLeft = false;

  private stillSince: number | null = null;
  private closeSince: number | null = null;
  private lastSent = -Infinity;
  private lastTrail = -Infinity;
  private wasBlink = false;
  private wasNear = false;
  private wasOutside = false;
  private lastElapsed = 0;
  private respawnRole: Role = 'runner';
  private opts: SessionOptions;

  constructor(opts: SessionOptions) {
    this.opts = opts;
    this.id = opts.id;
    this.players.set(opts.id, this.blank(opts.id, opts.name));
    opts.transport.onMessage((m) => this.receive(m));
    this.hello();
  }

  private blank(id: string, name: string): Player {
    return { id, name, role: 'runner', coins: 0, seen: null, seenAt: -Infinity, floor: 0, away: null };
  }

  get self(): Player {
    return this.players.get(this.id)!;
  }

  hello(reply = false) {
    this.opts.transport.send({ type: 'hello', id: this.id, name: this.self.name, reply, host: this.opts.host });
  }

  rename(name: string) {
    this.self.name = name;
    this.hello(true);
  }

  /**
   * Host only: choose the hunters and tell everyone. With `chosen` the host picked them by hand;
   * without it the wheel decides, fairly, from the seed.
   */
  start(mode: ModeId, seed: number, center?: { lat: number; lng: number }, radius?: number, built?: Built[], chosen?: string[]) {
    const players = [...this.players.values()].map(({ id, name }) => ({ id, name }));
    const setup = setupFor(players.length);
    const most = Math.min(MAX_HUNTERS, players.length - 1);
    const known = new Set(players.map((p) => p.id));
    const by = [...new Set(chosen ?? [])].filter((id) => known.has(id)).slice(0, most);
    const pick = by.length > 0 ? 'chosen' : 'spin';
    const hunters = pick === 'chosen' ? by : pickHunters(players.map((p) => p.id), Math.min(setup.hunters, most), seed);
    const area = radius ?? setup.radius;
    const game: Start = {
      seed, mode, radius: area, headStart: HEAD_START, hunters, players, center, built, zone: true,
      pick, reveal: revealFor(pick, hunters.length),
    };
    this.opts.transport.send({ type: 'start', game });
    this.begin(game);
  }

  /** `reveal` seconds of choosing the hunters come first, so the clock starts below zero. */
  begin(game: Start, now = Date.now() / 1000, withReveal = true) {
    const reveal = withReveal ? game.reveal ?? 0 : 0;
    this.game = game;
    this.startedAt = now + reveal;
    this.elapsed = -reveal;
    this.taken.clear();
    this.trail = [];
    this.trails.clear();
    this.over = false;
    this.winner = null;
    this.hidden = false;
    this.health = 100;
    this.lastElapsed = 0;
    this.wasOutside = false;
    for (const { id, name } of game.players) {
      this.players.set(id, { ...this.blank(id, name), role: game.hunters.includes(id) ? 'hunter' : 'runner' });
    }
    if (this.self.role === 'hunter') this.opts.transport.joinHunters();
  }

  get mode() {
    return modeById(this.game?.mode ?? 'demo');
  }
  get remaining() {
    return this.game ? Math.max(0, this.mode.minutes * 60 + this.game.headStart - Math.max(0, this.elapsed)) : 0;
  }
  get headStartLeft() {
    return this.game ? Math.max(0, Math.min(this.game.headStart, this.game.headStart - this.elapsed)) : 0;
  }
  /** Seconds of the hunter reveal still to run. */
  get revealLeft() {
    return this.game ? Math.max(0, -this.elapsed) : 0;
  }
  get blink() {
    return blinkAt(Math.max(0, this.elapsed - (this.game?.headStart ?? 0)), this.mode);
  }
  get hunterCount() {
    return [...this.players.values()].filter((p) => p.role === 'hunter').length;
  }
  /** The closing zone right now: its radius and where it is in its schedule. */
  get zone() {
    const g = this.game;
    if (!g) return { radius: 60, startsIn: Infinity, closing: false, shut: false, on: false };
    if (!g.zone) return { radius: g.radius, startsIn: Infinity, closing: false, shut: false, on: false };
    return { ...zoneAt(this.elapsed, g.headStart, this.mode.minutes, g.radius), on: true };
  }
  get zoneRadius() {
    return this.zone.radius;
  }
  /** Is this phone outside the zone? A little slack for GPS drift. */
  get outsideZone(): boolean {
    const slack = Math.min(this.me.accuracy, 15);
    return Math.hypot(this.me.position.x, this.me.position.y) > this.zoneRadius + slack;
  }
  /** Seconds left to live while outside the zone, or null. */
  get zoneLeft(): number | null {
    if (!this.zone.on || this.self.role === 'out' || this.headStartLeft > 0 || !this.outsideZone) return null;
    return (this.health / 100) * ZONE_SECONDS;
  }

  get coins(): { n: number; at: Point; mega: boolean; floor: number }[] {
    if (!this.game) return [];
    const { seed, radius, players } = this.game;
    if (!this.zone.on) return activeCoins(this.taken, coinTarget(players.length)).map((n) => ({ n, at: coinAt(seed, n, radius), mega: false, floor: 0 }));
    // Classic: more coins as the game goes on, some of them mega, all inside the closing zone.
    const want = classicCoins(players.length, this.elapsed - this.game.headStart);
    const zr = this.zoneRadius;
    const found: { n: number; at: Point; mega: boolean; floor: number }[] = [];
    const centre = this.game.center;
    for (let n = 0; found.length < want && n < 4000; n++) {
      if (this.taken.has(n)) continue;
      const at = coinAt(seed, n, radius);
      if (Math.hypot(at.x, at.y) <= zr) found.push({ n, at, mega: isMega(n), floor: centre ? coinFloor(n, floorsAt(centre, at)?.floors ?? 1) : 0 });
    }
    return found;
  }

  /** Other players this device is allowed to draw right now. */
  get visible(): Player[] {
    const iAmHunter = this.self.role === 'hunter';
    return [...this.players.values()].filter((p) => {
      if (p.id === this.id || !p.seen) return false;
      const age = this.elapsed - p.seenAt;
      if (p.role === 'hunter') return age < STALE_HUNTER;
      return iAmHunter && !this.blink.on && age < VISIBLE_FOR;
    });
  }

  /** Seconds until a still runner vanishes, or null when not counting. */
  get hideIn(): number | null {
    if (this.hidden || this.stillSince === null || this.self.role !== 'runner') return null;
    return Math.max(0, HIDE_AFTER - (this.elapsed - this.stillSince));
  }

  /** 0 to 1: how close the hunter is to completing a catch. */
  get catchProgress(): number {
    return this.closeSince === null ? 0 : Math.min(1, (this.elapsed - this.closeSince) / this.opts.catchAfter);
  }

  /** The academic block you are standing in, and how many floors it has. */
  get building(): { index: number; floors: number } | null {
    const centre = this.game?.center;
    return centre ? floorsAt(centre, this.me.position) : null;
  }

  /** Move to another floor of the building you are in. Outside, there is only the ground. */
  setFloor(floor: number) {
    const top = (this.building?.floors ?? 1) - 1;
    const next = Math.max(0, Math.min(top, Math.round(floor)));
    if (next === this.floor) return;
    this.floor = next;
    this.lastSent = -Infinity; // tell the hunters at once
  }

  get nearestHunter(): number | null {
    let best: number | null = null;
    for (const p of this.players.values()) {
      if (p.id === this.id || p.role !== 'hunter' || !p.seen || this.elapsed - p.seenAt > STALE_HUNTER) continue;
      if (p.floor !== this.floor) continue; // a hunter on another floor can't reach you
      const d = distance(p.seen, this.me.position);
      if (best === null || d < best) best = d;
    }
    return best;
  }

  tick(input: Input, now = Date.now() / 1000) {
    this.me = input;
    if (!this.game || this.over) return;
    if (this.floor > 0 && !this.building) this.floor = 0; // walked out of the building
    const before = this.elapsed;
    this.elapsed = now - this.startedAt;
    const dt = Math.min(1, Math.max(0, this.elapsed - before));
    const self = this.self;
    if (this.elapsed < 0) return; // still choosing the hunters

    if (this.blink.on && !this.wasBlink) this.events.push('blink');
    this.wasBlink = this.blink.on;

    if (self.role === 'out' && this.elapsed >= this.respawnAt) {
      self.role = this.respawnRole;
      this.respawnRole = 'runner';
      this.health = 100;
    }


    this.updateZone(dt);
    this.updateHiding(input);
    if (self.role === 'runner') {
      this.collect(input.position);
      this.checkCaught(input);
    }
    this.share(input);

    if (this.elapsed - this.lastTrail >= 1) {
      this.trail.push({ p: input.position, hidden: this.hidden, role: self.role });
      this.lastTrail = this.elapsed;
    }
    this.checkOver();
  }

  private updateHiding(input: Input) {
    const outside = Math.hypot(input.position.x, input.position.y) > this.zoneRadius;
    if (input.walking || outside || this.self.role !== 'runner') {
      this.stillSince = null;
      if (this.hidden) this.events.push('seen');
      this.hidden = false;
      return;
    }
    this.stillSince ??= this.elapsed;
    if (!this.hidden && this.elapsed - this.stillSince >= HIDE_AFTER) {
      this.hidden = true;
      this.events.push('hidden');
      this.opts.transport.send({ type: 'hidden', id: this.id }, 'hunters');
    }
  }

  /** Outside the closing zone your health drains; run out and you are out for a while. */
  private updateZone(dt: number) {
    const self = this.self;
    if (!this.zone.on || self.role === 'out' || this.headStartLeft > 0) {
      this.wasOutside = false;
      return;
    }
    if (!this.outsideZone) {
      this.wasOutside = false;
      this.health = Math.min(100, this.health + ZONE_REGEN * dt);
      return;
    }
    if (!this.wasOutside) this.events.push('zone');
    this.wasOutside = true;
    this.health -= (100 / ZONE_SECONDS) * dt;
    if (this.health > 0) return;

    this.health = 100;
    this.wasOutside = false;
    this.respawnRole = self.role === 'hunter' ? 'hunter' : 'runner';
    self.coins = Math.floor(self.coins / 2);
    self.role = 'out';
    this.lastOut = 'zone';
    this.respawnAt = this.elapsed + RESPAWN_SECONDS;
    this.hidden = false;
    this.stillSince = null;
    this.closeSince = null;
    this.events.push('caught');
    this.opts.transport.send({ type: 'caught', id: this.id, coins: self.coins, role: 'out' });
  }

  private collect(position: Point) {
    for (const coin of this.coins) {
      if (coin.floor !== this.floor || distance(coin.at, position) > (coin.mega ? MEGA_RADIUS : COIN_RADIUS)) continue;
      this.taken.add(coin.n);
      this.self.coins += coin.mega ? MEGA_VALUE : 1;
      this.events.push(coin.mega ? 'mega' : 'coin');
      this.opts.transport.send({ type: 'coin', n: coin.n, by: this.id, coins: this.self.coins });
    }
  }

  private checkCaught(input: Input) {
    const d = this.nearestHunter;
    const near = d !== null && d < CATCH_RADIUS * 2.5;
    if (near && !this.wasNear) this.events.push('near');
    this.wasNear = near;

    if (this.headStartLeft > 0 || input.accuracy > MAX_ACCURACY || d === null || d > CATCH_RADIUS) {
      this.closeSince = null;
      return;
    }
    this.closeSince ??= this.elapsed;
    if (this.elapsed - this.closeSince < this.opts.catchAfter) return;

    this.closeSince = null;
    const joins = this.hunterCount < MAX_HUNTERS;
    const self = this.self;
    self.coins = joins ? Math.floor(self.coins / 2) : 0;
    self.role = joins ? 'hunter' : 'out';
    this.lastOut = 'catch';
    this.respawnRole = 'runner';
    this.respawnAt = this.elapsed + RESPAWN_SECONDS;
    this.hidden = false;
    this.events.push('caught');
    this.opts.transport.send({ type: 'caught', id: this.id, coins: self.coins, role: self.role });
    if (joins) this.opts.transport.joinHunters();
  }

  private share(input: Input) {
    if (this.elapsed - this.lastSent < this.opts.sendEvery) return;
    const role = this.self.role;
    if (role === 'out' || (role === 'runner' && this.hidden)) return;
    this.lastSent = this.elapsed;
    this.opts.transport.send(
      { type: 'pos', id: this.id, role, p: input.position, f: this.floor },
      role === 'hunter' ? 'all' : 'hunters',
    );
  }

  private checkOver() {
    const present = [...this.players.values()].filter((p) => p.away === null || this.elapsed - p.away < AWAY_GRACE);
    const everyoneCaught = this.players.size > 1 && present.every((p) => p.role === 'hunter');
    if (everyoneCaught || this.remaining <= 0) this.finish(everyoneCaught ? 'hunters' : 'coins');
  }

  private finish(winner: 'hunters' | 'coins') {
    this.over = true;
    this.winner = winner;
    this.events.push('over');
    // At most 140 points keeps the message small however long the game was.
    const step = Math.max(1, Math.ceil(this.trail.length / 140));
    const round = (n: number) => Math.round(n * 10) / 10;
    const points = this.trail
      .filter((_, i) => i % step === 0)
      .map((t): TrailPoint => [round(t.p.x), round(t.p.y), t.hidden ? 1 : 0, t.role === 'hunter' ? 1 : 0]);
    this.trails.set(this.id, points);
    this.opts.transport.send({ type: 'over', id: this.id, winner });
    this.opts.transport.send({ type: 'trail', id: this.id, points });
  }

  private resume(m: Extract<Message, { type: 'resume' }>, now = Date.now() / 1000) {
    this.begin(m.game, now - m.elapsed, false);
    this.elapsed = m.elapsed;
    this.taken = new Set(m.taken);
    for (const { id, role, coins } of m.players) {
      const p = this.players.get(id);
      if (p) Object.assign(p, { role, coins });
    }
    if (this.self.role === 'out') this.respawnAt = m.elapsed + RESPAWN_SECONDS;
    if (this.self.role === 'hunter') this.opts.transport.joinHunters();
  }

  receive(m: Message) {
    if (m.type === 'start') return this.begin(m.game);
    if (m.type === 'coin') {
      this.taken.add(m.n);
      const p = this.players.get(m.by);
      if (p) p.coins = m.coins;
      return;
    }
    if (m.type === 'roster') {
      // Anyone who left while this phone was offline must not be started as a ghost.
      if (!this.game) for (const id of this.players.keys()) if (id !== this.id && !m.ids.includes(id)) this.players.delete(id);
      return;
    }
    if (m.id === this.id) return;
    if (m.type === 'bye') {
      const gone = this.players.get(m.id);
      if (!this.game) {
        this.players.delete(m.id);
        if (m.id === this.hostId) this.hostLeft = true;
      } else if (gone) gone.away = this.elapsed;
      return;
    }
    if (m.type === 'resume') {
      if (m.for === this.id && !this.game) this.resume(m);
      return;
    }
    let p = this.players.get(m.id);
    if (m.type === 'hello') {
      // Someone arriving after the start is not part of this game.
      if (!p && this.game) return;
      if (!p) this.players.set(m.id, this.blank(m.id, m.name));
      else {
        // Codenames are fixed once a game starts, even if a returning phone offers a new one.
        if (!this.game) p.name = m.name;
        p.away = null;
      }
      if (m.host) {
        this.hostId = m.id;
        this.hostLeft = false;
      }
      if (!m.reply) this.hello(true);
      if (this.game && !m.reply && !this.over) {
        this.opts.transport.send({
          type: 'resume',
          id: this.id,
          for: m.id,
          game: this.game,
          elapsed: this.elapsed,
          taken: [...this.taken],
          players: [...this.players.values()].map(({ id, role, coins }) => ({ id, role, coins })),
        });
      }
      // Two people with one codename: the later id picks another.
      if (!this.game && m.name === this.self.name && this.id > m.id) {
        this.rename(codename([...this.players.values()].map((x) => x.name)));
      }
      return;
    }
    if (!p) return;
    if (m.type === 'over') {
      if (this.game && !this.over) this.finish(m.winner);
    } else if (m.type === 'trail') {
      this.trails.set(m.id, m.points);
    } else if (m.type === 'pos') {
      p.away = null;
      p.role = m.role;
      p.seen = m.p;
      p.floor = m.f ?? 0;
      p.seenAt = this.elapsed;
    } else if (m.type === 'hidden') {
      p.seenAt = -Infinity;
    } else if (m.type === 'caught') {
      p.role = m.role;
      p.coins = m.coins;
      p.seen = null;
    }
  }

  /** Events since the last call, for sounds and banners. */
  drain(): GameEvent[] {
    return this.events.splice(0);
  }

  close() {
    this.opts.transport.send({ type: 'bye', id: this.id });
    this.opts.transport.close();
  }
}
