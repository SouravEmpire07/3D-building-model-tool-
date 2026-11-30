import type { GeoBounds } from '@/types/db';
import type { Pt } from './geometry';
import { groundUnderCentre, type Camera } from './projection';
import type { Scene } from './scene';

/**
 * The View in Map page's coordinate frame (design 2026-12-01 §2).
 *
 * Our scene is in site metres, centred on the site box. The street map (MapLibre, Web Mercator) draws its ground
 * evenly in every direction only in its own metres, so the page converts the scene ONCE into "map metres": the
 * Mercator distance from the scene origin, scaled to metres at the origin's latitude. Heights stay true metres
 * (MapLibre scales altitude the same way there). For Manyata, whose seed measured a degree of latitude as 110 540 m
 * where the map uses 111 319.49 m, this is a ~0.7 % north–south stretch; without it towers sit up to ~7 px off.
 *
 * Chain: scene metres → site px ((x + ox)/k, (y + oy)/k) → lng/lat (linear in the north-up box, as
 * lib/geo.ts siteToLngLat) → Mercator → map metres. `toLngLat` is the exact inverse.
 */

export const EARTH_CIRCUMFERENCE = 40075016.686;

export type MapFrameInput = {
  /** The project's north-up box over its whole site frame (`projects.geo_bounds`). */
  geo: GeoBounds;
  /** The site frame in pixels (`site_plan_width` x `site_plan_height`). */
  sitePx: { w: number; h: number };
  /** Metres per site pixel. */
  k: number;
  /** `Scene.origin`: the site-metre point the scene put at its origin. */
  origin: Pt;
};

export type MapFrame = {
  /** Latitude of the scene origin; map metres are measured at it. */
  refLat: number;
  /** Scene metres → map metres. */
  toMap(p: Pt): Pt;
  /** Map metres → [lng, lat]. */
  toLngLat(p: Pt): [number, number];
};

export type MapCam = { center: [number, number]; zoom: number; bearing: number; pitch: number };

type Placeable = { geo_bounds: GeoBounds | null; site_plan_width: number | null; site_plan_height: number | null };

/**
 * Whether a project can be shown on the map: a proper north-up box and a site frame size. The one rule for both the
 * View in Map button (enabled or greyed out) and the page (404 otherwise).
 */
export function hasMapPosition<T extends Placeable>(
  p: T,
): p is T & { geo_bounds: GeoBounds; site_plan_width: number; site_plan_height: number } {
  const g = p.geo_bounds;
  return !!g
    && [g.west, g.east, g.south, g.north].every((v) => typeof v === 'number' && Number.isFinite(v))
    && g.east > g.west && g.north > g.south
    && !!p.site_plan_width && p.site_plan_width > 0
    && !!p.site_plan_height && p.site_plan_height > 0;
}

const RAD = Math.PI / 180;
const mercX = (lng: number) => (lng + 180) / 360;
const mercY = (lat: number) => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / Math.PI) / 2;
const lngOf = (mx: number) => mx * 360 - 180;
const latOf = (my: number) => (2 * Math.atan(Math.exp((1 - 2 * my) * Math.PI)) - Math.PI / 2) / RAD;

export function makeMapFrame(i: MapFrameInput): MapFrame {
  const { geo, sitePx, k, origin } = i;
  const lngLatOf = (p: Pt): [number, number] => {
    const x = (p[0] + origin[0]) / k;
    const y = (p[1] + origin[1]) / k;
    return [geo.west + (x / sitePx.w) * (geo.east - geo.west), geo.north - (y / sitePx.h) * (geo.north - geo.south)];
  };
  const [lng0, lat0] = lngLatOf([0, 0]);
  const mx0 = mercX(lng0);
  const my0 = mercY(lat0);
  const metresPerUnit = EARTH_CIRCUMFERENCE * Math.cos(lat0 * RAD);
  return {
    refLat: lat0,
    toMap(p) {
      const [lng, lat] = lngLatOf(p);
      return [(mercX(lng) - mx0) * metresPerUnit, (mercY(lat) - my0) * metresPerUnit];
    },
    toLngLat(p) {
      return [lngOf(mx0 + p[0] / metresPerUnit), latOf(my0 + p[1] / metresPerUnit)];
    },
  };
}

/** The scene with every ground point in map metres; heights, sizes, ids and statuses untouched. */
export function sceneToMapFrame(scene: Scene, f: MapFrame): Scene {
  const ring = (r: Pt[]) => r.map((p) => f.toMap(p));
  return {
    ...scene,
    origin: [0, 0],
    site: ring(scene.site),
    towers: scene.towers.map((t) => ({
      ...t,
      ring: ring(t.ring),
      floors: t.floors.map((fl) => ({ ...fl, ring: ring(fl.ring), units: fl.units.map((u) => ({ ...u, poly: ring(u.poly) })) })),
    })),
    roads: scene.roads.map((r) => ({ ...r, line: ring(r.line) })),
    trees: scene.trees.map((t) => {
      const [x, y] = f.toMap([t.x, t.y]);
      return { ...t, x, y };
    }),
  };
}

/**
 * MapLibre's camera for one of ours (scene already in map metres). Our camera has no perspective; the map is given
 * a 0.1° lens to match (components/office/map/parallel-map.ts), so only the centre, scale and angles carry over.
 */
export function mapCamera(cam: Camera, f: MapFrame): MapCam {
  return {
    center: f.toLngLat(groundUnderCentre(cam)),
    // px per map metre = 512 · 2^zoom / (C · cos φ0): map metres are fixed at φ0, wherever the centre has panned to.
    zoom: Math.log2((cam.zoom * EARTH_CIRCUMFERENCE * Math.cos(f.refLat * RAD)) / 512),
    bearing: (-cam.yaw * 180) / Math.PI,
    pitch: 90 - (cam.elev * 180) / Math.PI,
  };
}
