import { describe, expect, it } from 'vitest';
import type { Pt } from './geometry';
import {
  circlePoly, parseRoads, perimeterRoad, plantTrees, ROAD_WIDTH, roadPolygons, TREE_CAP, treeAlpha, treeSlots, type Road, type Tree,
} from './landscape';

const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
function distToRing(p: Pt, ring: Pt[]): number {
  let d = Infinity;
  for (let i = 0; i < ring.length; i++) d = Math.min(d, distToSegment(p, ring[i], ring[(i + 1) % ring.length]));
  return d;
}
function inside(p: Pt, ring: Pt[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

describe('parseRoads (stored road data is untrusted)', () => {
  it('reads valid roads and scales site pixels to metres', () => {
    const { roads, source } = parseRoads({ source: 'osm', roads: [{ k: 'main', p: [[0, 0], [10, 0], [10, 5]] }] }, 2);
    expect(source).toBe('osm');
    expect(roads).toEqual([{ kind: 'main', line: [[0, 0], [20, 0], [20, 10]] }]);
  });
  it('returns nothing for data that is not an object with a road list', () => {
    for (const raw of [null, undefined, 'roads', 7, [], { roads: 'x' }, { source: 'osm' }]) {
      expect(parseRoads(raw, 1)).toEqual({ roads: [], source: null });
    }
  });
  it('skips a malformed road and keeps the good ones', () => {
    const { roads } = parseRoads({
      source: 'osm',
      roads: [
        { k: 'street', p: [[0, 0], [5, 5]] },
        { k: 'street', p: [[1, 1]] },
        { k: 'street', p: [[0, 0], [NaN, 3]] },
        { k: 'motorway', p: [[0, 0], [5, 5]] },
        { p: [[0, 0], [5, 5]] },
        'road',
        { k: 'path', p: [[0, 0], ['a', 2]] },
        { k: 'service', p: [[2, 2], [2, 2], [9, 2]] },
      ],
    }, 1);
    expect(roads).toEqual([
      { kind: 'street', line: [[0, 0], [5, 5]] },
      { kind: 'service', line: [[2, 2], [9, 2]] },
    ]);
  });
  it('credits only a known source', () => {
    expect(parseRoads({ source: 'elsewhere', roads: [] }, 1).source).toBeNull();
  });
});

describe('perimeterRoad (fallback when a project has no road data)', () => {
  it('is a closed loop inside the site', () => {
    const site = rect(-150, -100, 150, 100);
    const road = perimeterRoad(site)!;
    expect(road.kind).toBe('street');
    expect(road.line[0]).toEqual(road.line[road.line.length - 1]);
    for (const p of road.line) {
      expect(inside(p, site)).toBe(true);
      expect(distToRing(p, site)).toBeGreaterThan(ROAD_WIDTH.street / 2);
    }
  });
  it('is not drawn on a site with no room for it', () => {
    expect(perimeterRoad(rect(0, 0, 40, 40))).toBeNull();
    expect(perimeterRoad([])).toBeNull();
  });
});

describe('plantTrees', () => {
  const site = rect(0, 0, 300, 200);
  const rings = [rect(60, 60, 120, 110), rect(180, 70, 240, 150)];
  const roads: Road[] = [perimeterRoad(site)!, { kind: 'service', line: [[150, 9], [150, 191]] }];
  const trees = plantTrees(site, rings, roads, 'project-1');

  it('plants some trees', () => expect(trees.length).toBeGreaterThan(20));
  it('gives the same trees for the same site every time', () => {
    expect(plantTrees(site, rings, roads, 'project-1')).toEqual(trees);
  });
  it('gives different trees for a different seed', () => {
    expect(plantTrees(site, rings, roads, 'project-2')).not.toEqual(trees);
  });
  it('keeps every tree inside the site', () => {
    for (const t of trees) expect(inside([t.x, t.y], site)).toBe(true);
  });
  it('never plants inside a building or within 6 m of its outline', () => {
    for (const t of trees) {
      for (const ring of rings) {
        expect(inside([t.x, t.y], ring)).toBe(false);
        expect(distToRing([t.x, t.y], ring)).toBeGreaterThanOrEqual(6);
      }
    }
  });
  it('never plants on a road', () => {
    for (const t of trees) {
      for (const road of roads) {
        for (let i = 0; i + 1 < road.line.length; i++) {
          expect(distToSegment([t.x, t.y], road.line[i], road.line[i + 1])).toBeGreaterThanOrEqual(ROAD_WIDTH[road.kind] / 2 + 1.5);
        }
      }
    }
  });
  it('sizes trees within canopy radius 2.5–4 m and height 6–10 m', () => {
    for (const t of trees) {
      expect(t.r).toBeGreaterThanOrEqual(2.5);
      expect(t.r).toBeLessThanOrEqual(4);
      expect(t.h).toBeGreaterThanOrEqual(6);
      expect(t.h).toBeLessThanOrEqual(10);
    }
  });
  it('lines the roads: most trees stand within 10 m of a road', () => {
    const near = trees.filter((t) => roads.some((r) => r.line.some((_, i) => i + 1 < r.line.length && distToSegment([t.x, t.y], r.line[i], r.line[i + 1]) < 10)));
    expect(near.length).toBeGreaterThan(trees.length * 0.4);
  });
  it('plants nothing on a site covered by a building', () => {
    expect(plantTrees(rect(0, 0, 100, 100), [rect(-5, -5, 105, 105)], [], 'p')).toEqual([]);
  });
  it('plants nothing on a site without an outline', () => expect(plantTrees([], [], [], 'p')).toEqual([]));
  it('caps a very large site and stays fast', () => {
    const big = rect(0, 0, 2000, 2000);
    const long: Road[] = [{ kind: 'main', line: [[0, 1000], [2000, 1000]] }, perimeterRoad(big)!];
    const t0 = performance.now();
    const many = plantTrees(big, [rect(900, 400, 1000, 500)], long, 'big');
    const ms = performance.now() - t0;
    expect(many.length).toBe(TREE_CAP);
    expect(ms).toBeLessThan(300);
  });
});

describe('treeAlpha (trees vanish when tiny on screen)', () => {
  it('hides a canopy under 3 px', () => expect(treeAlpha(2.9)).toBe(0));
  it('shows a canopy from 5 px', () => expect(treeAlpha(5)).toBe(1));
  it('fades between', () => expect(treeAlpha(4)).toBeCloseTo(0.5, 9));
});

describe('treeSlots (trees painted in depth order with the buildings)', () => {
  // yaw 0: depth = y, so larger y is nearer the camera.
  const tree = (x: number, y: number): Tree => ({ x, y, r: 3, h: 8 });
  const box = { ring: rect(0, 0, 40, 30), height: 40 };

  it('paints a tree in front of a building after it', () => {
    expect(treeSlots([tree(20, 40)], [box], 0)).toEqual([1]);
  });
  it('paints a tree behind a building before it', () => {
    expect(treeSlots([tree(20, -10)], [box], 0)).toEqual([0]);
  });
  it('paints a tree between two buildings between them', () => {
    const far = { ring: rect(0, -100, 40, -70), height: 40 };
    expect(treeSlots([tree(20, -30)], [far, box], 0)).toEqual([1]);
  });
  it('handles an L-shaped building by what actually stands between the tree and the camera', () => {
    // Back bar along y 0–10, front wing along x 0–10 reaching to y 40; the notch is at x > 10, y > 10.
    const ell = { ring: [[0, 0], [40, 0], [40, 10], [10, 10], [10, 40], [0, 40]] as Pt[], height: 40 };
    // Camera toward +y: the notch is open to the camera, the tree stands in front of the back bar.
    expect(treeSlots([tree(25, 20)], [ell], 0)).toEqual([1]);
    // Camera toward -x (yaw -90°): the front wing stands between the tree and the camera.
    expect(treeSlots([tree(25, 20)], [ell], -Math.PI / 2)).toEqual([0]);
  });
  it('a tree far from every building falls back to plain depth order', () => {
    const far = { ring: rect(0, -400, 40, -370), height: 40 };
    const near = { ring: rect(0, 300, 40, 330), height: 40 };
    expect(treeSlots([tree(500, 0)], [far, near], 0)).toEqual([1]);
  });
  it('returns one slot per tree, each between 0 and the tower count', () => {
    const slots = treeSlots([tree(1, 2), tree(300, -80), tree(-50, 90)], [box], 1.1);
    expect(slots).toHaveLength(3);
    for (const s of slots) expect(s === 0 || s === 1).toBe(true);
  });
});

const area2 = (p: Pt[]) => p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y; }, 0);
const inAny = (p: Pt, polys: Pt[][]) => polys.some((poly) => inside(p, poly));

describe('roadPolygons (a road as filled shapes, so it foreshortens like the ground)', () => {
  it('gives every piece the same winding, so overlapping pieces fill once instead of cancelling', () => {
    const polys = roadPolygons([[0, 0], [30, 0], [30, 25], [5, 40]], 8);
    expect(polys.length).toBeGreaterThan(3);
    for (const poly of polys) expect(area2(poly)).toBeGreaterThan(0);
  });
  it('a straight road is one strip with a round cap at each end', () => {
    expect(roadPolygons([[0, 0], [50, 0]], 6)).toHaveLength(3);
  });
  it('adds a joint where the road turns, none where it runs nearly straight', () => {
    expect(roadPolygons([[0, 0], [50, 0], [50, 50]], 6)).toHaveLength(2 + 2 + 1);
    expect(roadPolygons([[0, 0], [50, 0], [100, 3]], 6)).toHaveLength(2 + 2);
  });
  it('covers the road to half its width on both sides, and nothing beyond', () => {
    const line: Pt[] = [[0, 0], [40, 0], [40, 30]];
    const polys = roadPolygons(line, 10);
    for (const p of [[20, 4.5], [20, -4.5], [40, 0], [44.5, 15], [35.5, 15], [43, -3], [0, 0]] as Pt[]) {
      expect(inAny(p, polys)).toBe(true);
    }
    for (const p of [[20, 5.6], [20, -5.6], [45.6, 15], [34.4, 15], [-5.6, 0], [20, 15]] as Pt[]) {
      expect(inAny(p, polys)).toBe(false);
    }
  });
  it('ignores repeated points and returns nothing for a road without length', () => {
    expect(roadPolygons([[0, 0], [0, 0], [20, 0]], 6)).toHaveLength(3);
    expect(roadPolygons([[3, 3], [3, 3]], 6)).toEqual([]);
  });
});

describe('circlePoly', () => {
  it('is a polygon around the centre at the radius, wound like the road pieces', () => {
    const c = circlePoly(10, -4, 3, 8);
    expect(c).toHaveLength(8);
    for (const [x, y] of c) expect(Math.hypot(x - 10, y + 4)).toBeCloseTo(3, 9);
    expect(area2(c)).toBeGreaterThan(0);
  });
});
