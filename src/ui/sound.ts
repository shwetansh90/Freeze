// Short synthesised cues, so the game needs no audio files.
import type { GameEvent } from '../engine/session';

let audio: AudioContext | undefined;

/** Call from a tap so browsers allow sound. */
export function unlockSound() {
  audio ??= new AudioContext();
  void audio.resume();
}

const TUNES: Record<GameEvent, number[]> = {
  coin: [880, 1320],
  hidden: [520, 390],
  seen: [300],
  caught: [330, 220, 150],
  blink: [180, 180, 720],
  near: [240, 240],
  over: [440, 550, 660, 880],
};

export function play(event: GameEvent) {
  if (!audio) return;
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
