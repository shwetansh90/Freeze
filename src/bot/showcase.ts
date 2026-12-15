// A short game that plays itself, for the front page: two runners and a hunter on real ground.
// The viewer is the hunter, so a runner shows up while moving and vanishes once frozen.
import { LocalHub } from '../net/transport';
import { Session, type Start } from '../engine/session';
import type { LatLng } from '../sensors/sensors';
import { HunterBot } from './hunterBot';
import { RunnerBot } from './runnerBot';

export const SHOWCASE_SECONDS = 75;

export class Showcase {
  readonly viewer: Session;
  readonly runners: Session[];
  private bots: RunnerBot[] = [];
  private hunter!: HunterBot;
  private hub = new LocalHub();
  private started = 0;
  private round = 0;

  constructor(private center: LatLng, private radius = 50, now = Date.now() / 1000) {
    const make = (id: string, name: string) => new Session({ id, name, transport: this.hub.join(), sendEvery: 0.5, catchAfter: 3 });
    this.viewer = make('hunter', 'The Hunter');
    this.runners = [make('fox', 'Silent Fox'), make('owl', 'Mango Owl')];
    this.restart(now);
  }

  restart(now: number) {
    this.round += 1;
    this.started = now;
    const game: Start = {
      seed: 11 + this.round * 7,
      mode: 'demo',
      radius: this.radius,
      headStart: 0,
      hunters: ['hunter'],
      players: [{ id: 'hunter', name: 'The Hunter' }, { id: 'fox', name: 'Silent Fox' }, { id: 'owl', name: 'Mango Owl' }],
      center: this.center,
    };
    for (const s of [this.viewer, ...this.runners]) s.begin(game, now);
    this.hunter = new HunterBot(this.viewer, 5 + this.round, 1.5);
    this.hunter.position = { x: -28, y: -22 };
    this.bots = [
      new RunnerBot(this.runners[0], { x: 14, y: 10 }, 1.7, 'walk'),
      new RunnerBot(this.runners[1], { x: -12, y: 26 }, 1.6, 'freeze', 3.5),
    ];
  }

  step(dt: number, now: number) {
    if (now - this.started > SHOWCASE_SECONDS || this.viewer.over) this.restart(now);
    for (const bot of this.bots) bot.step(dt, now);
    this.hunter.step(dt, now);
  }

  /** What the picture is showing right now, for the captions. */
  get moment(): 'walk' | 'freeze' | 'gone' {
    const [fox, owl] = this.runners;
    if (fox.hidden || owl.hidden) return 'gone';
    if (fox.hideIn !== null || owl.hideIn !== null) return 'freeze';
    return 'walk';
  }
  get coins() {
    return this.runners.reduce((sum, r) => sum + r.self.coins, 0);
  }
}
