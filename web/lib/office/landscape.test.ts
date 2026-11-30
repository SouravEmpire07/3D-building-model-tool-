import { describe, expect, it } from 'vitest';
import { ELEV_MIN } from './camera';
import type { Pt } from './geometry';
import {
  centreHidden, circlePoly, clipRoads, MAX_ROAD_POINTS, parseRoads, perimeterRoad, plantTrees, ROAD_WIDTH, TREE_CAP, treeAlpha, treePlacement,
  treeSlots,
  type Road, type Tree,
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
  // Review I4: a generated road must never run under a building.
  it('keeps clear of buildings: every building stays 6 m plus half the road away from it', () => {
    const site = rect(-150, -100, 150, 100);
    const ring = rect(-40, -30, 40, 30);
    const road = perimeterRoad(site, [ring])!;
    expect(road).not.toBeNull();
    for (let i = 0; i + 1 < road.line.length; i++) {
      for (const p of ring) expect(distToSegment(p, road.line[i], road.line[i + 1])).toBeGreaterThanOrEqual(ROAD_WIDTH.street / 2 + 6);
    }
  });
  it('is not drawn when a building stands where the road would run', () => {
    expect(perimeterRoad(rect(0, 0, 300, 200), [rect(5, 50, 60, 120)])).toBeNull();
  });
  it('is not drawn on a site covered by a building', () => {
    expect(perimeterRoad(rect(0, 0, 100, 100), [rect(-5, -5, 105, 105)])).toBeNull();
  });
});

describe('clipRoads (stored roads are clipped to the site)', () => {
  const box = { x0: 0, y0: 0, x1: 100, y1: 80 };
  it('keeps a road inside the site as it is', () => {
    const roads: Road[] = [{ kind: 'main', line: [[10, 10], [50, 40], [90, 20]] }];
    expect(clipRoads(roads, box)).toEqual(roads);
  });
  it('drops a road entirely outside the site', () => {
    expect(clipRoads([{ kind: 'street', line: [[150, 10], [300, 40]] }], box)).toEqual([]);
  });
  it('cuts a road that crosses the boundary at the boundary', () => {
    expect(clipRoads([{ kind: 'service', line: [[-50, 40], [50, 40]] }], box)).toEqual([{ kind: 'service', line: [[0, 40], [50, 40]] }]);
  });
  it('splits a road that leaves the site and comes back', () => {
    const out = clipRoads([{ kind: 'street', line: [[20, 70], [50, 120], [80, 70]] }], box);
    expect(out).toHaveLength(2);
    for (const r of out) for (const [x, y] of r.line) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(100);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThanOrEqual(80);
    }
  });
  it('clips an absurdly long road without trouble', () => {
    const t0 = performance.now();
    const out = clipRoads([{ kind: 'main', line: [[50, 40], [1e9, 1e9]] }], box);
    expect(performance.now() - t0).toBeLessThan(50);
    expect(out).toHaveLength(1);
    expect(out[0].line[1][0]).toBeCloseTo(90, 6); // leaves through the bottom edge (y = 80)
    expect(out[0].line[1][1]).toBeCloseTo(80, 6);
  });
});

describe('parseRoads point budget', () => {
  it('stops reading roads once the total point budget is spent', () => {
    const line = Array.from({ length: 1000 }, (_, i) => [i, i % 2]);
    const raw = { source: 'osm', roads: Array.from({ length: 40 }, () => ({ k: 'street', p: line })) };
    const { roads } = parseRoads(raw, 1);
    expect(roads.reduce((n, r) => n + r.line.length, 0)).toBeLessThanOrEqual(MAX_ROAD_POINTS);
    expect(roads.length).toBe(Math.floor(MAX_ROAD_POINTS / 1000));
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
  // Review I6: at the overview on a large screen a canopy is ~6.5 px and 1,200 dots cost ~0.9 ms a frame,
  // breaking the design's "no slower overview"; trees now appear from ~7 px, on the first zoom step.
  it('hides a canopy under 7 px', () => expect(treeAlpha(6.9)).toBe(0));
  it('shows a canopy from 10 px', () => expect(treeAlpha(10)).toBe(1));
  it('fades between', () => expect(treeAlpha(8.5)).toBeCloseTo(0.5, 9));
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
  // Review I5: a long building whose end the trunk's own ray just misses still overlaps the canopy on screen.
  it('paints a tree beside the far end of a long building in front of it', () => {
    const long = { ring: rect(-10, -100, 10, 100), height: 40 };
    expect(treeSlots([tree(17, -90)], [long], Math.PI / 6)).toEqual([1]);
  });
  it('paints a tree beside the near end of a long building behind it', () => {
    const long = { ring: rect(-10, -100, 10, 100), height: 40 };
    expect(treeSlots([tree(-17, 90)], [long], Math.PI / 6)).toEqual([0]);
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

describe('circlePoly', () => {
  it('is a polygon around the centre at the radius, always wound the same way', () => {
    const c = circlePoly(10, -4, 3, 8);
    expect(c).toHaveLength(8);
    for (const [x, y] of c) expect(Math.hypot(x - 10, y + 4)).toBeCloseTo(3, 9);
    expect(area2(c)).toBeGreaterThan(0);
  });
});

describe('treePlacement (which buildings stand in front of each tree)', () => {
  // yaw 0: the camera looks from +y, so a larger y is nearer the camera.
  const tree = (x: number, y: number): Tree => ({ x, y, r: 3, h: 8 });
  const box = { ring: rect(0, 0, 40, 30), height: 40 };
  it('lists the building in front of the tree centre and how far it is along the view', () => {
    expect(treePlacement([tree(20, -10)], [box], 0).behind).toEqual([[{ tower: 0, dist: 10 }]]);
  });
  it('lists nothing for a tree in front of a building', () => {
    expect(treePlacement([tree(20, 40)], [box], 0).behind).toEqual([[]]);
  });
  it('lists nothing for a tree only clipped at its canopy edge', () => {
    const long = { ring: rect(-10, -100, 10, 100), height: 40 };
    const p = treePlacement([tree(-17, 90)], [long], Math.PI / 6);
    expect(p.slots).toEqual([0]);     // still painted before the building (its edge is hidden)
    expect(p.behind).toEqual([[]]);   // but its centre is in view
  });
  it('lists every building in front of the tree centre, and its slots match treeSlots', () => {
    const near = { ring: rect(0, 40, 40, 70), height: 40 };
    const trees = [tree(20, -10), tree(20, 35), tree(120, 0)];
    const p = treePlacement(trees, [box, near], 0);
    expect(p.behind.map((b) => b.map((e) => e.tower))).toEqual([[0, 1], [1], []]);
    expect(p.slots).toEqual(treeSlots(trees, [box, near], 0));
  });
});

describe('centreHidden (is a tree out of sight behind a building, at this camera tilt)', () => {
  const tree: Tree = { x: 0, y: 0, r: 3, h: 8 };   // canopy centre 5 m up
  const heights = [40];
  it('is hidden by a tall building close in front of it', () => {
    expect(centreHidden(tree, [{ tower: 0, dist: 10 }], heights, 0.7)).toBe(true);
  });
  it('is in view over the roof of a building far in front of it', () => {
    // At 0.7 rad the sight line rises 0.84 m per metre: 5 + 60 × 0.84 = 55.5 m, above a 40 m roof.
    expect(centreHidden(tree, [{ tower: 0, dist: 60 }], heights, 0.7)).toBe(false);
  });
  it('depends on the tilt: a steeper camera sees over the same building sooner', () => {
    expect(centreHidden(tree, [{ tower: 0, dist: 40 }], heights, 0.62)).toBe(true);
    expect(centreHidden(tree, [{ tower: 0, dist: 40 }], heights, 1.2)).toBe(false);
  });
  it('is in view with nothing in front', () => expect(centreHidden(tree, [], heights, 0.7)).toBe(false));
});

describe('tree order at the lowest camera tilt', () => {
  // A lower camera sees less over buildings: a 40 m building hides a tree 70 m behind it once the camera can
  // tilt down to ELEV_MIN, so the tree rules must reach that far.
  it('counts a tall building far in front of a tree when the camera can tilt low enough for it to hide the tree', () => {
    const tree: Tree = { x: 20, y: -70, r: 3, h: 8 };
    const p = treePlacement([tree], [{ ring: rect(0, 0, 40, 30), height: 40 }], 0);
    expect(p.behind).toEqual([[{ tower: 0, dist: 70 }]]);
    expect(centreHidden(tree, p.behind[0], [40], ELEV_MIN)).toBe(true);
  });
});
