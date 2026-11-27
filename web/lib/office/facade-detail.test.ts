import { describe, expect, it } from 'vitest';
import type { Pt } from './geometry';
import { detailAlpha, facadeStyle, frameAlpha, glassColor, mullionsAlong, roofBoxes, roofBoxesBackToFront, wallColor, windowBand } from './facade';
import { depth } from './massing';
import { centroid } from './geometry';

const inside = (p: Pt, ring: Pt[]) => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]; const [xj, yj] = ring[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

describe('facadeStyle', () => {
  it('gives hotels and the convention centre stone', () => {
    expect(facadeStyle('a', 'Hilton Garden Inn')).toBe('stone');
    expect(facadeStyle('b', 'Convention Centre')).toBe('stone');
    expect(facadeStyle('c', 'Grand Hotel')).toBe('stone');
  });
  it('gives the same building the same style every time', () =>
    expect(facadeStyle('tower-123', 'Teak')).toBe(facadeStyle('tower-123', 'Teak')));
  it('spreads other buildings about half blue, a third green, the rest stone', () => {
    const n = { blue: 0, green: 0, stone: 0 };
    for (let i = 0; i < 1000; i++) n[facadeStyle(`id-${i}-x`, 'Office')]++;
    expect(Math.abs(n.blue / 1000 - 0.5)).toBeLessThan(0.08);
    expect(Math.abs(n.green / 1000 - 0.3)).toBeLessThan(0.08);
    expect(Math.abs(n.stone / 1000 - 0.2)).toBeLessThan(0.08);
  });
});

describe('style colours and bands', () => {
  it('gives each style its own wall colour and glass', () => {
    expect(new Set([wallColor(0.6, 'blue'), wallColor(0.6, 'green'), wallColor(0.6, 'stone')]).size).toBe(3);
    expect(new Set([glassColor('blue'), glassColor('green'), glassColor('stone')]).size).toBe(3);
  });
  it('keeps the default (blue) wall colour for existing callers', () =>
    expect(wallColor(0.6)).toBe(wallColor(0.6, 'blue')));
  it('gives stone a narrower window band than glass', () => {
    const glass = windowBand(0, 4, { style: 'blue' });
    const stone = windowBand(0, 4, { style: 'stone' });
    expect(stone.hi - stone.lo).toBeLessThan(glass.hi - glass.lo);
  });
  it('makes the lobby band taller than an ordinary floor band', () => {
    const lobby = windowBand(0, 4, { lobby: true });
    const floor = windowBand(0, 4);
    expect(lobby.hi - lobby.lo).toBeGreaterThan(floor.hi - floor.lo);
    expect(lobby.lo).toBeGreaterThanOrEqual(0);
    expect(lobby.hi).toBeLessThan(4);
  });
});

describe('mullionsAlong', () => {
  it('spaces frames evenly along a wall, inside its ends', () => {
    const pts = mullionsAlong([0, 0], [10, 0]);
    expect(pts.length).toBeGreaterThanOrEqual(2);
    expect(pts.length).toBeLessThanOrEqual(3);
    const gaps = [pts[0][0], ...pts.slice(1).map((p, i) => p[0] - pts[i][0]), 10 - pts[pts.length - 1][0]];
    for (const g of gaps) expect(g).toBeCloseTo(gaps[0], 9);
  });
  it('gives no frames on a wall shorter than the spacing', () =>
    expect(mullionsAlong([0, 0], [2, 0])).toEqual([]));
});

describe('detailAlpha', () => {
  it('hides fine detail until a floor is large on screen', () => {
    expect(detailAlpha(11)).toBe(0);
    expect(detailAlpha(15)).toBe(1);
  });
});

describe('roofBoxes', () => {
  const rect: Pt[] = [[0, 0], [40, 0], [40, 30], [0, 30]];
  it('puts 2–3 plant boxes fully inside the roof, 2–4 m tall, the same every time', () => {
    const boxes = roofBoxes(rect, 'tower-7', 44);
    expect(boxes.length).toBeGreaterThanOrEqual(2);
    expect(boxes.length).toBeLessThanOrEqual(3);
    for (const b of boxes) {
      for (const p of b.ring) expect(inside(p, rect)).toBe(true);
      expect(b.z0).toBe(44);
      expect(b.z1 - b.z0).toBeGreaterThanOrEqual(2);
      expect(b.z1 - b.z0).toBeLessThanOrEqual(4);
    }
    expect(roofBoxes(rect, 'tower-7', 44)).toEqual(boxes);
  });
  it('never puts a box outside a thin roof (it may place none)', () => {
    const strip: Pt[] = [[0, 0], [40, 0], [40, 2], [0, 2]];
    for (const b of roofBoxes(strip, 'tower-8', 10)) for (const p of b.ring) expect(inside(p, strip)).toBe(true);
  });
  it('never lets a box straddle the inner corner of an L-shaped roof', () => {
    const l: Pt[] = [[0, 0], [20, 0], [20, 9], [9, 9], [9, 20], [0, 20]];
    for (let i = 0; i < 300; i++) {
      for (const b of roofBoxes(l, `id-${i}`, 5)) {
        const [x0, y0] = b.ring.reduce(([a, c], [x, y]) => [Math.min(a, x), Math.min(c, y)], [Infinity, Infinity]);
        const [x1, y1] = b.ring.reduce(([a, c], [x, y]) => [Math.max(a, x), Math.max(c, y)], [-Infinity, -Infinity]);
        for (const [vx, vy] of l) expect(vx > x0 && vx < x1 && vy > y0 && vy < y1).toBe(false);
      }
    }
  });
  it('keeps boxes inside an L-shaped roof', () => {
    const l: Pt[] = [[0, 0], [40, 0], [40, 12], [12, 12], [12, 40], [0, 40]];
    for (const id of ['a', 'b', 'c', 'd']) for (const b of roofBoxes(l, id, 20)) for (const p of b.ring) expect(inside(p, l)).toBe(true);
  });
});

describe('frameAlpha (frames only where they are worth drawing)', () => {
  it('draws frames on the building in view', () => expect(frameAlpha(1, 1, false)).toBe(1));
  it('skips frames on a dimmed building behind the one in view', () => expect(frameAlpha(1, 0.34, true)).toBe(0));
  it('skips frames when they would be too faint to see', () => expect(frameAlpha(0.01, 1, false)).toBe(0));
});

describe('roofBoxesBackToFront', () => {
  const rect: Pt[] = [[0, 0], [60, 0], [60, 50], [0, 50]];
  it('returns the same boxes, farthest first for the camera direction', () => {
    for (const yaw of [0, 0.8, 2.4, 4]) {
      const boxes = roofBoxesBackToFront(rect, 'tower-9', 30, yaw);
      expect(boxes).toHaveLength(roofBoxes(rect, 'tower-9', 30).length);
      const d = boxes.map((b) => depth(centroid(b.ring), yaw));
      for (let i = 1; i < d.length; i++) expect(d[i]).toBeGreaterThanOrEqual(d[i - 1]);
    }
  });
});
