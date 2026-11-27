import { describe, expect, it } from 'vitest';
import { followPivot, groundUnderCentre, project, toScreen, zoomAt, type Camera } from './projection';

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

describe('zoomAt (zoom toward the pointer)', () => {
  const cam: Camera = { yaw: 0.4, elev: 0.9, zoom: 2, tx: 15, ty: -8 };
  const vp = { w: 800, h: 600 };
  // The projected point sitting under screen (sx, sy).
  const under = (c: Camera, sx: number, sy: number) => [(sx - vp.w / 2) / c.zoom + c.tx, (sy - vp.h / 2) / c.zoom + c.ty];

  it('keeps the point under the pointer in place when zooming in and out', () => {
    for (const z of [4, 1]) {
      const before = under(cam, 120, 470);
      const after = zoomAt(cam, vp, 120, 470, z);
      expect(after.zoom).toBe(z);
      const p = under(after, 120, 470);
      expect(p[0]).toBeCloseTo(before[0], 9);
      expect(p[1]).toBeCloseTo(before[1], 9);
    }
  });
  it('zooms about the centre without moving when the pointer is at the centre', () => {
    const after = zoomAt(cam, vp, 400, 300, 5);
    expect(after.tx).toBeCloseTo(15, 9);
    expect(after.ty).toBeCloseTo(-8, 9);
  });
  it('changes nothing when the zoom does not change (e.g. clamped at a limit)', () =>
    expect(zoomAt(cam, vp, 120, 470, 2)).toEqual(cam));
});

describe('orbit pivot (look around after zooming in)', () => {
  const cam: Camera = { yaw: 0.4, elev: 0.9, zoom: 3, tx: 37, ty: -21 };
  it('finds the ground point that sits at the screen centre', () => {
    const [x, y] = groundUnderCentre(cam);
    const p = project(cam, x, y, 0);
    expect(p[0]).toBeCloseTo(cam.tx, 9);
    expect(p[1]).toBeCloseTo(cam.ty, 9);
  });
  it('keeps that point at the screen centre while the camera orbits and tilts', () => {
    const pivot = groundUnderCentre(cam);
    const turned = followPivot({ ...cam, yaw: cam.yaw + 1.1, elev: 0.7 }, pivot);
    const p = project(turned, pivot[0], pivot[1], 0);
    expect(turned.tx).toBeCloseTo(p[0], 9);
    expect(turned.ty).toBeCloseTo(p[1], 9);
    expect(groundUnderCentre(turned)[0]).toBeCloseTo(pivot[0], 9);
    expect(groundUnderCentre(turned)[1]).toBeCloseTo(pivot[1], 9);
  });
});
