import { describe, expect, it } from 'vitest';
import { moodFor, type Scene } from '../src/ui/score';

const base: Scene = { moving: false, hidden: false, role: 'runner', near: null, catching: 0, blink: false };

describe('soundtrack mood', () => {
  it('is slow and mysterious when you stand still, with no beat', () => {
    const m = moodFor({ ...base, hidden: true });
    expect(m.bpm).toBe(0);
    expect(m.bells).toBe(true);
    expect(m.open).toBeLessThan(0.2);
  });

  it('gets a beat when you move, and faster as danger grows', () => {
    const walk = moodFor({ ...base, moving: true });
    const near = moodFor({ ...base, moving: true, near: 20 });
    const chased = moodFor({ ...base, moving: true, near: 8 });
    expect(walk.bpm).toBeGreaterThan(0);
    expect(near.bpm).toBeGreaterThan(walk.bpm);
    expect(chased.bpm).toBeGreaterThan(near.bpm);
    expect(chased.open).toBeGreaterThan(walk.open);
  });

  it('runs fast during the Blink and when being caught', () => {
    expect(moodFor({ ...base, moving: true, blink: true }).bpm).toBe(156);
    expect(moodFor({ ...base, moving: true, catching: 0.4 }).bpm).toBe(156);
  });

  it('gives a heartbeat to a hidden runner with a hunter close, quicker when closer', () => {
    expect(moodFor({ ...base, hidden: true, near: 40 }).heart).toBe(0);
    const far = moodFor({ ...base, hidden: true, near: 18 }).heart;
    const close = moodFor({ ...base, hidden: true, near: 6 }).heart;
    expect(far).toBeGreaterThan(0);
    expect(close).toBeGreaterThan(far);
    expect(moodFor({ ...base, role: 'hunter', hidden: true, near: 6 }).heart).toBe(0);
  });

  it('is silent when you are out', () => {
    const m = moodFor({ ...base, role: 'out', moving: true });
    expect(m.bpm).toBe(0);
    expect(m.bells).toBe(false);
  });
});
