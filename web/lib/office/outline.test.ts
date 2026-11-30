import { describe, expect, it } from 'vitest';
import { bbox, polygonArea, type Pt } from './geometry';
import {
  insertCorner, lShape, nearestEdge, outlineProblem, rectangle, removeCorner, rotatePoly,
  scaleFromTwoPoints, selfIntersects, toMetres, toPx,
} from './outline';

const size = (p: Pt[]) => { const b = bbox(p); return [b.x1 - b.x0, b.y1 - b.y0]; };
const square: Pt[] = [[0, 0], [10, 0], [10, 10], [0, 10]];

describe('presets', () => {
  it('makes a 20 x 30 m rectangle centred where it is placed', () => {
    const r = rectangle(20, 30, 0, [100, 50]);
    expect(polygonArea(r)).toBeCloseTo(600, 9);
    expect(size(r)).toEqual([20, 30]);
    const b = bbox(r);
    expect([(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]).toEqual([100, 50]);
  });

  it('keeps the area when rotated', () => {
    expect(polygonArea(rectangle(20, 30, 30, [0, 0]))).toBeCloseTo(600, 6);
  });

  it('makes an L of the right area', () => {
    const l = lShape(20, 30, 8, 10, 0, [0, 0]);
    expect(polygonArea(l)).toBeCloseTo(20 * 10 + 8 * 20, 9);
    expect(size(l)).toEqual([20, 30]);
    expect(selfIntersects(l)).toBe(false);
  });

  it('rotates about a point', () => {
    const p = rotatePoly([[10, 0]], 90, [0, 0])[0];
    expect(p[0]).toBeCloseTo(0, 9);
    expect(p[1]).toBeCloseTo(10, 9);
  });
});

describe('units', () => {
  it('converts metres to site pixels and back', () => {
    const px = toPx(rectangle(20, 30, 0, [0, 0]), 0.1);
    expect(size(px)[0]).toBeCloseTo(200, 9);
    expect(size(px)[1]).toBeCloseTo(300, 9);
    expect(toMetres(px, 0.1)[0][0]).toBeCloseTo(-10, 9);
  });

  it('reads a scale from two points and a distance', () => {
    expect(scaleFromTwoPoints([0, 0], [300, 400], 50)).toBeCloseTo(0.1, 12);
    expect(() => scaleFromTwoPoints([5, 5], [5, 5], 10)).toThrow();
  });
});

describe('outline checks', () => {
  it('spots a self-crossing outline', () => {
    expect(selfIntersects([[0, 0], [10, 10], [10, 0], [0, 10]])).toBe(true);
    expect(selfIntersects(square)).toBe(false);
  });

  it('says what is wrong with an outline', () => {
    expect(outlineProblem([[0, 0], [1, 1]])).toBe('Draw at least three corners.');
    expect(outlineProblem([[0, 0], [10, 10], [10, 0], [0, 10]])).toBe('The outline crosses itself.');
    expect(outlineProblem([[0, 0], [5, 5], [10, 10]])).toBe('The outline has no area.');
    expect(outlineProblem(square)).toBeNull();
  });
});

describe('editing corners', () => {
  it('inserts a corner on an edge', () => {
    expect(insertCorner(square, 0, [5, 0])).toEqual([[0, 0], [5, 0], [10, 0], [10, 10], [0, 10]]);
  });

  it('never removes a triangle corner', () => {
    const tri: Pt[] = [[0, 0], [10, 0], [0, 10]];
    expect(removeCorner(tri, 1)).toEqual(tri);
    expect(removeCorner(square, 1)).toEqual([[0, 0], [10, 10], [0, 10]]);
  });

  it('finds the nearest edge, including the closing one', () => {
    expect(nearestEdge(square, [5, 1])).toEqual({ index: 0, dist: 1 });
    expect(nearestEdge(square, [1, 5]).index).toBe(3);
  });
});

describe('outlineProblem rejects points that are not plain numbers (review fix)', () => {
  it('refuses NaN, Infinity and malformed corners', () => {
    expect(outlineProblem([[0, 0], [NaN, 5], [5, 5]])).not.toBeNull();
    expect(outlineProblem([[0, 0], [Infinity, 5], [5, 5]])).not.toBeNull();
    expect(outlineProblem([[0, 0], [1] as unknown as [number, number], [5, 5]])).not.toBeNull();
    expect(outlineProblem([[0, 0], ['3', 4] as unknown as [number, number], [5, 5]])).not.toBeNull();
  });
  it('still accepts a normal outline', () => expect(outlineProblem([[0, 0], [10, 0], [10, 8]])).toBeNull());
});

describe('toPx with different scales across and down (a stretched floor plan)', () => {
  it('divides x by the x scale and y by the y scale', () => expect(toPx([[3, 4]], 0.5, 2)).toEqual([[6, 2]]));
  it('uses one scale for both when only one is given', () => expect(toPx([[3, 4]], 0.5)).toEqual([[6, 8]]));
});
