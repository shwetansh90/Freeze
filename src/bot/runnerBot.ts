// A computer runner for the front-page preview: grabs the nearest coin, then freezes to vanish.
import { distance, type Point } from '../engine/rules';
import type { Session } from '../engine/session';

export class RunnerBot {
  position: Point;
  private phase: 'walk' | 'freeze';
  private timer = 0;
  private coins = 0;
  readonly session: Session;
  private speed: number;

  constructor(session: Session, position: Point, speed = 1.7, phase: 'walk' | 'freeze' = 'walk', timer = 0) {
    this.session = session;
    this.position = position;
    this.speed = speed;
    this.phase = phase;
    this.timer = timer;
  }

  step(dt: number, now?: number) {
    const s = this.session;
    this.timer += dt;
    let walking = false;
    if (s.game && s.self.role === 'runner') {
      if (this.phase === 'walk') {
        const target = [...s.coins].sort((a, b) => distance(a.at, this.position) - distance(b.at, this.position))[0];
        if (target) {
          const d = distance(target.at, this.position);
          const move = Math.min(d, this.speed * dt);
          if (d > 0.2) {
            this.position = {
              x: this.position.x + ((target.at.x - this.position.x) / d) * move,
              y: this.position.y + ((target.at.y - this.position.y) / d) * move,
            };
            walking = true;
          }
        }
        // After a coin, or a long walk, stop and let the hunter lose you.
        if (s.self.coins > this.coins || this.timer > 9) {
          this.coins = s.self.coins;
          this.phase = 'freeze';
          this.timer = 0;
        }
      } else if (this.timer > 5.5) {
        this.phase = 'walk';
        this.timer = 0;
      }
    }
    s.tick({ position: this.position, accuracy: 3, walking }, now);
    s.drain();
  }
}
