import type { Building, Facing, Floor, Project, Unit, UnitShape, UnitStatus } from '@/types/db';
import { FACINGS } from '@/types/db';
import type { BuildingWithFloors } from '@/lib/queries';

/**
 * Shared shapes for the public plan viewer.
 *
 * A "surface" is one image the viewer can show polygons on: the project site
 * plan (plots, and any building footprints) or a single floor plan. The
 * viewer is one component over `surface + shapes`; the selector just swaps
 * the surface.
 */

export const SITE_SURFACE_ID = 'site';

interface SurfaceBase {
  /** Human label for the header and selector. */
  label: string;
  imageUrl: string | null;
  /**
   * The AUTHORING pixel space of the polygons (site_plan_width/height or
   * plan_width/height). The viewer maps this box onto the image's measured
   * natural box, so a replaced file with different dimensions still lines up.
   */
  width: number;
  height: number;
}

export type SiteSurface = SurfaceBase & { kind: 'site'; id: typeof SITE_SURFACE_ID };
export type FloorSurface = SurfaceBase & {
  kind: 'floor';
  id: string; // floor.id
  building: BuildingWithFloors;
  floor: Floor;
};
export type Surface = SiteSurface | FloorSurface;

export interface ViewerFilters {
  status: string; // 'all' | UnitStatus
  bedrooms: string; // 'all' | '1' | '2' | …
  type: string; // 'all' | type_label
  facing: string; // 'all' | Facing
  area: string; // 'all' | area-band key (see FilterBar.areaBucketKey)
  /** [min, max] in ₹. [0, Infinity] means no price filter. */
  price: [number, number];
}

export const DEFAULT_FILTERS: ViewerFilters = {
  status: 'all',
  bedrooms: 'all',
  type: 'all',
  facing: 'all',
  area: 'all',
  price: [0, Infinity],
};

export interface PlanTransform {
  scale: number;
  x: number;
  y: number;
  pitch: number;
  bearing: number;
}

export function buildingLabel(b: Building): string {
  return b.kind === 'tower' && !/^tower\b/i.test(b.name) ? `Tower ${b.name}` : b.name;
}

/** Does this shape belong on this surface? floor_id null ⇒ the site plan. */
export function shapeOnSurface(shape: UnitShape, surface: Surface): boolean {
  return surface.kind === 'site' ? shape.floor_id === null : shape.floor_id === surface.id;
}

/**
 * Every surface a project can show, in selector order: the site plan first
 * (when it carries shapes, is a plotted project, or there is nothing else),
 * then each sellable building's floors bottom-up.
 */
export function buildSurfaces(
  project: Project,
  buildings: BuildingWithFloors[],
  shapes: UnitShape[],
): Surface[] {
  const sellable = buildings.filter((b) => b.is_sellable);
  const list = sellable.length ? sellable : buildings;

  const floors: FloorSurface[] = [];
  for (const b of list) {
    for (const f of b.floors) {
      floors.push({
        kind: 'floor',
        id: f.id,
        label: `${buildingLabel(b)} · Floor ${f.label}`,
        building: b,
        floor: f,
        imageUrl: f.plan_image_url,
        width: f.plan_width || 1200,
        height: f.plan_height || 800,
      });
    }
  }

  const siteShapes = shapes.some((s) => s.floor_id === null);
  const showSite = project.kind === 'plotted' || siteShapes || floors.length === 0;

  const site: SiteSurface[] = showSite
    ? [{
        kind: 'site',
        id: SITE_SURFACE_ID,
        label: 'Site plan',
        imageUrl: project.site_plan_image_url,
        width: project.site_plan_width || 2000,
        height: project.site_plan_height || 1400,
      }]
    : [];

  return [...site, ...floors];
}

/** The surface to open on: the site plan when present, else the first floor with an image. */
export function defaultSurface(surfaces: Surface[]): Surface | null {
  return (
    surfaces.find((s) => s.kind === 'site') ??
    surfaces.find((s) => s.imageUrl) ??
    surfaces[0] ??
    null
  );
}

// ── Filters: facets, matching, formatting ───────────────────────────────
//
// Bedrooms/type/facing/area are pure AND filters on the unit's own fields, so
// they mean the same thing on every surface. Facets are built from the WHOLE
// project's units (not just the surface on screen) so the filter panel stays
// stable while the buyer moves between towers and floors.

// Area is bucketed into fixed 250 sqft bands anchored at 0 (0–250, 251–500, …)
// so band edges never shift as the unit mix changes; only occupied bands show.
const AREA_STEP = 250;

/** 0-based band index as a string; null when the unit has no usable area. */
export function areaBucketKey(area: number | null | undefined): string | null {
  const n = Number(area);
  if (area == null || !Number.isFinite(n) || n <= 0) return null;
  return String(Math.ceil(n / AREA_STEP) - 1);
}

export function areaBucketLabel(key: string): string {
  const b = Number(key);
  const lower = b <= 0 ? 0 : b * AREA_STEP + 1;
  const upper = (b + 1) * AREA_STEP;
  return `${lower.toLocaleString('en-IN')}–${upper.toLocaleString('en-IN')} ft²`;
}

export function sortAreaBuckets(keys: string[]): string[] {
  return [...keys].sort((a, b) => Number(a) - Number(b));
}

// Price uses a real range slider, not buckets. The ceiling is the highest
// price rounded up to a clean step so the thumbs always land on round values.
function nicePriceStep(maxPrice: number): number {
  if (maxPrice >= 1e7) return 5e5; // >= Rs 1 Cr -> Rs 5 L steps
  if (maxPrice >= 1e6) return 1e5; // >= Rs 10 L -> Rs 1 L steps
  if (maxPrice >= 1e5) return 1e4; // >= Rs 1 L  -> Rs 10 K steps
  return 1e3;
}

export function priceScale(rawMax: number): { ceil: number; step: number } {
  if (!Number.isFinite(rawMax) || rawMax <= 0) return { ceil: 0, step: 1 };
  const step = nicePriceStep(rawMax);
  return { ceil: Math.ceil(rawMax / step) * step, step };
}

function trimZeros(s: string): string {
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

/** Indian short form for the compact slider labels: Rs 91.5 L, Rs 2.91 Cr. */
export function formatPriceShort(n: number): string {
  if (!Number.isFinite(n)) return '—';
  if (n >= 1e7) return `₹${trimZeros((n / 1e7).toFixed(2))} Cr`;
  if (n >= 1e5) return `₹${trimZeros((n / 1e5).toFixed(2))} L`;
  if (n >= 1e3) return `₹${Math.round(n / 1e3)}K`;
  return `₹${Math.round(n)}`;
}

export interface FilterFacets {
  bedrooms: string[]; // numeric strings, sorted ascending
  types: string[];
  facings: Facing[]; // canonical compass order
  areas: string[]; // bucket keys, sorted ascending
  priceCeil: number;
  priceStep: number;
}

export function buildFacets(units: Unit[]): FilterFacets {
  const bedrooms = new Set<string>();
  const types = new Set<string>();
  const facings = new Set<Facing>();
  const areas = new Set<string>();
  let maxPrice = 0;

  for (const u of units) {
    if (u.bedrooms != null) bedrooms.add(String(u.bedrooms));
    if (u.type_label) types.add(u.type_label);
    if (u.facing) facings.add(u.facing);
    const bucket = areaBucketKey(u.area_sqft);
    if (bucket) areas.add(bucket);
    if (u.total_price != null) maxPrice = Math.max(maxPrice, Number(u.total_price));
  }

  const { ceil, step } = priceScale(maxPrice);
  return {
    bedrooms: [...bedrooms].sort((a, b) => Number(a) - Number(b)),
    types: [...types].sort((a, b) => a.localeCompare(b)),
    facings: FACINGS.filter((f) => facings.has(f)),
    areas: sortAreaBuckets([...areas]),
    priceCeil: ceil,
    priceStep: step,
  };
}

/** Effective status lets a live realtime update be checked without mutating the unit. */
export function matchesFilters(unit: Unit, filters: ViewerFilters, effectiveStatus?: UnitStatus): boolean {
  const status = effectiveStatus ?? unit.status;
  if (filters.status !== 'all' && status !== filters.status) return false;
  if (filters.bedrooms !== 'all' && String(unit.bedrooms ?? '') !== filters.bedrooms) return false;
  if (filters.type !== 'all' && unit.type_label !== filters.type) return false;
  if (filters.facing !== 'all' && unit.facing !== filters.facing) return false;
  if (filters.area !== 'all' && areaBucketKey(unit.area_sqft) !== filters.area) return false;
  const price = Number(unit.total_price) || 0;
  if (price < filters.price[0] || price > filters.price[1]) return false;
  return true;
}

export function isAnyFilterActive(filters: ViewerFilters, priceCeil: number): boolean {
  return (
    filters.status !== 'all' ||
    filters.bedrooms !== 'all' ||
    filters.type !== 'all' ||
    filters.facing !== 'all' ||
    filters.area !== 'all' ||
    filters.price[0] > 0 ||
    (priceCeil > 0 && Number.isFinite(filters.price[1]) && filters.price[1] < priceCeil)
  );
}
