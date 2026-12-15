import { describe, expect, it } from 'vitest';
import { Showcase } from '../src/bot/showcase';

describe('front-page showcase', () => {
  it('shows a runner moving, then vanishing, and coins being taken', () => {
    const t0 = 1_000;
    const show = new Showcase({ lat: 28.9839, lng: 77.0906 }, 50, t0);
    const seen = { visibleRunner: false, hidden: false, moments: new Set<string>() };
    let coins = 0;
    for (let t = 0; t < 70; t += 0.1) {
      show.step(0.1, t0 + t);
      if (show.viewer.visible.some((p) => p.role === 'runner')) seen.visibleRunner = true;
      if (show.runners.some((r) => r.hidden)) seen.hidden = true;
      seen.moments.add(show.moment);
      coins = Math.max(coins, show.coins);
    }
    expect(seen.visibleRunner).toBe(true);
    expect(seen.hidden).toBe(true);
    expect(coins).toBeGreaterThan(0);
    expect(seen.moments).toEqual(new Set(['walk', 'freeze', 'gone']));
  });

  it('starts over after its time is up', () => {
    const t0 = 5_000;
    const show = new Showcase({ lat: 28.9839, lng: 77.0906 }, 50, t0);
    for (let t = 0; t < 80; t += 0.1) show.step(0.1, t0 + t);
    expect(show.viewer.elapsed).toBeLessThan(75);
  });
});
