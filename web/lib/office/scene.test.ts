import { describe, expect, it } from 'vitest';
import type { Building, Floor, Project, Unit, UnitShape } from '@/types/db';
import type { OfficeFloor, OfficeModel, OfficeProject, OfficeUnit } from '@/types/office';
import { bbox, isCCW, polygonArea } from './geometry';
import { buildScene } from './scene';
import { slabsOf } from './slabs';

const floor = (id: string, level: number): Floor => ({
  id, building_id: 'b1', project_id: 'p1', company_id: 'c1', level, label: level === 0 ? 'G' : String(level),
  kind: 'office', outline: null, plan_image_url: null, plan_width: 20, plan_height: 10, created_at: '', updated_at: '',
});
const unit = (id: string, floorId: string, n: string): Unit =>
  ({ id, project_id: 'p1', company_id: 'c1', building_id: 'b1', floor_id: floorId, number: n, identifier: `T1-${n}`, area_sqft: 1000, status: 'available' }) as unknown as Unit;

function model(over: Partial<OfficeModel> = {}): OfficeModel {
  return {
    project: { id: 'p1', name: 'Demo Park', site_plan_width: null, site_plan_height: null } as unknown as Project,
    office: { project_id: 'p1', company_id: 'c1', site_m_per_px: 2, amenities: null, updated_at: '' } as OfficeProject,
    blocks: [],
    buildings: [{
      id: 'b1', project_id: 'p1', company_id: 'c1', block_id: null, phase_id: null, name: 'T1', kind: 'tower',
      possession_date: null, footprint: [[0, 0], [20, 0], [20, 10], [0, 10]], floor_height_m: 4,
    } as unknown as Building],
    officeBuildings: [],
    floors: [floor('fb', -1), floor('f0', 0), floor('f1', 1), floor('f2', 2)],
    units: [unit('u1', 'f1', '101'), unit('u2', 'f2', '201')],
    shapes: [{ id: 's1', unit_id: 'u1', floor_id: 'f1', company_id: 'c1', polygon: [[0, 0], [10, 0], [10, 10], [0, 10]], is_primary: true, created_at: '', updated_at: '' } as UnitShape],
    officeUnits: [{ unit_id: 'u1', office_status: 'notice', unit_type: 'suite' } as unknown as OfficeUnit],
    officeFloors: [],
    officeBlocks: [],
    ...over,
  };
}

describe('buildScene', () => {
  it('records the site-metre point it placed at the origin (the View in Map page needs it)', () => {
    const s = buildScene(model());
    const sb = bbox(s.site);
    expect((sb.x0 + sb.x1) / 2).toBeCloseTo(0, 9);
    expect((sb.y0 + sb.y1) / 2).toBeCloseTo(0, 9);
    // The footprint starts at site px (0, 0): metres (0, 0) before the shift, so it now sits at -origin.
    const tb = bbox(s.towers[0].ring);
    expect(tb.x0 + s.origin[0]).toBeCloseTo(0, 9);
    expect(tb.y0 + s.origin[1]).toBeCloseTo(0, 9);
    expect(buildScene(model({ buildings: [] })).origin).toEqual([0, 0]);
  });

  it('carries the asking deposit (months) onto the unit, null without an office row', () => {
    const s = buildScene(model({ officeUnits: [{ unit_id: 'u1', office_status: 'available', unit_type: 'suite', asking_deposit: 6 } as unknown as OfficeUnit] }));
    const units = s.towers[0].floors.flatMap((f) => f.units);
    expect(units.find((u) => u.id === 'u1')?.askingDeposit).toBe(6);
    const none = buildScene(model({ officeUnits: [] })).towers[0].floors.flatMap((f) => f.units);
    const bare = none.find((u) => u.id === 'u1');
    expect(bare).toBeDefined();
    expect(bare!.askingDeposit).toBeNull();
  });

  it('turns a footprint into a CCW ring in metres', () => {
    const t = buildScene(model()).towers[0];
    expect(polygonArea(t.ring)).toBeCloseTo(800, 9);
    expect(isCCW(t.ring)).toBe(true);
  });

  it('stacks floors by level and floor height', () => {
    const t = buildScene(model()).towers[0];
    expect(t.floors.map((f) => f.label)).toEqual(['G', '1', '2']);
    expect(t.floors.map((f) => f.z)).toEqual([4, 8, 12]);
    expect(t.height).toBe(12);
  });

  it('ignores negative levels', () => {
    const t = buildScene(model()).towers[0];
    expect(t.floors.some((f) => f.level < 0)).toBe(false);
  });

  it('maps a unit shape from floor-plan pixels to metres with its office status', () => {
    const u = buildScene(model()).towers[0].floors[1].units[0];
    expect(u.status).toBe('notice');
    // site = ring bbox 0..40 × 0..20 m plus 20 m → centre (20, 10), which becomes the origin
    expect(u.poly).toEqual([[-20, -10], [0, -10], [0, 10], [-20, 10]]);
  });

  it('centres the scene on the site so the camera orbits the compound', () => {
    const s = buildScene(model());
    const xs = s.site.map((p) => p[0]);
    const ys = s.site.map((p) => p[1]);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(0, 9);
    expect((Math.min(...ys) + Math.max(...ys)) / 2).toBeCloseTo(0, 9);
  });

  it('keeps empty floors and drops shapeless units', () => {
    const top = buildScene(model()).towers[0].floors[2];
    expect(top.units).toHaveLength(0);
    expect(top.tally.total).toBe(0);
  });

  it('skips towers without a footprint or floors', () => {
    const noFootprint = model({ buildings: [{ ...model().buildings[0], footprint: null }] });
    expect(buildScene(noFootprint).towers).toHaveLength(0);
    expect(buildScene(model({ floors: [] })).towers).toHaveLength(0);
  });
});

const ofl = (floorId: string, h: number | null): OfficeFloor =>
  ({ floor_id: floorId, project_id: 'p1', company_id: 'c1', description: null, lettable_area_sqft: null, floor_height_m: h, updated_at: '' });

describe('per-floor outlines and heights', () => {
  it('leaves a tower without overrides as one slab at the old heights', () => {
    const t = buildScene(model()).towers[0];
    expect(t.floors.map((f) => [f.z0, f.z])).toEqual([[0, 4], [4, 8], [8, 12]]);
    expect(t.height).toBe(12);
    const slabs = slabsOf(t);
    expect(slabs).toHaveLength(1);
    expect([slabs[0].z0, slabs[0].z1]).toEqual([0, 12]);
  });

  it('stacks own floor heights', () => {
    const t = buildScene(model({ officeFloors: [ofl('f0', 5), ofl('f1', 5)] })).towers[0];
    expect(t.floors.map((f) => f.z)).toEqual([5, 10, 14]);
    expect(t.height).toBe(14);
  });

  it("uses a floor's own outline", () => {
    const floors = [floor('f0', 0), floor('f1', 1), { ...floor('f2', 2), outline: [[0, 0], [5, 0], [5, 5], [0, 5]] } as Floor];
    const t = buildScene(model({ floors })).towers[0];
    const b = bbox(t.floors[2].ring);
    expect([b.x1 - b.x0, b.y1 - b.y0]).toEqual([10, 10]);
    expect(isCCW(t.floors[2].ring)).toBe(true);
    expect(slabsOf(t)).toHaveLength(2);
  });

  it("maps units onto their floor's own outline", () => {
    const floors = [floor('f0', 0), floor('f1', 1), { ...floor('f2', 2), outline: [[0, 0], [5, 0], [5, 5], [0, 5]] } as Floor];
    const shapes = [{ id: 's2', unit_id: 'u2', floor_id: 'f2', company_id: 'c1', polygon: [[0, 0], [20, 0], [20, 10], [0, 10]], is_primary: true, created_at: '', updated_at: '' } as UnitShape];
    const f2 = buildScene(model({ floors, shapes })).towers[0].floors[2];
    expect(bbox(f2.units[0].poly)).toEqual(bbox(f2.ring));
  });
});

describe('buildScene landscaping (roads and trees)', () => {
  // Default model: the 20 × 10 px footprint at 2 m/px is 40 × 20 m; the site adds 20 m all round
  // (x -20..60, y -20..40 m), and its centre (20, 10) becomes the origin.
  it('reads stored roads into metres, centred like the site, and credits their source', () => {
    const s = buildScene(model({
      office: { project_id: 'p1', company_id: 'c1', site_m_per_px: 2, amenities: null, updated_at: '', site_roads: { source: 'osm', roads: [{ k: 'main', p: [[0, 5], [20, 5]] }] } } as OfficeProject,
    }));
    expect(s.roadsSource).toBe('osm');
    expect(s.roads).toEqual([{ kind: 'main', line: [[-20, 0], [20, 0]] }]);
  });

  it('draws one perimeter road when the project has no road data', () => {
    const s = buildScene(model());
    expect(s.roadsSource).toBeNull();
    expect(s.roads).toHaveLength(1);
    const { x0, y0, x1, y1 } = bbox(s.site);
    for (const [x, y] of s.roads[0].line) {
      expect(x).toBeGreaterThan(x0);
      expect(x).toBeLessThan(x1);
      expect(y).toBeGreaterThan(y0);
      expect(y).toBeLessThan(y1);
    }
  });

  it('ignores broken road data instead of failing', () => {
    const s = buildScene(model({
      office: { project_id: 'p1', company_id: 'c1', site_m_per_px: 2, amenities: null, updated_at: '', site_roads: 'not roads' } as OfficeProject,
    }));
    expect(s.roadsSource).toBeNull();
    expect(s.roads).toHaveLength(1); // falls back to the perimeter road
  });

  it('plants trees in the site, clear of the buildings, the same on every build', () => {
    const big = model({ project: { id: 'p1', name: 'Demo Park', site_plan_width: 100, site_plan_height: 80 } as unknown as Project });
    const s = buildScene(big);
    expect(s.trees.length).toBeGreaterThan(0);
    expect(buildScene(big).trees).toEqual(s.trees);
    const site = bbox(s.site);
    const tower = bbox(s.towers[0].ring);
    for (const t of s.trees) {
      expect(t.x).toBeGreaterThan(site.x0);
      expect(t.x).toBeLessThan(site.x1);
      expect(t.y).toBeGreaterThan(site.y0);
      expect(t.y).toBeLessThan(site.y1);
      const outside = t.x < tower.x0 - 6 || t.x > tower.x1 + 6 || t.y < tower.y0 - 6 || t.y > tower.y1 + 6;
      expect(outside).toBe(true);
    }
  });

  // Review I3: stored roads are clipped to the site, and absurd coordinates cannot stall the render.
  it('clips stored roads to the site, even absurd ones, and stays fast', () => {
    const t0 = performance.now();
    const s = buildScene(model({
      office: { project_id: 'p1', company_id: 'c1', site_m_per_px: 2, amenities: null, updated_at: '', site_roads: { source: 'osm', roads: [{ k: 'main', p: [[10, 5], [1e9, 1e9]] }, { k: 'street', p: [[500, 500], [900, 900]] }] } } as OfficeProject,
    }));
    expect(performance.now() - t0).toBeLessThan(300);
    const { x0, y0, x1, y1 } = bbox(s.site);
    expect(s.roads).toHaveLength(1);
    for (const r of s.roads) for (const [x, y] of r.line) {
      expect(x).toBeGreaterThanOrEqual(x0 - 1e-9);
      expect(x).toBeLessThanOrEqual(x1 + 1e-9);
      expect(y).toBeGreaterThanOrEqual(y0 - 1e-9);
      expect(y).toBeLessThanOrEqual(y1 + 1e-9);
    }
  });

  it('has no roads or trees when there is no site at all', () => {
    const s = buildScene(model({ buildings: [] }));
    expect(s.site).toEqual([]);
    expect(s.roads).toEqual([]);
    expect(s.trees).toEqual([]);
    expect(s.roadsSource).toBeNull();
  });
});
