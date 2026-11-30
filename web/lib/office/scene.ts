import type { OfficeFitOut, OfficeModel, OfficeRentBasis, OfficeStatus, OfficeUnitType } from '@/types/office';
import { bbox, ensureCCW, scalePoly, translatePoly, type Pt } from './geometry';
import { clipRoads, parseRoads, perimeterRoad, plantTrees, type Road, type Tree } from './landscape';
import { floorTally, type Tally } from './status';

/**
 * Database rows → a drawable scene, in metres. Pure, so it runs on the server
 * and the scene is handed to the client viewer as plain data.
 *
 * Rules (docs/managed-office/05, "Scale and blank grids"):
 * - site-plan pixels × office_projects.site_m_per_px = metres; y points down.
 * - every floor has its own ring: its own outline (floors.outline) or, when it
 *   has none, the tower footprint; its plan's pixel space maps onto that ring's
 *   bounding box.
 * - floors stack at their own heights (office_floors.floor_height_m, else the
 *   tower's floor height), bottom to top from the ground.
 * - only levels ≥ 0 are drawn: basements are below the ground plate.
 * - a tower with no footprint or no drawable floor is left out, not an error.
 * - landscaping (design 2026-11-27): roads from office_projects.site_roads (site
 *   pixels, read by `parseRoads`), else one generated perimeter road when there
 *   is a tower; trees planted once here, clear of every outline and road.
 */

export type SceneUnit = {
  id: string;
  identifier: string;
  status: OfficeStatus;
  poly: Pt[];
  areaSqft: number;
  unitType: OfficeUnitType;
  seatCapacity: number | null;
  askingRent: number | null;
  askingRentBasis: OfficeRentBasis | null;
  /** Months of rent (P8). */
  askingDeposit: number | null;
  availableFrom: string | null;
  fitOut: OfficeFitOut | null;
};

export type SceneFloor = {
  id: string;
  level: number;
  label: string;
  /** This floor's outline in metres (own outline, else the tower's base). */
  ring: Pt[];
  /** Bottom and top altitude in metres. */
  z0: number;
  z: number;
  units: SceneUnit[];
  tally: Tally;
};

export type SceneTower = {
  id: string;
  name: string;
  blockName: string | null;
  ring: Pt[];
  height: number;
  floorH: number;
  floors: SceneFloor[];
};

export type Scene = {
  name: string;
  /** The site-metre point placed at the origin (the site box centre); [0, 0] for an empty site. */
  origin: Pt;
  site: Pt[];
  towers: SceneTower[];
  /** Road centre lines in metres, centred like everything else. */
  roads: Road[];
  trees: Tree[];
  /** Where the roads came from, for the credit line; null for the generated perimeter road. */
  roadsSource: 'osm' | null;
};

const DEFAULT_FLOOR_H = 3.2;
const SITE_MARGIN_M = 20;

export function buildScene(m: OfficeModel): Scene {
  const k = Number(m.office.site_m_per_px) || 1;
  const blockName = new Map(m.blocks.map((b) => [b.id, b.name]));
  const officeUnit = new Map(m.officeUnits.map((o) => [o.unit_id, o]));
  const ownHeight = new Map((m.officeFloors ?? []).map((o) => [o.floor_id, Number(o.floor_height_m) || 0]));
  const unitsByFloor = new Map<string, typeof m.units>();
  for (const u of m.units) {
    if (!u.floor_id) continue;
    const list = unitsByFloor.get(u.floor_id) ?? [];
    list.push(u);
    unitsByFloor.set(u.floor_id, list);
  }
  const shapeFor = new Map<string, Pt[]>();
  for (const s of m.shapes) {
    const key = `${s.unit_id}:${s.floor_id ?? ''}`;
    if (s.is_primary || !shapeFor.has(key)) shapeFor.set(key, s.polygon as Pt[]);
  }

  const towers: SceneTower[] = [];
  for (const b of m.buildings) {
    if (!b.footprint || b.footprint.length < 3) continue;
    const footprintPx = b.footprint as Pt[];
    const floorH = Number(b.floor_height_m) || DEFAULT_FLOOR_H;
    const levels = m.floors
      .filter((f) => f.building_id === b.id && f.level >= 0)
      .sort((x, y) => x.level - y.level);
    if (levels.length === 0) continue;

    let top = 0;
    const floors: SceneFloor[] = levels.map((f) => {
      const own = f.outline as Pt[] | null;
      const ringPx = own && own.length >= 3 ? own : footprintPx;
      const box = bbox(ringPx);
      const z0 = top;
      top = z0 + (ownHeight.get(f.id) || floorH);
      const sx = f.plan_width ? (box.x1 - box.x0) / f.plan_width : 1;
      const sy = f.plan_height ? (box.y1 - box.y0) / f.plan_height : 1;
      const units: SceneUnit[] = [];
      for (const u of unitsByFloor.get(f.id) ?? []) {
        const shape = shapeFor.get(`${u.id}:${f.id}`);
        if (!shape) continue;
        const o = officeUnit.get(u.id);
        units.push({
          id: u.id,
          identifier: u.identifier,
          status: o?.office_status ?? 'available',
          poly: shape.map(([x, y]) => [(box.x0 + x * sx) * k, (box.y0 + y * sy) * k] as Pt),
          areaSqft: Number(u.area_sqft) || 0,
          unitType: o?.unit_type ?? 'suite',
          seatCapacity: o?.seat_capacity ?? null,
          askingRent: o?.asking_rent ?? null,
          askingRentBasis: o?.asking_rent_basis ?? null,
          askingDeposit: o?.asking_deposit ?? null,
          availableFrom: o?.available_from ?? null,
          fitOut: o?.fit_out ?? null,
        });
      }
      return {
        id: f.id,
        level: f.level,
        label: f.label,
        ring: ensureCCW(scalePoly(ringPx, k)),
        z0,
        z: top,
        units,
        tally: floorTally(units.map((u) => u.status)),
      };
    });

    towers.push({
      id: b.id,
      name: b.name,
      blockName: b.block_id ? blockName.get(b.block_id) ?? null : null,
      ring: ensureCCW(scalePoly(footprintPx, k)),
      height: top,
      floorH,
      floors,
    });
  }

  // The camera orbits the world origin, so put the site's centre there:
  // otherwise one drag swings the compound around its corner and off-screen.
  const site = siteOf(m, towers, k);
  if (site.length === 0) return { name: m.project.name, origin: [0, 0], site, towers, roads: [], trees: [], roadsSource: null };
  const sb = bbox(site);
  const cx = (sb.x0 + sb.x1) / 2;
  const cy = (sb.y0 + sb.y1) / 2;
  const shift = (p: Pt[]) => translatePoly(p, -cx, -cy);
  const shiftedTowers = towers.map((t) => ({
    ...t,
    ring: shift(t.ring),
    floors: t.floors.map((f) => ({ ...f, ring: shift(f.ring), units: f.units.map((u) => ({ ...u, poly: shift(u.poly) })) })),
  }));

  // Stored roads are clipped to the site (it is always a rectangle); a road wholly outside it is dropped.
  const parsed = parseRoads(m.office.site_roads, k);
  const stored = clipRoads(parsed.roads, sb);
  const fallback = stored.length === 0 && towers.length > 0 ? perimeterRoad(site, outlinesOf(towers)) : null;
  const roads = (stored.length ? stored : fallback ? [fallback] : [])
    .map((r) => ({ kind: r.kind, line: shift(r.line) }));
  const shiftedSite = shift(site);
  return {
    name: m.project.name,
    origin: [cx, cy],
    site: shiftedSite,
    towers: shiftedTowers,
    roads,
    trees: plantTrees(shiftedSite, outlinesOf(shiftedTowers), roads, m.project.id),
    roadsSource: stored.length ? parsed.source : null,
  };
}

/** Every distinct outline a tree must keep clear of: footprints and floors with their own outline. */
function outlinesOf(towers: SceneTower[]): Pt[][] {
  const seen = new Set<string>();
  const out: Pt[][] = [];
  for (const t of towers) {
    for (const ring of [t.ring, ...t.floors.map((f) => f.ring)]) {
      const key = ring.map((p) => `${p[0]},${p[1]}`).join(';');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(ring);
    }
  }
  return out;
}

function siteOf(m: OfficeModel, towers: SceneTower[], k: number): Pt[] {
  const w = m.project.site_plan_width;
  const h = m.project.site_plan_height;
  if (w && h) return [[0, 0], [w * k, 0], [w * k, h * k], [0, h * k]];
  if (towers.length === 0) return [];
  const all = towers.flatMap((t) => t.ring);
  const { x0, y0, x1, y1 } = bbox(all);
  const g = SITE_MARGIN_M;
  return [[x0 - g, y0 - g], [x1 + g, y0 - g], [x1 + g, y1 + g], [x0 - g, y1 + g]];
}
