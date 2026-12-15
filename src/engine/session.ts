// One device's view of a game. Each phone owns its own player: it decides when it is
// hidden, what it collected and whether it was caught. A hidden player sends nothing.
import {
  CATCH_RADIUS, COIN_RADIUS, HIDE_AFTER, MAX_ACCURACY, MAX_HUNTERS, RESPAWN_SECONDS, STALE_HUNTER, VISIBLE_FOR,
  activeCoins, blinkAt, codename, coinAt, coinTarget, distance, modeById, setupFor, type ModeId, type Point,
} from './rules';
import type { Message, Transport } from '../net/transport';

export type Role = 'runner' | 'hunter' | 'out';

export type Player = {
  id: string;
  name: string;
  role: Role;
  coins: number;
  seen: Point | null;
  seenAt: number;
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
};

export type Input = { position: Point; accuracy: number; walking: boolean };

export type GameEvent = 'coin' | 'hidden' | 'seen' | 'caught' | 'blink' | 'near' | 'over';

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
  over = false;
  winner: 'hunters' | 'coins' | null = null;
  respawnAt = 0;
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
  private opts: SessionOptions;

  constructor(opts: SessionOptions) {
    this.opts = opts;
    this.id = opts.id;
    this.players.set(opts.id, this.blank(opts.id, opts.name));
    opts.transport.onMessage((m) => this.receive(m));
    this.hello();
  }

  private blank(id: string, name: string): Player {
    return { id, name, role: 'runner', coins: 0, seen: null, seenAt: -Infinity, away: null };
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

  /** Host only: pick the hunters and tell everyone. */
  start(mode: ModeId, seed: number, center?: { lat: number; lng: number }, radius?: number, built?: Built[]) {
    const players = [...this.players.values()].map(({ id, name }) => ({ id, name }));
    const setup = setupFor(players.length);
    const order = [...players].sort((a, b) => hash(a.id + seed) - hash(b.id + seed));
    const hunters = order.slice(0, Math.min(setup.hunters, players.length - 1)).map((p) => p.id);
    const area = radius ?? setup.radius;
    const game: Start = { seed, mode, radius: area, headStart: area > 60 ? 60 : 30, hunters, players, center, built };
    this.opts.transport.send({ type: 'start', game });
    this.begin(game);
  }

  begin(game: Start, now = Date.now() / 1000) {
    this.game = game;
    this.startedAt = now;
    this.elapsed = 0;
    this.taken.clear();
    this.trail = [];
    this.trails.clear();
    this.over = false;
    this.winner = null;
    this.hidden = false;
    for (const { id, name } of game.players) {
      this.players.set(id, { ...this.blank(id, name), role: game.hunters.includes(id) ? 'hunter' : 'runner' });
    }
    if (this.self.role === 'hunter') this.opts.transport.joinHunters();
  }

  get mode() {
    return modeById(this.game?.mode ?? 'demo');
  }
  get remaining() {
    return this.game ? Math.max(0, this.mode.minutes * 60 + this.game.headStart - this.elapsed) : 0;
  }
  get headStartLeft() {
    return this.game ? Math.max(0, this.game.headStart - this.elapsed) : 0;
  }
  get blink() {
    return blinkAt(Math.max(0, this.elapsed - (this.game?.headStart ?? 0)), this.mode);
  }
  get hunterCount() {
    return [...this.players.values()].filter((p) => p.role === 'hunter').length;
  }
  get coins(): { n: number; at: Point }[] {
    if (!this.game) return [];
    const { seed, radius, players } = this.game;
    return activeCoins(this.taken, coinTarget(players.length)).map((n) => ({ n, at: coinAt(seed, n, radius) }));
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

  get nearestHunter(): number | null {
    let best: number | null = null;
    for (const p of this.players.values()) {
      if (p.id === this.id || p.role !== 'hunter' || !p.seen || this.elapsed - p.seenAt > STALE_HUNTER) continue;
      const d = distance(p.seen, this.me.position);
      if (best === null || d < best) best = d;
    }
    return best;
  }

  tick(input: Input, now = Date.now() / 1000) {
    this.me = input;
    if (!this.game || this.over) return;
    this.elapsed = now - this.startedAt;
    const self = this.self;

    if (this.blink.on && !this.wasBlink) this.events.push('blink');
    this.wasBlink = this.blink.on;

    if (self.role === 'out' && this.elapsed >= this.respawnAt) self.role = 'runner';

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
    const outside = Math.hypot(input.position.x, input.position.y) > this.game!.radius;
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

  private collect(position: Point) {
    for (const coin of this.coins) {
      if (distance(coin.at, position) > COIN_RADIUS) continue;
      this.taken.add(coin.n);
      this.self.coins += 1;
      this.events.push('coin');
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
      { type: 'pos', id: this.id, role, p: input.position },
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
    this.begin(m.game, now - m.elapsed);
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

function hash(text: string) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
