// Decides whether someone is walking, from the phone's accelerometer and GPS.
import { distance, type Point } from './rules';

const START = 1.5; // m/s^2 spread that means walking
const STOP = 0.9; // lower spread needed to count as still again (stops flicker)
const WINDOW = 4; // seconds of GPS positions compared
const DRIFT = 12; // metres inside the window that reveal a "still" phone (a vehicle, not GPS noise)

export class WalkDetector {
  private samples: { t: number; a: number }[] = [];
  private walking = false;
  private recent: { t: number; p: Point }[] = [];

  /** t in seconds, a = length of the acceleration vector including gravity. */
  addSample(t: number, a: number) {
    this.samples.push({ t, a });
    while (this.samples.length && t - this.samples[0].t > 1) this.samples.shift();
  }

  /** position is null until the game has a centre to measure from. */
  isWalking(position: Point | null, t: number, accuracy: number): boolean {
    const n = this.samples.length;
    if (n >= 5) {
      const mean = this.samples.reduce((s, x) => s + x.a, 0) / n;
      const spread = Math.sqrt(this.samples.reduce((s, x) => s + (x.a - mean) ** 2, 0) / n);
      this.walking = this.walking ? spread > STOP : spread > START;
    }
    if (this.walking || !position) {
      this.recent = [];
      return this.walking;
    }
    this.recent.push({ t, p: position });
    while (t - this.recent[0].t > WINDOW) this.recent.shift();
    return distance(this.recent[0].p, position) > Math.max(DRIFT, accuracy * 1.2);
  }
}
