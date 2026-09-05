import type { Building, Floor, GeoBounds, Polygon, Project } from '@/types/db';

/**
 * The two projections the whole map view rests on.
 *
 * 1. Site-plan pixels → lon/lat, via the project's geo_bounds.
 * 2. Floor-plan pixels → lon/lat, by first mapping the floor plan onto its
 *    building's footprint.
 *
 * The second one exists because unit polygons are authored against a FLOOR
 * plan, which has its own pixel space and no geographic meaning of its own.
 * Without this rule units simply cannot be placed on a map.
 *
 * Pixel y runs DOWNWARD from `north`, matching SVG/CSS/canvas. v1 stored a
 * Leaflet latitude here and every renderer had to flip it; v2 does not.
 */

export type LngLat = [number, number];

export function siteToLngLat(project: Project, x: number, y: number): LngLat {
  const g = project.geo_bounds;
  const w = project.site_plan_width;
  const h = project.site_plan_height;
  if (!g || !w || !h) throw new Error(`project ${project.slug} is not georeferenced`);
  return [
    g.west + (x / w) * (g.east - g.west),
    g.north - (y / h) * (g.north - g.south),
  ];
}

export interface Bbox { x0: number; y0: number; x1: number; y1: number }

export function bboxOf(poly: Polygon): Bbox {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  return {
    x0: Math.min(...xs), x1: Math.max(...xs),
    y0: Math.min(...ys), y1: Math.max(...ys),
  };
}

/**
 * A floor plan's pixel space maps onto its building's footprint bounding box.
 * Falls back to the floor's own outline when the building has no footprint.
 */
export function floorToLngLat(
  project: Project,
  building: Building,
  floor: Pick<Floor, 'plan_width' | 'plan_height' | 'outline'>,
  x: number,
  y: number,
): LngLat {
  const outline = building.footprint ?? floor.outline;
  if (!outline) throw new Error(`building ${building.name} has no footprint`);
  const fb = bboxOf(outline);
  const pw = floor.plan_width || 1200;
  const ph = floor.plan_height || 800;
  return siteToLngLat(
    project,
    fb.x0 + (x / pw) * (fb.x1 - fb.x0),
    fb.y0 + (y / ph) * (fb.y1 - fb.y0),
  );
}

/** GeoJSON rings must close: last point repeats the first. */
export function closeRing(coords: LngLat[]): LngLat[] {
  if (coords.length === 0) return coords;
  const first = coords[0];
  const last = coords[coords.length - 1];
  return first[0] === last[0] && first[1] === last[1] ? coords : [...coords, first];
}

export function buildingHeight(building: Building, floorCount: number): number {
  return floorCount * Number(building.floor_height_m || 3.2);
}

/** Altitude in metres of a given level's slab. */
export function levelAltitude(building: Building, level: number): number {
  return level * Number(building.floor_height_m || 3.2);
}

/** Centre of a footprint, in lon/lat. */
export function footprintCentre(project: Project, building: Building): LngLat | null {
  if (!building.footprint) return null;
  const b = bboxOf(building.footprint);
  return siteToLngLat(project, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
}

/**
 * Derive a geo_bounds box for a project from its centre and a site width in
 * metres. Used by the admin when a project is first georeferenced.
 */
export function deriveGeoBounds(
  latitude: number,
  longitude: number,
  sitePlanWidth: number,
  sitePlanHeight: number,
  metresWide: number,
): GeoBounds {
  const dLon = metresWide / (111_320 * Math.cos((latitude * Math.PI) / 180));
  const dLat = (metresWide * (sitePlanHeight / sitePlanWidth)) / 110_574;
  return {
    west: longitude - dLon / 2,
    east: longitude + dLon / 2,
    south: latitude - dLat / 2,
    north: latitude + dLat / 2,
  };
}
