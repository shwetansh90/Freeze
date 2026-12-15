// The soundtrack. Built from synthesis, so there are no audio files.
// Still or hidden: a slow, low drone with far-off bells. Moving: a pulse and a quick arpeggio.
// Chased or in the Blink: faster, brighter and tighter. Hidden with a hunter close: a heartbeat.

export type Mood = { bpm: number; open: number; bells: boolean; heart: number };

export type Scene = {
  moving: boolean;
  hidden: boolean;
  role: 'runner' | 'hunter' | 'out';
  near: number | null; // metres to the closest hunter
  catching: number; // 0 to 1
  blink: boolean;
  /** Outside the closing zone and losing health. */
  burning?: boolean;
};

/** What the music should do for what is happening. A pure function, so it can be tested. */
export function moodFor(s: Scene): Mood {
  if (s.role === 'out') return { bpm: 0, open: 0.05, bells: false, heart: 0 };
  if (s.burning) return { bpm: 156, open: 1, bells: false, heart: 0 };
  const close = s.near !== null && s.near < 12;
  const tense = s.near !== null && s.near < 25;
  if (s.moving) {
    const chased = s.catching > 0 || close || (s.blink && s.role === 'runner');
    if (chased) return { bpm: 156, open: 1, bells: false, heart: 0 };
    if (tense) return { bpm: 132, open: 0.7, bells: false, heart: 0 };
    return { bpm: 112, open: 0.45, bells: false, heart: 0 };
  }
  // Standing still: slow and strange. A runner who is hidden with a hunter nearby hears a heartbeat.
  const heart = s.role === 'runner' && s.hidden && s.near !== null && s.near < 20 ? (s.near < 10 ? 84 : 66) : 0;
  return { bpm: 0, open: 0.1, bells: true, heart };
}

const A = 55; // low A
const ARP = [2, 2.4, 3, 3.6, 3, 2.4, 3, 4.8].map((r) => A * r); // A minor, a little restless
const BELLS = [440, 466.2, 523.3, 587.3, 659.3, 698.5, 880].map((f) => f); // dark, Phrygian-flavoured

export class Score {
  private master: GainNode;
  private drone: BiquadFilterNode;
  private echo: DelayNode;
  private oscillators: OscillatorNode[] = [];
  private noise: AudioBuffer;
  private nextStep = 0;
  private step = 0;
  private nextBell = 0;
  private nextHeart = 0;
  private timer = 0;
  private mood: Mood = moodFor({ moving: false, hidden: false, role: 'runner', near: null, catching: 0, blink: false });
  private level = 0.5;

  constructor(private ctx: BaseAudioContext, private random: () => number = Math.random, destination: AudioNode = ctx.destination) {
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(destination);

    this.drone = ctx.createBiquadFilter();
    this.drone.type = 'lowpass';
    this.drone.frequency.value = 260;
    this.drone.Q.value = 4;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.2;
    this.drone.connect(droneGain).connect(this.master);

    // Three low voices, slightly out of tune with each other, and a minor third far above.
    for (const [freq, type, cents, gain] of [
      [A, 'sawtooth', 0, 0.5],
      [A, 'sawtooth', 9, 0.5],
      [A * 1.5, 'sine', -5, 0.6],
      [A * 2.4, 'sine', 4, 0.25],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = cents;
      const g = ctx.createGain();
      g.gain.value = gain;
      o.connect(g).connect(this.drone);
      o.start();
      this.oscillators.push(o);
    }
    // A slow breath over the drone's filter.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const depth = ctx.createGain();
    depth.gain.value = 110;
    lfo.connect(depth).connect(this.drone.frequency);
    lfo.start();
    this.oscillators.push(lfo);

    // An echo for the bells.
    this.echo = ctx.createDelay(1);
    this.echo.delayTime.value = 0.42;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.5;
    const tone = ctx.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = 1800;
    this.echo.connect(tone).connect(feedback).connect(this.echo);
    const wet = ctx.createGain();
    wet.gain.value = 0.7;
    this.echo.connect(wet).connect(this.master);

    // One second of noise for ticks.
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1;
  }

  setMood(mood: Mood) {
    this.mood = mood;
  }
  setLevel(level: number, now: number) {
    this.level = level;
    this.master.gain.setTargetAtTime(level, now, 0.4);
  }

  /** Real time: schedules a little ahead, again and again. */
  start(getMood: () => Mood, muted: () => boolean) {
    const tick = () => {
      const now = this.ctx.currentTime;
      this.setMood(getMood());
      this.setLevel(muted() ? 0 : 0.5, now);
      this.schedule(now, now + 0.35);
    };
    tick();
    this.timer = window.setInterval(tick, 100);
  }

  stop() {
    window.clearInterval(this.timer);
    const now = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(0, now, 0.15);
    for (const o of this.oscillators) o.stop(now + 1);
  }

  /** Plays everything that falls between `now` and `until`. */
  schedule(now: number, until: number) {
    const m = this.mood;
    this.drone.frequency.setTargetAtTime(220 + m.open * 1500, now, 0.6);

    if (m.bpm > 0) {
      const len = 60 / m.bpm / 4; // a sixteenth
      if (this.nextStep < now) this.nextStep = now + 0.02;
      while (this.nextStep < until) {
        const t = this.nextStep;
        if (this.step % 4 === 0) this.thump(t, 0.55);
        this.arp(t, ARP[this.step % ARP.length], 0.05 + m.open * 0.05);
        if (m.open > 0.9 && this.step % 4 === 2) this.tick(t, 0.07);
        this.step++;
        this.nextStep += len;
      }
    } else {
      this.nextStep = 0;
    }

    if (m.bells) {
      if (this.nextBell < now) this.nextBell = now + 0.5 + this.random() * 1.5;
      while (this.nextBell < until) {
        this.bell(this.nextBell, BELLS[Math.floor(this.random() * BELLS.length)] * (this.random() < 0.3 ? 0.5 : 1));
        this.nextBell += 2.4 + this.random() * 3.6; // slow and uneven
      }
    }

    if (m.heart > 0) {
      const period = 60 / m.heart;
      if (this.nextHeart < now) this.nextHeart = now + 0.05;
      while (this.nextHeart < until) {
        this.thump(this.nextHeart, 0.7); // lub
        this.thump(this.nextHeart + 0.2, 0.45); // dub
        this.nextHeart += period;
      }
    } else {
      this.nextHeart = 0;
    }
  }

  private envelope(t: number, peak: number, length: number, target: AudioNode = this.master) {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    g.connect(target);
    return g;
  }

  private thump(t: number, peak: number) {
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(95, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.16);
    o.connect(this.envelope(t, peak, 0.22));
    o.start(t);
    o.stop(t + 0.25);
  }

  private arp(t: number, freq: number, peak: number) {
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.value = freq;
    o.connect(this.envelope(t, peak, 0.11));
    o.start(t);
    o.stop(t + 0.13);
  }

  private tick(t: number, peak: number) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const hi = this.ctx.createBiquadFilter();
    hi.type = 'highpass';
    hi.frequency.value = 6000;
    src.connect(hi).connect(this.envelope(t, peak, 0.04));
    src.start(t);
    src.stop(t + 0.05);
  }

  private bell(t: number, freq: number) {
    for (const [ratio, peak, length] of [[1, 0.16, 2.6], [2.76, 0.05, 1.2], [5.4, 0.02, 0.6]] as const) {
      const o = this.ctx.createOscillator();
      o.frequency.value = freq * ratio;
      const g = this.envelope(t, peak, length);
      o.connect(g);
      g.connect(this.echo);
      o.start(t);
      o.stop(t + length + 0.1);
    }
  }
}
