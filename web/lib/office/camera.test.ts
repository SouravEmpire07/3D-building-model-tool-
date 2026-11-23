import { describe, expect, it } from 'vitest';
import { easeInOutCubic, fitCamera, nearestAngle } from './camera';

describe('camera', () => {
  it('nearestAngle takes the short way from 6.2 rad', () => {
    expect(nearestAngle(0, 6.2)).toBeCloseTo(2 * Math.PI, 6);
  });

  it('eases in and out', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    expect(easeInOutCubic(1)).toBe(1);
  });

  it('fits a square into the padded viewport', () => {
    const pts: [number, number, number][] = [[0, 0, 0], [10, 0, 0], [10, 10, 0], [0, 10, 0]];
    const f = fitCamera(pts, Math.PI / 2, 0, { w: 1000, h: 500 }, 0.5);
    expect(f.zoom).toBeCloseTo(25, 9);
    expect(f.tx).toBeCloseTo(5, 9);
    expect(f.ty).toBeCloseTo(5, 9);
  });
});
