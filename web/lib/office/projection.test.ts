import { describe, expect, it } from 'vitest';
import { project, toScreen, type Camera } from './projection';

const cam = (over: Partial<Camera> = {}): Camera => ({ yaw: 0, elev: Math.PI / 2, zoom: 1, tx: 0, ty: 0, ...over });

describe('projection', () => {
  it('looks straight down at 90° elevation', () => {
    const [x, y] = project(cam(), 3, 4, 9);
    expect(x).toBeCloseTo(3, 9);
    expect(y).toBeCloseTo(4, 9);
  });

  it('shows height as screen-up at 0° elevation', () => {
    const [x, y] = project(cam({ elev: 0 }), 3, 4, 9);
    expect(x).toBeCloseTo(3, 9);
    expect(y).toBeCloseTo(-9, 9);
  });

  it('turns with yaw', () => {
    const [x, y] = project(cam({ yaw: Math.PI / 2 }), 1, 0, 0);
    expect(x).toBeCloseTo(0, 9);
    expect(y).toBeCloseTo(1, 9);
  });

  it('maps the camera target to the viewport centre', () => {
    expect(toScreen(cam({ tx: 5, ty: 5, zoom: 2 }), [5, 5], { w: 100, h: 50 })).toEqual([50, 25]);
  });
});
