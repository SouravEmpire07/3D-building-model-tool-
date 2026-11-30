import { describe, expect, it } from 'vitest';
import { ensureCCW, isCCW, type Pt } from './geometry';
import { clipLineToConvex, clipToPark, convexHull, growConvex, insideConvex, parkBoundary } from './park';
import type { Scene } from './scene';

const SQ: Pt[] = [[0, 0], [10, 0], [10, 10], [0, 10]];

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
function distToRing(p: Pt, ring: Pt[]): number {
  return Math.min(...ring.map((a, i) => distToSegment(p, a, ring[(i + 1) % ring.length])));
}
function isConvex(ring: Pt[]): boolean {
  let sign = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const c = ring[(i + 2) % ring.length];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(cross) < 1e-9) continue;
    if (sign === 0) sign = Math.sign(cross);
    else if (Math.sign(cross) !== sign) return false;
  }
  return true;
}
const close = (a: Pt[][], b: Pt[][]) => {
  expect(a).toHaveLength(b.length);
  a.forEach((piece, i) => {
    expect(piece).toHaveLength(b[i].length);
    piece.forEach((p, j) => {
      expect(p[0]).toBeCloseTo(b[i][j][0], 9);
      expect(p[1]).toBeCloseTo(b[i][j][1], 9);
    });
  });
};

describe('convexHull', () => {
  it('keeps only the corners, in the orientation ensureCCW gives', () => {
    const h = convexHull([[0, 0], [10, 0], [10, 10], [0, 10], [5, 5], [3, 7], [10, 5]]);
    expect(h).toHaveLength(4);
    expect(isCCW(h)).toBe(true);
    for (const c of SQ) expect(h.some((p) => p[0] === c[0] && p[1] === c[1])).toBe(true);
  });
});

describe('growConvex', () => {
  it('keeps every point and every edge at least the margin away (at most 0.5 % more) and stays convex', () => {
    const g = growConvex(ensureCCW(SQ), 3);
    expect(g.length).toBeGreaterThan(8);
    const most = 3 / Math.cos(Math.PI / 32) + 1e-9;
    for (const p of g) {
      expect(distToRing(p, SQ)).toBeGreaterThanOrEqual(3 - 1e-9);
      expect(distToRing(p, SQ)).toBeLessThanOrEqual(most);
    }
    g.forEach((a, i) => {
      const b = g[(i + 1) % g.length];
      expect(distToRing([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], SQ)).toBeGreaterThanOrEqual(3 - 1e-9);
    });
    expect(isConvex(g)).toBe(true);
    expect(isCCW(g)).toBe(true);
  });
});

describe('parkBoundary', () => {
  it('contains every tower corner at least the margin inside', () => {
    const towers = [{ ring: SQ }, { ring: [[100, 50], [120, 50], [120, 70], [100, 70]] as Pt[] }];
    const b = parkBoundary(towers, 30);
    for (const t of towers) {
      for (const p of t.ring) {
        expect(insideConvex(b, p)).toBe(true);
        expect(distToRing(p, b)).toBeGreaterThanOrEqual(29.999);
      }
    }
  });

  it('is empty without towers', () => {
    expect(parkBoundary([])).toEqual([]);
  });
});

describe('clipLineToConvex', () => {
  const sq = ensureCCW(SQ);
  it('cuts a crossing line at the edges', () => {
    close(clipLineToConvex([[-5, 5], [15, 5]], sq), [[[0, 5], [10, 5]]]);
  });
  it('drops a line wholly outside', () => {
    expect(clipLineToConvex([[-5, -5], [-1, -1]], sq)).toEqual([]);
  });
  it('keeps a line wholly inside', () => {
    close(clipLineToConvex([[2, 2], [8, 8]], sq), [[[2, 2], [8, 8]]]);
  });
  it('gives two pieces for a line that leaves and comes back', () => {
    close(clipLineToConvex([[5, 5], [15, 5], [15, 8], [5, 8]], sq), [[[5, 5], [10, 5]], [[10, 8], [5, 8]]]);
  });
});

describe('clipToPark', () => {
  const scene = {
    name: 'S', origin: [0, 0], site: [[-50, -50], [50, -50], [50, 50], [-50, 50]],
    towers: [{ id: 't1', name: 'T', blockName: null, ring: [[2, 2], [4, 2], [4, 4], [2, 4]], height: 8, floorH: 4,
      floors: [{ id: 'f1', level: 0, label: 'G', ring: [[2, 2], [4, 2], [4, 4], [2, 4]], z0: 0, z: 4, tally: {},
        units: [{ id: 'u1', status: 'occupied', poly: [[2, 2], [3, 2], [3, 3]] }] }] }],
    roads: [{ kind: 'street', line: [[-5, 5], [15, 5]] }, { kind: 'path', line: [[-9, -9], [-6, -6]] }],
    trees: [{ x: 5, y: 5, r: 2, h: 5 }, { x: 20, y: 20, r: 2, h: 5 }],
    roadsSource: 'osm',
  } as unknown as Scene;

  it('makes the boundary the site, clips the roads and keeps only the trees inside', () => {
    const sq = ensureCCW(SQ);
    const out = clipToPark(scene, sq);
    expect(out.site).toEqual(sq);
    expect(out.trees).toEqual([{ x: 5, y: 5, r: 2, h: 5 }]);
    expect(out.roads).toHaveLength(1);
    expect(out.roads[0].kind).toBe('street');
    close([out.roads[0].line], [[[0, 5], [10, 5]]]);
    expect(out.towers).toBe(scene.towers);
    expect(out.towers[0].floors[0].units[0].status).toBe('occupied');
  });

  it('leaves an empty scene empty', () => {
    const empty = { ...scene, site: [], towers: [], roads: [], trees: [] } as Scene;
    const out = clipToPark(empty, parkBoundary([]));
    expect(out.site).toEqual([]);
    expect(out.roads).toEqual([]);
    expect(out.trees).toEqual([]);
    expect(out.towers).toEqual([]);
  });
});
