// Short synthesised cues, so the game needs no audio files. Android phones also vibrate.
import type { GameEvent } from '../engine/session';

let audio: AudioContext | undefined;
let muted = localStorage.getItem('blink:muted') === '1';

export const isMuted = () => muted;
export function toggleMuted() {
  muted = !muted;
  localStorage.setItem('blink:muted', muted ? '1' : '0');
  return muted;
}

export const context = () => audio;

/** Call from a tap so browsers allow sound. */
export function unlockSound() {
  audio ??= new AudioContext();
  void audio.resume();
}

const TUNES: Record<GameEvent, number[]> = {
  coin: [880, 1320],
  mega: [660, 990, 1320, 1760],
  hidden: [520, 390],
  seen: [300],
  caught: [330, 220, 150],
  blink: [180, 180, 720],
  near: [240, 240],
  over: [440, 550, 660, 880],
  zone: [260, 190],
};
const BUZZ: Partial<Record<GameEvent, number | number[]>> = { caught: [200, 80, 200], near: [60, 60, 60], blink: 150, hidden: 30, mega: [30, 40, 30], zone: [90, 50, 90] };

/** A short click for each name the wheel passes. */
export function tickSound() {
  if (!audio || muted) return;
  const at = audio.currentTime;
  const tone = audio.createOscillator();
  const volume = audio.createGain();
  tone.type = 'square';
  tone.frequency.value = 900;
  volume.gain.setValueAtTime(0.05, at);
  volume.gain.exponentialRampToValueAtTime(0.001, at + 0.04);
  tone.connect(volume).connect(audio.destination);
  tone.start(at);
  tone.stop(at + 0.05);
  navigator.vibrate?.(8);
}

export function play(event: GameEvent) {
  const buzz = BUZZ[event];
  if (buzz) navigator.vibrate?.(buzz);
  if (!audio || muted) return;
  TUNES[event].forEach((frequency, i) => {
    const at = audio!.currentTime + i * 0.11;
    const tone = audio!.createOscillator();
    const volume = audio!.createGain();
    tone.type = 'triangle';
    tone.frequency.value = frequency;
    volume.gain.setValueAtTime(0.12, at);
    volume.gain.exponentialRampToValueAtTime(0.001, at + 0.1);
    tone.connect(volume).connect(audio!.destination);
    tone.start(at);
    tone.stop(at + 0.11);
  });
}
