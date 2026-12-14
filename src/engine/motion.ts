// Decides whether someone is walking, from the phone's accelerometer and GPS.
import { distance, type Point } from './rules';

const START = 1.2; // m/s^2 spread that means walking
const STOP = 0.6; // lower spread needed to count as still again (stops flicker)
const DRIFT = 8; // metres of GPS movement that reveal a "still" phone

export class WalkDetector {
  private samples: { t: number; a: number }[] = [];
  private walking = false;
  private anchor: Point | null = null;

  /** t in seconds, a = length of the acceleration vector including gravity. */
  addSample(t: number, a: number) {
    this.samples.push({ t, a });
    while (this.samples.length && t - this.samples[0].t > 1) this.samples.shift();
  }

  isWalking(position: Point): boolean {
    const n = this.samples.length;
    if (n >= 5) {
      const mean = this.samples.reduce((s, x) => s + x.a, 0) / n;
      const spread = Math.sqrt(this.samples.reduce((s, x) => s + (x.a - mean) ** 2, 0) / n);
      this.walking = this.walking ? spread > STOP : spread > START;
    }
    if (this.walking) {
      this.anchor = null;
      return true;
    }
    this.anchor ??= position;
    return distance(this.anchor, position) > DRIFT;
  }
}
