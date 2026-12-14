// Computer hunter. It only knows what a human hunter would: dots it is allowed to see.
import { distance, random, type Point } from '../engine/rules';
import type { Session } from '../engine/session';

export class HunterBot {
  position: Point;
  private target: Point;
  private next: () => number;
  readonly session: Session;
  private speed: number;

  constructor(session: Session, seed: number, speed = 2.4) {
    this.session = session;
    this.speed = speed;
    this.next = random(seed);
    this.position = { x: 0, y: 0 };
    this.target = this.wander(40);
  }

  private wander(radius: number): Point {
    const angle = this.next() * Math.PI * 2;
    const far = Math.sqrt(this.next()) * radius * 0.85;
    return { x: Math.cos(angle) * far, y: Math.sin(angle) * far };
  }

  step(dt: number, now?: number) {
    const s = this.session;
    const radius = s.game?.radius ?? 60;
    const prey = s.visible
      .filter((p) => p.role === 'runner')
      .sort((a, b) => distance(a.seen!, this.position) - distance(b.seen!, this.position))[0];
    if (prey) this.target = prey.seen!;
    else if (distance(this.position, this.target) < 3) this.target = this.wander(radius);

    let walking = false;
    if (s.game && s.headStartLeft <= 0) {
      const d = distance(this.position, this.target);
      const move = Math.min(d, this.speed * dt);
      if (d > 0.5) {
        this.position = {
          x: this.position.x + ((this.target.x - this.position.x) / d) * move,
          y: this.position.y + ((this.target.y - this.position.y) / d) * move,
        };
        walking = true;
      }
    }
    s.tick({ position: this.position, accuracy: 3, walking }, now);
    s.drain();
  }
}
