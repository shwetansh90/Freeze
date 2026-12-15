// Where the player is and whether they are walking: from the phone, or from the keyboard
// and on-screen stick in the desk demo.
import { WalkDetector } from '../engine/motion';
import type { Input } from '../engine/session';
import type { Point } from '../engine/rules';

export type LatLng = { lat: number; lng: number };

const M_PER_DEG = 111_320;

export const toMetres = (c: LatLng, p: LatLng): Point => ({
  x: (p.lng - c.lng) * M_PER_DEG * Math.cos((c.lat * Math.PI) / 180),
  y: (p.lat - c.lat) * M_PER_DEG,
});

export const toLatLng = (c: LatLng, p: Point): LatLng => ({
  lat: c.lat + p.y / M_PER_DEG,
  lng: c.lng + p.x / (M_PER_DEG * Math.cos((c.lat * Math.PI) / 180)),
});

export interface Sensors {
  read(dt: number, center?: LatLng): Input;
  stop(): void;
}

/** Keyboard and stick movement. x is east, y is north. */
export class SimSensors implements Sensors {
  stick: Point = { x: 0, y: 0 };
  private keys = new Set<string>();
  private position: Point = { x: 0, y: -20 };
  private down = (e: KeyboardEvent) => {
    if (e.key.startsWith('Arrow')) e.preventDefault();
    this.keys.add(e.key.toLowerCase());
  };
  private up = (e: KeyboardEvent) => this.keys.delete(e.key.toLowerCase());
  private clear = () => this.keys.clear();

  constructor(private speed = 3.6) {
    window.addEventListener('keydown', this.down);
    window.addEventListener('keyup', this.up);
    window.addEventListener('blur', this.clear);
  }

  read(dt: number): Input {
    const has = (...k: string[]) => k.some((x) => this.keys.has(x));
    let x = this.stick.x + (has('arrowright', 'd') ? 1 : 0) - (has('arrowleft', 'a') ? 1 : 0);
    let y = this.stick.y + (has('arrowup', 'w') ? 1 : 0) - (has('arrowdown', 's') ? 1 : 0);
    const length = Math.hypot(x, y);
    if (length > 1) [x, y] = [x / length, y / length];
    const walking = length > 0.15;
    if (walking) {
      this.position = { x: this.position.x + x * this.speed * dt, y: this.position.y + y * this.speed * dt };
    }
    return { position: this.position, accuracy: 3, walking };
  }

  stop() {
    window.removeEventListener('keydown', this.down);
    window.removeEventListener('keyup', this.up);
    window.removeEventListener('blur', this.clear);
  }
}

export class PhoneSensors implements Sensors {
  here: LatLng | null = null;
  accuracy = 999;
  private watch = 0;
  private detector = new WalkDetector();
  private walking = false;
  private motion = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity;
    if (a?.x != null && a.y != null && a.z != null) {
      this.detector.addSample(performance.now() / 1000, Math.hypot(a.x, a.y, a.z));
    }
  };

  /** Must be called from a tap: iPhones only ask for motion permission then. */
  static async create(): Promise<PhoneSensors> {
    const Motion = window.DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
    if (!Motion) throw new Error('This device has no motion sensor. Try the desk demo.');
    if (Motion.requestPermission && (await Motion.requestPermission()) !== 'granted') {
      throw new Error('Motion access is needed to tell when you stop.');
    }
    const sensors = new PhoneSensors();
    window.addEventListener('devicemotion', sensors.motion);
    await new Promise<void>((resolve, reject) => {
      sensors.watch = navigator.geolocation.watchPosition(
        (p) => {
          const next = { lat: p.coords.latitude, lng: p.coords.longitude };
          sensors.here = sensors.settle(next);
          sensors.accuracy = p.coords.accuracy;
          resolve();
        },
        () => reject(new Error('Location access is needed to play outside.')),
        { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 },
      );
    }).catch((error) => {
      sensors.stop();
      throw error;
    });
    return sensors;
  }

  /** Steadies the dot: follow quickly while walking, barely move while standing. */
  private settle(next: LatLng): LatLng {
    const was = this.here;
    if (!was) return next;
    const jump = toMetres(was, next);
    const weight = Math.hypot(jump.x, jump.y) > 25 ? 1 : this.walking ? 0.7 : 0.25;
    return { lat: was.lat + (next.lat - was.lat) * weight, lng: was.lng + (next.lng - was.lng) * weight };
  }

  read(_dt: number, center?: LatLng): Input {
    const position = center && this.here ? toMetres(center, this.here) : null;
    this.walking = this.detector.isWalking(position, performance.now() / 1000, this.accuracy);
    return { position: position ?? { x: 0, y: 0 }, accuracy: this.accuracy, walking: this.walking };
  }

  stop() {
    window.removeEventListener('devicemotion', this.motion);
    navigator.geolocation.clearWatch(this.watch);
  }
}

export async function keepAwake(): Promise<() => void> {
  try {
    let lock = await navigator.wakeLock.request('screen');
    const again = async () => {
      if (document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen');
    };
    document.addEventListener('visibilitychange', again);
    return () => {
      document.removeEventListener('visibilitychange', again);
      void lock.release();
    };
  } catch {
    return () => {};
  }
}
