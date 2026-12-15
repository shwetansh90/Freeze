// Numbers and pure helpers for Blink. Everything is in metres and seconds.

export type Point = { x: number; y: number };
export type ModeId = 'demo' | 'snap' | 'raid' | 'stalk' | 'winter' | 'last';

export type Mode = { id: ModeId; name: string; minutes: number; blinkEvery: number };

export const MODES: Mode[] = [
  { id: 'snap', name: 'Cold Snap', minutes: 10, blinkEvery: 120 },
  { id: 'raid', name: 'Night Raid', minutes: 15, blinkEvery: 180 },
  { id: 'stalk', name: 'The Stalking', minutes: 25, blinkEvery: 240 },
  { id: 'winter', name: 'Long Winter', minutes: 40, blinkEvery: 300 },
  { id: 'last', name: 'Last One Frozen', minutes: 60, blinkEvery: 360 },
];
export const DEMO_MODE: Mode = { id: 'demo', name: 'Quick Demo', minutes: 3, blinkEvery: 40 };

export const modeById = (id: ModeId): Mode => MODES.find((m) => m.id === id) ?? DEMO_MODE;

export const MAX_PLAYERS = 20;
export const MAX_HUNTERS = 6;
export const HIDE_AFTER = 3;
export const CATCH_RADIUS = 10;
export const COIN_RADIUS = 6;
export const BLINK_SECONDS = 15;
export const RESPAWN_SECONDS = 60;
export const MAX_ACCURACY = 20;
export const STALE_HUNTER = 6;
export const VISIBLE_FOR = 4;
/** Outside the closing zone you lose health and die after this many seconds. */
export const ZONE_SECONDS = 15;
/** Health gained per second once you are back inside. */
export const ZONE_REGEN = 10;

/**
 * The closing zone. It holds its full size for the first 30% of the game, then shrinks evenly
 * until 85%, and stays at its smallest size to the end. It never drops below 20 m.
 */
export function zoneAt(elapsed: number, headStart: number, minutes: number, radius: number) {
  const play = minutes * 60;
  const t = elapsed - headStart;
  const from = play * 0.3;
  const to = play * 0.85;
  const smallest = Math.min(radius, Math.max(20, radius * 0.3));
  const f = Math.min(1, Math.max(0, (t - from) / (to - from)));
  return { radius: radius + (smallest - radius) * f, startsIn: Math.max(0, from - t), closing: t >= from && f < 1, shut: f >= 1 };
}

export function setupFor(players: number) {
  if (players <= 6) return { hunters: 1, radius: 60, headStart: 30 };
  if (players <= 12) return { hunters: 2, radius: 150, headStart: 60 };
  return { hunters: 3, radius: 250, headStart: 60 };
}

export const coinTarget = (players: number) => Math.max(6, players + 3);

/** The wheel spends this long on each hunter, then everyone sees the result for a moment. */
export const SPIN_EACH = 4.5;
export const SPIN_HOLD = 2.5;
export const CHOSEN_REVEAL = 3.5;
/** Seconds hunters stay blind and runners scatter, counted after the reveal. */
export const HEAD_START = 30;

export const revealFor = (pick: 'spin' | 'chosen', hunters: number) => (pick === 'spin' ? SPIN_EACH * hunters + SPIN_HOLD : CHOSEN_REVEAL);

/**
 * Picks `count` different hunters fairly: a seeded shuffle of everyone, so every player has the
 * same chance and the host's phone, not each phone, decides.
 */
export function pickHunters(ids: string[], count: number, seed: number): string[] {
  const order = [...ids].sort();
  const next = random(Math.imul(seed >>> 0, 2654435761) >>> 0);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  return order.slice(0, Math.max(0, Math.min(count, order.length)));
}

/**
 * Where the spinning wheel is: how many steps it has moved through `n` names. It starts fast,
 * slows down, and stops exactly on `target` when progress reaches 1.
 */
export function reelPos(progress: number, n: number, target: number) {
  const p = Math.min(1, Math.max(0, progress));
  const steps = 4 * n + target;
  return steps * (1 - (1 - p) ** 3);
}
export const reelAt = (progress: number, n: number, target: number) => Math.floor(reelPos(progress, n, target) + 1e-9) % n;

/** Which floor a coin lies on: always the ground outside, anywhere in a block inside it. */
export const coinFloor = (n: number, floors: number) => floors > 1 ? ((Math.imul(n + 7, 2654435761) >>> 16) & 0xffff) % floors : 0;

/** A mega coin is worth this many coins. */
export const MEGA_VALUE = 3;
export const MEGA_RADIUS = 8;
/** Every sixth coin number is a mega coin. The same on every phone. */
export const isMega = (n: number) => n % 6 === 5;

/**
 * Classic keeps the closing zone busy: half as many coins again at the start, and one more
 * on the map every 30 seconds of play, up to 12 extra.
 */
export const classicCoins = (players: number, playSeconds: number) =>
  Math.ceil(coinTarget(players) * 1.5) + Math.min(12, Math.floor(Math.max(0, playSeconds) / 30));

export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

/** Small seeded generator so every phone builds the same coins. */
export function random(seed: number) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** Coin number n of a game, spread evenly over the circle. */
export function coinAt(seed: number, n: number, radius: number): Point {
  const next = random(seed * 31 + n);
  const angle = next() * Math.PI * 2;
  const far = Math.sqrt(next()) * radius * 0.9;
  return { x: Math.cos(angle) * far, y: Math.sin(angle) * far };
}

/** The coins on the map: the first `count` numbers nobody has taken yet. */
export function activeCoins(taken: ReadonlySet<number>, count: number): number[] {
  const active: number[] = [];
  for (let n = 0; active.length < count; n++) if (!taken.has(n)) active.push(n);
  return active;
}

export function blinkAt(elapsed: number, mode: Mode) {
  if (elapsed < mode.blinkEvery) return { on: false, startsIn: mode.blinkEvery - elapsed, endsIn: 0 };
  const into = elapsed % mode.blinkEvery;
  if (into < BLINK_SECONDS) return { on: true, startsIn: 0, endsIn: BLINK_SECONDS - into };
  return { on: false, startsIn: mode.blinkEvery - into, endsIn: 0 };
}

const FIRST = ['Silent', 'Ghost', 'Sneaky', 'Midnight', 'Frost', 'Shadow', 'Turbo', 'Sleepy', 'Lucky', 'Stealth'];
const SECOND = ['Panther', 'Mango', 'Samosa', 'Owl', 'Fox', 'Momo', 'Yeti', 'Cobra', 'Jalebi', 'Otter'];

export function codename(taken: Iterable<string>, next: () => number = Math.random): string {
  const used = new Set(taken);
  for (let i = 0; i < 300; i++) {
    const name = `${FIRST[Math.floor(next() * FIRST.length)]} ${SECOND[Math.floor(next() * SECOND.length)]}`;
    if (!used.has(name)) return name;
  }
  return `Player ${used.size + 1}`;
}

/** Six characters, without the ones people confuse (0/O, 1/I). */
export function gameCode(next: () => number = Math.random): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return Array.from({ length: 6 }, () => letters[Math.floor(next() * letters.length)]).join('');
}
