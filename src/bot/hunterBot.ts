// Computer hunter. It only knows what a human hunter would: dots it is allowed to see.
import { distance, random, type Point } from '../engine/rules';
import type { Session } from '../engine/session';

export class HunterBot {
  position: Point;
  private target: Point;
  private next: () => number;
  readonly session: Session;
  private speed: number;
  private searching = 0;
  private lastSeen: Point | null = null;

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

  /** A spot 13 to 22 m away: outside the catch radius of the point itself. */
  private near(point: Point): Point {
    const angle = this.next() * Math.PI * 2;
    const far = 13 + this.next() * 9;
    return { x: point.x + Math.cos(angle) * far, y: point.y + Math.sin(angle) * far };
  }

  step(dt: number, now?: number) {
    const s = this.session;
    const radius = s.zoneRadius;
    const prey = s.visible
      .filter((p) => p.role === 'runner')
      .sort((a, b) => distance(a.seen!, this.position) - distance(b.seen!, this.position))[0];
    if (prey) {
      this.target = this.lastSeen = prey.seen!;
      this.searching = 3;
    } else if (this.lastSeen) {
      // Lost them. Like a person, the bot only roughly remembers the spot, so freezing works.
      this.target = this.near(this.lastSeen);
      this.lastSeen = null;
    } else if (distance(this.position, this.target) < 3) {
      if (this.searching > 0) {
        this.searching -= 1;
        this.target = this.near(this.target);
      } else this.target = this.wander(radius);
    }
    // Stay inside the closing zone, like a sensible player.
    const edge = Math.hypot(this.target.x, this.target.y);
    if (edge > radius * 0.85) {
      this.target = { x: (this.target.x / edge) * radius * 0.85, y: (this.target.y / edge) * radius * 0.85 };
    }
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
