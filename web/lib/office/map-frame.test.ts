import { describe, expect, it } from 'vitest';
import type { Pt } from './geometry';
import { hasMapPosition, makeMapFrame, mapCamera, sceneToMapFrame, type MapFrameInput } from './map-frame';
import type { Scene } from './scene';

/** Manyata's box (rounded) over its 914 x 1379 m frame at 1 m/px; the scene origin is the frame centre. */
const MANYATA: MapFrameInput = {
  geo: { west: 77.6160089, east: 77.6244371, south: 13.0410734, north: 13.0535486 },
  sitePx: { w: 914, h: 1379 },
  k: 1,
  origin: [457, 689.5],
};

/** The box's own linear mapping of a scene-metre point (what lib/geo.ts siteToLngLat does). */
function boxLngLat(i: MapFrameInput, p: Pt): [number, number] {
  const x = (p[0] + i.origin[0]) / i.k;
  const y = (p[1] + i.origin[1]) / i.k;
  return [i.geo.west + (x / i.sitePx.w) * (i.geo.east - i.geo.west), i.geo.north - (y / i.sitePx.h) * (i.geo.north - i.geo.south)];
}

describe('makeMapFrame', () => {
  const f = makeMapFrame(MANYATA);

  it('puts the scene origin at map (0, 0)', () => {
    const [x, y] = f.toMap([0, 0]);
    expect(x).toBeCloseTo(0, 9);
    expect(y).toBeCloseTo(0, 9);
  });

  it('round-trips through longitude and latitude at the frame corners', () => {
    for (const p of [[-457, -689.5], [457, -689.5], [457, 689.5], [-457, 689.5]] as Pt[]) {
      const [lng, lat] = f.toLngLat(f.toMap(p));
      const [elng, elat] = boxLngLat(MANYATA, p);
      expect(Math.abs(lng - elng)).toBeLessThan(1e-9);
      expect(Math.abs(lat - elat)).toBeLessThan(1e-9);
    }
  });

  it("stretches north–south by the seed's 110 540 vs the map's 111 319.49 m per degree", () => {
    expect(Math.abs(f.toMap([100, 0])[0] - 100)).toBeLessThan(0.02);
    expect(Math.abs(f.toMap([100, 0])[1])).toBeLessThan(1e-6);
    expect(Math.abs(f.toMap([0, 100])[1] - 100.706)).toBeLessThan(0.02);
  });
});

describe('mapCamera', () => {
  it("mirrors our camera: centre under the viewport, zoom from px per metre, bearing −yaw, pitch 90° − elev", () => {
    const f = makeMapFrame(MANYATA);
    const c = mapCamera({ yaw: 0.5, elev: 0.58, zoom: 0.55, tx: 0, ty: 0 }, f);
    expect(Math.abs(c.zoom - 15.356)).toBeLessThan(0.001);
    expect(Math.abs(c.bearing - -28.648)).toBeLessThan(0.001);
    expect(Math.abs(c.pitch - 56.768)).toBeLessThan(0.001);
    const [lng, lat] = f.toLngLat([0, 0]);
    expect(c.center[0]).toBeCloseTo(lng, 12);
    expect(c.center[1]).toBeCloseTo(lat, 12);
  });
});

describe('sceneToMapFrame', () => {
  const scene = {
    name: 'S',
    origin: [457, 689.5],
    site: [[-20, -20], [20, -20], [20, 20], [-20, 20]],
    towers: [{
      id: 't1', name: 'T', blockName: null, ring: [[0, 0], [5, 0], [5, 8], [0, 8]], height: 12, floorH: 4,
      floors: [{
        id: 'f1', level: 0, label: 'G', ring: [[0, 0], [5, 0], [5, 8], [0, 8]], z0: 0, z: 4, tally: {},
        units: [{ id: 'u1', identifier: 'T-0001', status: 'reserved', poly: [[1, 1], [3, 1], [3, 4]] }],
      }],
    }],
    roads: [{ kind: 'main', line: [[-20, 0], [20, 30]] }],
    trees: [{ x: 3, y: -9, r: 2.5, h: 6 }],
    roadsSource: 'osm',
  } as unknown as Scene;

  it('maps every point through toMap and leaves heights, sizes, ids and statuses alone', () => {
    const f = makeMapFrame(MANYATA);
    const out = sceneToMapFrame(scene, f);
    const same = (a: Pt[], b: Pt[]) => a.forEach((p, i) => {
      const q = f.toMap(b[i]);
      expect(p[0]).toBeCloseTo(q[0], 9);
      expect(p[1]).toBeCloseTo(q[1], 9);
    });
    same(out.site, scene.site);
    same(out.towers[0].ring, scene.towers[0].ring);
    same(out.towers[0].floors[0].ring, scene.towers[0].floors[0].ring);
    same(out.towers[0].floors[0].units[0].poly, scene.towers[0].floors[0].units[0].poly);
    same(out.roads[0].line, scene.roads[0].line);
    const t = f.toMap([3, -9]);
    expect(out.trees[0]).toMatchObject({ r: 2.5, h: 6 });
    expect(out.trees[0].x).toBeCloseTo(t[0], 9);
    expect(out.trees[0].y).toBeCloseTo(t[1], 9);
    expect(out.towers[0]).toMatchObject({ id: 't1', height: 12, floorH: 4 });
    expect(out.towers[0].floors[0]).toMatchObject({ id: 'f1', z0: 0, z: 4 });
    expect(out.towers[0].floors[0].units[0]).toMatchObject({ id: 'u1', status: 'reserved' });
    expect(out.roads[0].kind).toBe('main');
    expect(out.origin).toEqual([0, 0]);
  });
});

describe('hasMapPosition (View in Map button and page)', () => {
  const ok = { geo_bounds: MANYATA.geo, site_plan_width: 914, site_plan_height: 1379 };
  it('is true with a proper box and a frame size', () => expect(hasMapPosition(ok)).toBe(true));
  it('is false without a box', () => expect(hasMapPosition({ ...ok, geo_bounds: null })).toBe(false));
  it('is false without a frame size', () => {
    expect(hasMapPosition({ ...ok, site_plan_width: null })).toBe(false);
    expect(hasMapPosition({ ...ok, site_plan_height: 0 })).toBe(false);
  });
  it('is false for a box that is empty or not numbers', () => {
    expect(hasMapPosition({ ...ok, geo_bounds: { ...MANYATA.geo, east: MANYATA.geo.west } })).toBe(false);
    expect(hasMapPosition({ ...ok, geo_bounds: { ...MANYATA.geo, north: Number.NaN } })).toBe(false);
  });
});
