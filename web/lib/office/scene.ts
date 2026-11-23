import type { OfficeFitOut, OfficeModel, OfficeRentBasis, OfficeStatus, OfficeUnitType } from '@/types/office';
import { bbox, ensureCCW, scalePoly, translatePoly, type Pt } from './geometry';
import { floorTally, type Tally } from './status';

/**
 * Database rows → a drawable scene, in metres. Pure, so it runs on the server
 * and the scene is handed to the client viewer as plain data.
 *
 * Rules (docs/managed-office/05, "Scale and blank grids"):
 * - site-plan pixels × office_projects.site_m_per_px = metres; y points down.
 * - a floor plan's pixel space maps onto its building footprint's bounding box.
 * - only levels ≥ 0 are drawn: basements are below the ground plate.
 * - a tower with no footprint or no drawable floor is left out, not an error.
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
  availableFrom: string | null;
  fitOut: OfficeFitOut | null;
};

export type SceneFloor = { id: string; level: number; label: string; z: number; units: SceneUnit[]; tally: Tally };

export type SceneTower = {
  id: string;
  name: string;
  blockName: string | null;
  ring: Pt[];
  height: number;
  floorH: number;
  floors: SceneFloor[];
};

export type Scene = { name: string; site: Pt[]; towers: SceneTower[] };

const DEFAULT_FLOOR_H = 3.2;
const SITE_MARGIN_M = 20;

export function buildScene(m: OfficeModel): Scene {
  const k = Number(m.office.site_m_per_px) || 1;
  const blockName = new Map(m.blocks.map((b) => [b.id, b.name]));
  const officeUnit = new Map(m.officeUnits.map((o) => [o.unit_id, o]));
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
    const box = bbox(footprintPx);
    const floorH = Number(b.floor_height_m) || DEFAULT_FLOOR_H;
    const levels = m.floors
      .filter((f) => f.building_id === b.id && f.level >= 0)
      .sort((x, y) => x.level - y.level);
    if (levels.length === 0) continue;

    const floors: SceneFloor[] = levels.map((f) => {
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
          availableFrom: o?.available_from ?? null,
          fitOut: o?.fit_out ?? null,
        });
      }
      return {
        id: f.id,
        level: f.level,
        label: f.label,
        z: (f.level + 1) * floorH,
        units,
        tally: floorTally(units.map((u) => u.status)),
      };
    });

    towers.push({
      id: b.id,
      name: b.name,
      blockName: b.block_id ? blockName.get(b.block_id) ?? null : null,
      ring: ensureCCW(scalePoly(footprintPx, k)),
      height: (levels[levels.length - 1].level + 1) * floorH,
      floorH,
      floors,
    });
  }

  // The camera orbits the world origin, so put the site's centre there:
  // otherwise one drag swings the compound around its corner and off-screen.
  const site = siteOf(m, towers, k);
  if (site.length === 0) return { name: m.project.name, site, towers };
  const sb = bbox(site);
  const cx = (sb.x0 + sb.x1) / 2;
  const cy = (sb.y0 + sb.y1) / 2;
  const shift = (p: Pt[]) => translatePoly(p, -cx, -cy);
  return {
    name: m.project.name,
    site: shift(site),
    towers: towers.map((t) => ({
      ...t,
      ring: shift(t.ring),
      floors: t.floors.map((f) => ({ ...f, units: f.units.map((u) => ({ ...u, poly: shift(u.poly) })) })),
    })),
  };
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
