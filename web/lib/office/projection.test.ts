import { describe, expect, it } from 'vitest';
import { followPivot, groundAt, groundBandWidth, groundUnderCentre, keepInside, orbitAt, panBy, project, siteBox, toScreen, zoomAt, type Camera } from './projection';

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

describe('panBy (drag to move the model)', () => {
  const c: Camera = { yaw: 0.4, elev: 0.9, zoom: 3, tx: 37, ty: -21 };
  const vp = { w: 800, h: 600 };
  it('keeps the point that was under the pointer under it after the drag', () => {
    const ground = groundAt(c, vp, 250, 410);
    const moved = panBy(c, 130, -75);
    const s = toScreen(moved, project(moved, ground[0], ground[1], 0), vp);
    expect(s[0]).toBeCloseTo(250 + 130, 9);
    expect(s[1]).toBeCloseTo(410 - 75, 9);
  });
  it('changes neither the angles nor the zoom', () => {
    const moved = panBy(c, 40, 60);
    expect([moved.yaw, moved.elev, moved.zoom]).toEqual([c.yaw, c.elev, c.zoom]);
  });
  it('a drag of nothing moves nothing', () => expect(panBy(c, 0, 0)).toEqual(c));
});

describe('groundAt / orbitAt (turn about a point on screen)', () => {
  const c: Camera = { yaw: -0.3, elev: 0.8, zoom: 2, tx: 12, ty: 5 };
  const vp = { w: 800, h: 600 };
  it('groundAt at the screen centre is the ground under the centre', () => {
    const a = groundAt(c, vp, 400, 300);
    const b = groundUnderCentre(c);
    expect(a[0]).toBeCloseTo(b[0], 9);
    expect(a[1]).toBeCloseTo(b[1], 9);
  });
  it('the ground point under the given screen point stays there while the camera turns and tilts', () => {
    const pivot = groundAt(c, vp, 610, 140);
    const turned = orbitAt(c, vp, 610, 140, c.yaw + 0.9, 1.1);
    expect(turned.yaw).toBeCloseTo(c.yaw + 0.9, 12);
    expect(turned.elev).toBeCloseTo(1.1, 12);
    const s = toScreen(turned, project(turned, pivot[0], pivot[1], 0), vp);
    expect(s[0]).toBeCloseTo(610, 9);
    expect(s[1]).toBeCloseTo(140, 9);
  });
});

describe('keepInside (the model cannot be dragged out of sight)', () => {
  const box = { x0: 0, y0: 0, x1: 100, y1: 60 };
  const over = (x: number, y: number): Camera => followPivot({ yaw: 0.5, elev: 0.8, zoom: 2, tx: 0, ty: 0 }, [x, y]);
  it('leaves a camera whose centre is over the site alone', () => {
    const next = over(40, 30);
    expect(keepInside(next, over(50, 30), box)).toEqual(next);
  });
  it('stops the centre at the edge of the site', () => {
    const [x, y] = groundUnderCentre(keepInside(over(180, -40), over(50, 30), box));
    expect(x).toBeCloseTo(100, 9);
    expect(y).toBeCloseTo(0, 9);
  });
  it('never jumps a camera that already starts outside: it may come back, not go further', () => {
    const from = over(130, 30); // e.g. a tall tower at the site edge
    const further = groundUnderCentre(keepInside(over(150, 30), from, box));
    expect(further[0]).toBeCloseTo(130, 9);
    const back = over(110, 30);
    expect(groundUnderCentre(keepInside(back, from, box))[0]).toBeCloseTo(110, 9);
  });
  it('keeps the angles and zoom', () => {
    const k = keepInside(over(500, 500), over(50, 30), box);
    expect([k.yaw, k.elev, k.zoom]).toEqual([0.5, 0.8, 2]);
  });
});

describe('siteBox (the area the view centre may move over)', () => {
  it('is the bounding box of the site outline plus a tenth of its longer side', () => {
    expect(siteBox([[10, 20], [110, 20], [110, 70], [10, 70]])).toEqual({ x0: 0, y0: 10, x1: 120, y1: 80 });
  });
  it('is null for a site with no outline', () => expect(siteBox([])).toBeNull());
});

describe('groundBandWidth (on-screen width of a road-like band on the ground)', () => {
  // Ground truth: project both edges of the band and measure the gap across the projected direction.
  const truth = (c: Camera, a: [number, number], b: [number, number], w: number) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    const nx = (-dy / len) * (w / 2);
    const ny = (dx / len) * (w / 2);
    const vp = { w: 800, h: 600 };
    const s = (x: number, y: number) => toScreen(c, project(c, x, y, 0), vp);
    const [ax, ay] = s(a[0] + nx, a[1] + ny);
    const [bx, by] = s(b[0] + nx, b[1] + ny);
    const [cx, cy] = s(a[0] - nx, a[1] - ny);
    const ex = bx - ax;
    const ey = by - ay;
    return Math.abs((cx - ax) * ey - (cy - ay) * ex) / Math.hypot(ex, ey);
  };
  it('matches the projected band in every direction, at every camera angle', () => {
    for (const yaw of [0, 0.42, -1.3, 2.9]) {
      for (const elev of [0.62, 0.7, 1.1, 1.5]) {
        const c: Camera = { yaw, elev, zoom: 2.5, tx: 0, ty: 0 };
        for (let k = 0; k < 12; k++) {
          const t = (k / 12) * Math.PI;
          const a: [number, number] = [10, -4];
          const b: [number, number] = [10 + 30 * Math.cos(t), -4 + 30 * Math.sin(t)];
          expect(groundBandWidth(c, a, b, 9)).toBeCloseTo(truth(c, a, b, 9), 6);
        }
      }
    }
  });
  it('is narrowest across the view and full width running away from the camera', () => {
    const c: Camera = { yaw: 0, elev: 0.7, zoom: 2, tx: 0, ty: 0 };
    expect(groundBandWidth(c, [0, 0], [10, 0], 9)).toBeCloseTo(9 * 2 * Math.sin(0.7), 9);
    expect(groundBandWidth(c, [0, 0], [0, 10], 9)).toBeCloseTo(9 * 2, 9);
  });
});
