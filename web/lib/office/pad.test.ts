import { describe, expect, it } from 'vitest';
import { fitView, panBy, toScreen, toSite, zoomAt } from './pad';

describe('pad view', () => {
  it('fits the whole site with a 5% margin', () => {
    const v = fitView(1000, 500, 1100, 550);
    expect(v.scale).toBeCloseTo(1100 / 1050, 9);
    expect([v.cx, v.cy]).toEqual([500, 250]);
  });

  it('round-trips between screen and site', () => {
    const v = { cx: 300, cy: 200, scale: 2.5 };
    const s = toScreen(v, 800, 600, [123, 456]);
    const p = toSite(v, 800, 600, s[0], s[1]);
    expect(p[0]).toBeCloseTo(123, 9);
    expect(p[1]).toBeCloseTo(456, 9);
  });

  it('zooms about a point that stays put on screen', () => {
    const v = { cx: 500, cy: 250, scale: 1 };
    const before = toScreen(v, 1000, 600, [700, 100]);
    const z = zoomAt(v, 2, [700, 100], { min: 0.1, max: 10 });
    expect(z.scale).toBe(2);
    const after = toScreen(z, 1000, 600, [700, 100]);
    expect(after[0]).toBeCloseTo(before[0], 9);
    expect(after[1]).toBeCloseTo(before[1], 9);
  });

  it('clamps zoom to its limits', () => {
    expect(zoomAt({ cx: 0, cy: 0, scale: 1 }, 100, [0, 0], { min: 0.1, max: 10 }).scale).toBe(10);
  });

  it('pans by screen pixels', () => {
    expect(panBy({ cx: 100, cy: 100, scale: 2 }, 20, -10)).toEqual({ cx: 90, cy: 105, scale: 2 });
  });
});
