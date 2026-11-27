import { describe, expect, it } from 'vitest';
import type { Pt } from './geometry';
import { glassAlpha, SHADOW_K, SUN, shadowPolygons, wallColor, wallFill, wallLight, windowAlpha, windowBand } from './facade';

// The CCW edge a→b whose outward normal (dy, -dx) points along `n`.
const edgeFacing = (n: Pt): [Pt, Pt] => [[0, 0], [-n[1] * 10, n[0] * 10]];

describe('wallLight', () => {
  it('is 1 for a wall facing the sun squarely', () => {
    const [a, b] = edgeFacing(SUN);
    expect(wallLight(a, b)).toBeCloseTo(1, 9);
  });
  it('is 0 for a wall facing away from the sun', () => {
    const [a, b] = edgeFacing([-SUN[0], -SUN[1]]);
    expect(wallLight(a, b)).toBe(0);
  });
  it('is half for a wall side-on to the sun (ambient light, so shaded walls still differ)', () => {
    const [a, b] = edgeFacing([-SUN[1], SUN[0]]);
    expect(wallLight(a, b)).toBeCloseTo(0.5, 9);
  });
  it('separates the two visible walls of a box even with the camera on the shaded side', () => {
    const [a1, b1] = edgeFacing([1, 0]);
    const [a2, b2] = edgeFacing([0, -1]);
    expect(Math.abs(wallLight(a1, b1) - wallLight(a2, b2))).toBeGreaterThan(0.09);
  });
});

describe('wallColor', () => {
  it('gives different valid hex tones for shaded and lit walls', () => {
    expect(wallColor(0)).toMatch(/^#[0-9a-f]{6}$/);
    expect(wallColor(1)).toMatch(/^#[0-9a-f]{6}$/);
    expect(wallColor(0)).not.toBe(wallColor(1));
  });
});

describe('windowBand', () => {
  it('sits inside the floor, below the slab line', () => {
    const { lo, hi } = windowBand(0, 4);
    expect(lo).toBeGreaterThan(0);
    expect(hi).toBeGreaterThan(lo);
    expect(hi).toBeLessThan(4);
  });
});

describe('windowAlpha', () => {
  it('hides windows on small floors and shows them on large ones, fading between', () => {
    expect(windowAlpha(5)).toBe(0);
    expect(windowAlpha(9)).toBe(1);
    expect(windowAlpha(7.5)).toBeCloseTo(0.5, 9);
  });
});

describe('shadowPolygons', () => {
  const square: Pt[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
  it('is the footprint, the footprint pushed away from the sun, and one quad per edge', () => {
    const polys = shadowPolygons(square, 20);
    expect(polys).toHaveLength(2 + 4);
    const moved = polys[1];
    expect(moved[0][0]).toBeCloseTo(-SUN[0] * 20 * SHADOW_K, 9);
    expect(moved[0][1]).toBeCloseTo(-SUN[1] * 20 * SHADOW_K, 9);
  });
  it('grows the shadow with the height', () => {
    const tall = shadowPolygons(square, 40)[1][0];
    const low = shadowPolygons(square, 20)[1][0];
    expect(Math.hypot(tall[0], tall[1])).toBeCloseTo(2 * Math.hypot(low[0], low[1]), 9);
  });
  it('winds every piece the same way, so one path fills their union without holes', () => {
    const area = (p: Pt[]) => p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y; }, 0);
    const l: Pt[] = [[0, 0], [20, 0], [20, 8], [8, 8], [8, 20], [0, 20]];
    for (const ring of [square, l]) {
      const signs = shadowPolygons(ring, 15).map((p) => Math.sign(area(p))).filter((s) => s !== 0);
      expect(new Set(signs).size).toBe(1);
    }
  });
  it('handles an L-shaped footprint (6 corners)', () => {
    const l: Pt[] = [[0, 0], [20, 0], [20, 8], [8, 8], [8, 20], [0, 20]];
    expect(shadowPolygons(l, 10)).toHaveLength(2 + 6);
  });
});

describe('wallFill', () => {
  it('uses the sunlit facade tone when the floor has no colour of its own', () =>
    expect(wallFill(0.7, null)).toBe(wallColor(0.7)));
  it('keeps a status or selection colour exactly, whatever the light', () => {
    for (const light of [0, 0.5, 1]) expect(wallFill(light, '#22c55e')).toBe('#22c55e');
  });
});

describe('glassAlpha', () => {
  it('follows the level of detail on an ordinary floor', () => expect(glassAlpha(9, false)).toBe(1));
  it('draws no glass over a coloured (tinted or highlighted) floor', () => expect(glassAlpha(20, true)).toBe(0));
});
