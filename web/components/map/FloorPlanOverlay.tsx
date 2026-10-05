'use client';

import { useEffect, useRef } from 'react';
import type { ImageSource, Map as MlMap } from 'maplibre-gl';
import type { Building, Floor, Project } from '@/types/db';
import { floorToLngLat, levelAltitude } from '@/lib/geo';
import { FLOOR_STACK } from './altitude';
import {
  attachElevatedPlan,
  type ElevatedPlanConfig,
  type ElevatedPlanHandle,
  type PlanCorners,
} from './elevated-plan-layer';

/**
 * The selected floor's plan, composited onto its building's footprint at true
 * geographic orientation AND at the floor's true height.
 *
 * This is the frame the whole map view exists for: a buyer looking at the plan
 * of their floor, sitting on the earth where the tower actually stands, north
 * where north actually is, at the storey they would actually live on. Facing,
 * sunlight and "how high up am I" stop being claims in a brochure and become
 * things you can see at once.
 *
 * ORIENTATION — where the correctness comes from, and its one limit:
 *   `floorToLngLat` maps floor-plan pixels through the building's footprint
 *   bounding box and then through `projects.geo_bounds`. geo_bounds is an
 *   axis-aligned lat/lng box, so the site plan is NORTH-UP by construction:
 *   image top = north, +x = east. The four corners handed to the layer are the
 *   corners of the plan's own pixel box put through that same projection, so
 *   the raster lands exactly where the unit polygons land — there is no second,
 *   drifting transform to keep in step.
 *   The limit: geo_bounds carries no rotation, so a site plan drawn at an angle
 *   cannot be corrected here. It must be fixed where it is authored.
 *
 * TWO RENDERERS, ONE PICTURE. Normally the plan is a textured quad drawn at
 * `levelAltitude()` by our own MapLibre custom layer (`elevated-plan-layer`).
 * If that cannot draw — no GL program, a texture the driver rejects, an image
 * that never arrives — it says so once, and the plan falls back to MapLibre's
 * ordinary ground-draped image source. The parent then flattens the REST of the
 * floor view to match (plates on the ground, no cut stump, camera straight
 * down), because a plan on the grass under plates floating 90 m up would be
 * worse than either honest answer.
 */

const FLAT_IDS = {
  source: 'floorplan-image',
  raster: 'floorplan-raster',
} as const;

interface Props {
  map: MlMap | null;
  project: Project;
  building: Building | null;
  floor: Floor | null;
  /** True while a floor is open. The plan is drawn nowhere else. */
  active: boolean;
  /** Draw on the ground instead of at altitude — the degraded path. */
  flat: boolean;
  /** Raised once, with the floor that failed, so the parent can flatten. */
  onFallback: (floorId: string) => void;
  /** The elevated quad is inserted below this layer, i.e. under the plates. */
  beforeId?: string;
  /** The flat raster is inserted below this one instead. */
  flatBeforeId?: string;
}

/** Top-left, top-right, bottom-right, bottom-left — the order both renderers want. */
function planCorners(project: Project, building: Building, floor: Floor): PlanCorners | null {
  // Same fallbacks as lib/geo.ts, so the raster box and the polygon box agree
  // even for a floor whose plan dimensions were never measured.
  const w = floor.plan_width || 1200;
  const h = floor.plan_height || 800;
  try {
    return [
      floorToLngLat(project, building, floor, 0, 0),
      floorToLngLat(project, building, floor, w, 0),
      floorToLngLat(project, building, floor, w, h),
      floorToLngLat(project, building, floor, 0, h),
    ];
  } catch {
    // No footprint and no outline, or an ungeoreferenced project: nothing to
    // draw. The parent still renders the floor's units.
    return null;
  }
}

export default function FloorPlanOverlay({
  map, project, building, floor, active, flat, onFallback, beforeId, flatBeforeId,
}: Props) {
  const url = active ? floor?.plan_image_url ?? null : null;
  const corners = map && active && building && floor && url
    ? planCorners(project, building, floor)
    : null;
  // Re-runs on the actual geometry, not on object identity.
  const cornerKey = corners ? corners.map((c) => c.join(',')).join('|') : '';
  const altitude = building && floor && !flat
    ? levelAltitude(building, floor.level) + FLOOR_STACK.plan
    : 0;

  const config: ElevatedPlanConfig | null = url && corners
    ? { imageUrl: url, corners, altitude }
    : null;
  const configRef = useRef(config);
  configRef.current = config;

  // The failure report names the floor it belongs to, so returning to a good
  // floor gets a fresh attempt rather than inheriting a bad one's verdict.
  const failRef = useRef<() => void>(() => {});
  failRef.current = () => { if (floor) onFallback(floor.id); };

  const handle = useRef<ElevatedPlanHandle | null>(null);
  const elevated = Boolean(map && config && !flat);

  // ── the plan at altitude ───────────────────────────────────────────────
  useEffect(() => {
    if (!map || !elevated) return;
    const cfg = configRef.current;
    if (!cfg) return;
    const live = attachElevatedPlan(map, cfg, {
      beforeId,
      onFail: () => failRef.current(),
    });
    handle.current = live;
    return () => {
      handle.current = null;
      live.remove();
    };
  }, [map, elevated, beforeId]);

  // Kept separate so changing floor swaps the texture on the SAME GL program
  // instead of tearing the layer down and rebuilding it.
  useEffect(() => {
    const cfg = configRef.current;
    if (!handle.current || !cfg) return;
    handle.current.update(cfg);
    // `cornerKey` stands in for `corners`, a fresh array every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, cornerKey, altitude]);

  // ── the flat fallback ──────────────────────────────────────────────────
  useEffect(() => {
    if (!map || !flat || !url || !corners) return;
    const ids = FLAT_IDS;
    let removed = false;

    const install = () => {
      if (removed || !map.getStyle()) return;
      const existing = map.getSource(ids.source) as ImageSource | undefined;
      if (existing) {
        existing.updateImage({ url, coordinates: corners });
        return;
      }
      map.addSource(ids.source, { type: 'image', url, coordinates: corners });
      map.addLayer({
        id: ids.raster,
        type: 'raster',
        source: ids.source,
        paint: {
          'raster-opacity': 0,
          'raster-fade-duration': 0,
          'raster-opacity-transition': { duration: 520, delay: 0 },
          // A plan is line art: sharpening it slightly keeps walls crisp once
          // the basemap under it has been graded down.
          'raster-contrast': 0.12,
        },
      }, flatBeforeId && map.getLayer(flatBeforeId) ? flatBeforeId : undefined);
      // Next frame, so the 0-opacity mount is committed and the change animates.
      requestAnimationFrame(() => {
        if (removed || !map.getLayer(ids.raster)) return;
        map.setPaintProperty(ids.raster, 'raster-opacity', 0.96);
      });
    };

    if (map.getStyle()) install();
    else map.once('style.load', install);

    return () => {
      removed = true;
      try {
        map.off('style.load', install);
        if (map.getLayer(ids.raster)) map.removeLayer(ids.raster);
        if (map.getSource(ids.source)) map.removeSource(ids.source);
      } catch {
        // The map was torn down first — nothing left to tidy.
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, flat, url, cornerKey, flatBeforeId]);

  return null;
}
