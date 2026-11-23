import { describe, expect, it } from 'vitest';
import { bbox, centroid, ensureCCW, isCCW, polygonArea, splitPolygonX, type Pt } from './geometry';

const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const L: Pt[] = [[0, 0], [20, 0], [20, 10], [10, 10], [10, 20], [0, 20]];

describe('geometry', () => {
  it('measures polygon area', () => {
    expect(polygonArea(rect(0, 0, 10, 5))).toBe(50);
  });

  it('tells winding with the reference rule', () => {
    const sq = rect(0, 0, 10, 10);
    expect(isCCW(sq)).toBe(true);
    expect(isCCW([...sq].reverse())).toBe(false);
    expect(isCCW(ensureCCW([...sq].reverse()))).toBe(true);
    expect(isCCW(ensureCCW(sq))).toBe(true);
  });

  it('finds the area centroid', () => {
    expect(centroid(rect(0, 0, 10, 10))).toEqual([5, 5]);
    const c = centroid(L);
    expect(c[0]).toBeCloseTo(8.333, 3);
    expect(c[1]).toBeCloseTo(8.333, 3);
  });

  it('splits a rectangle into halves', () => {
    const parts = splitPolygonX(rect(0, 0, 100, 50), [0.5]);
    expect(parts).toHaveLength(2);
    expect(polygonArea(parts[0])).toBeCloseTo(2500, 9);
    expect(polygonArea(parts[1])).toBeCloseTo(2500, 9);
    expect([bbox(parts[0]).x0, bbox(parts[0]).x1]).toEqual([0, 50]);
    expect([bbox(parts[1]).x0, bbox(parts[1]).x1]).toEqual([50, 100]);
  });

  it('keeps the total area when splitting a concave outline', () => {
    const parts = splitPolygonX(L, [0.25, 0.75]);
    const total = parts.reduce((s, p) => s + polygonArea(p), 0);
    expect(total).toBeCloseTo(300, 6);
  });
});
