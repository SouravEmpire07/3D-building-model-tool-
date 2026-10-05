'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { GeoJSONSource, Map as MlMap, MapLayerMouseEvent } from 'maplibre-gl';
import type { Floor, Polygon, Project } from '@/types/db';
import type { BuildingWithFloors } from '@/lib/queries';
import { buildingHeight, closeRing, levelAltitude, siteToLngLat, type LngLat } from '@/lib/geo';
import { FLOOR_STACK } from './altitude';
import { SECTION_MASS, SELECT_COLOR } from './map-theme';

/**
 * The tower, cut.
 *
 * Two jobs, one source, because they are the same idea at two altitudes:
 *
 *  'section' — you are INSIDE a floor. The tower's mass BELOW the selected
 *      level is drawn as a solid stump, the floor's PLAN is drawn on top of it
 *      by the elevated custom layer, and the unit plates sit on the plan — so a
 *      buyer sees their home, drawn, among its neighbours, at the height it is
 *      really at. A bright band marks the cut plane itself, a rim just outside
 *      the plan's own edge.
 *
 *  'band' — you are looking AT the tower. One storey lights up in the selection
 *      colour, wrapped a hair outside the shell so it reads as a collar instead
 *      of z-fighting with the wall it sits on. Clicking it opens that floor,
 *      which is the other half of the bidirectional list ↔ 3D selection.
 *
 * WHAT THIS IS NOT: the mass ABOVE the cut is REMOVED, not ghosted. A
 * translucent fill-extrusion still writes depth in MapLibre, so a see-through
 * upper tower would silently occlude the very plate we cut it open to show —
 * the same trap as the shell removal in ProjectMap. MapLibre has no clipping
 * plane, so the true half-model (cut open, far wall still standing) is not
 * available; removing the mass above is the honest approximation.
 */

export const CUT_SECTION_IDS = {
  source: 'sect',
  extrusion: 'sect-3d',
} as const;

export type CutRole = 'none' | 'section' | 'band';

interface Props {
  map: MlMap | null;
  project: Project;
  building: BuildingWithFloors | null;
  /** The floor the tower is cut (or lit) at. */
  floor: Floor | null;
  role: CutRole;
  /** Only fires for the 'band' role — clicking the lit storey opens it. */
  onBandClick?: (floor: Floor) => void;
  beforeId?: string;
}

const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/** Push a ring outward from its own centroid, so it clears the wall it hugs. */
function inflate(poly: Polygon, factor: number): Polygon {
  let cx = 0;
  let cy = 0;
  for (const [x, y] of poly) { cx += x; cy += y; }
  cx /= poly.length;
  cy /= poly.length;
  return poly.map(([x, y]) => [cx + (x - cx) * factor, cy + (y - cy) * factor] as [number, number]);
}

type Feat = GeoJSON.Feature<GeoJSON.Polygon, { base: number; top: number; colour: string }>;

export default function CutSection({
  map, project, building, floor, role, onBandClick, beforeId,
}: Props) {
  // Read through refs so a new handler identity never rebuilds the layer.
  const bandFloor = useRef<Floor | null>(null);
  const onClickRef = useRef(onBandClick);
  onClickRef.current = onBandClick;
  bandFloor.current = role === 'band' ? floor : null;
  const buildRef = useRef<() => GeoJSON.FeatureCollection>(() => EMPTY);

  const build = useCallback((): GeoJSON.FeatureCollection => {
    const outline = building?.footprint ?? floor?.outline ?? null;
    if (!building || !floor || !outline || outline.length < 3 || role === 'none') return EMPTY;

    const ring = (poly: Polygon): LngLat[] =>
      closeRing(poly.map((p) => siteToLngLat(project, p[0], p[1])) as LngLat[]);

    const storey = Number(building.floor_height_m || 3.2);
    const cut = levelAltitude(building, floor.level);
    const features: Feat[] = [];

    if (role === 'section') {
      // Everything below the selected level, solid. A ground floor has nothing
      // below it, so it gets no stump — just the cut plane.
      if (cut > 0.35) {
        features.push({
          type: 'Feature',
          properties: { base: 0, top: cut, colour: SECTION_MASS },
          geometry: { type: 'Polygon', coordinates: [ring(outline)] },
        });
      }
      // The collar's TOP must stay below the plan quad (FLOOR_STACK.plan), or
      // the rim would poke through the drawing it is meant to frame.
      features.push({
        type: 'Feature',
        properties: {
          base: Math.max(0, cut + FLOOR_STACK.bandBottom),
          top: cut + FLOOR_STACK.bandTop,
          colour: SELECT_COLOR,
        },
        geometry: { type: 'Polygon', coordinates: [ring(inflate(outline, 1.012))] },
      });
    } else {
      // Never let the collar float above the roof of the tower it belongs to.
      const shell = buildingHeight(building, building.floors.length);
      const base = Math.min(cut, Math.max(0, shell - storey));
      features.push({
        type: 'Feature',
        properties: { base, top: base + storey, colour: SELECT_COLOR },
        geometry: { type: 'Polygon', coordinates: [ring(inflate(outline, 1.02))] },
      });
    }

    return { type: 'FeatureCollection', features };
  }, [building, floor, project, role]);
  buildRef.current = build;

  // Install once per map: churning the source on every hover would be a lot of
  // work for a highlight.
  useEffect(() => {
    if (!map) return;
    const ids = CUT_SECTION_IDS;
    let removed = false;

    const onClick = (_e: MapLayerMouseEvent) => {
      const f = bandFloor.current;
      if (f) onClickRef.current?.(f);
    };
    const onEnter = () => {
      if (bandFloor.current) map.getCanvas().style.cursor = 'pointer';
    };
    const onLeave = () => { map.getCanvas().style.cursor = ''; };

    const install = () => {
      if (removed || !map.getStyle() || map.getSource(ids.source)) return;
      // Seeded from the ref, not from EMPTY: when the style was still loading
      // the data effect has already run and would not run again.
      map.addSource(ids.source, { type: 'geojson', data: buildRef.current() });
      map.addLayer({
        id: ids.extrusion,
        type: 'fill-extrusion',
        source: ids.source,
        paint: {
          'fill-extrusion-color': ['get', 'colour'],
          'fill-extrusion-base': ['get', 'base'],
          'fill-extrusion-height': ['get', 'top'],
          'fill-extrusion-vertical-gradient': true,
          'fill-extrusion-opacity': 0.96,
        },
      }, beforeId && map.getLayer(beforeId) ? beforeId : undefined);

      map.on('click', ids.extrusion, onClick);
      map.on('mouseenter', ids.extrusion, onEnter);
      map.on('mouseleave', ids.extrusion, onLeave);
    };

    if (map.getStyle()) install();
    else map.once('style.load', install);

    return () => {
      removed = true;
      try {
        map.off('style.load', install);
        map.off('click', ids.extrusion, onClick);
        map.off('mouseenter', ids.extrusion, onEnter);
        map.off('mouseleave', ids.extrusion, onLeave);
        if (map.getLayer(ids.extrusion)) map.removeLayer(ids.extrusion);
        if (map.getSource(ids.source)) map.removeSource(ids.source);
      } catch {
        // Map already gone.
      }
    };
  }, [map, beforeId]);

  useEffect(() => {
    if (!map) return;
    const src = map.getSource(CUT_SECTION_IDS.source) as GeoJSONSource | undefined;
    src?.setData(build());
  }, [map, build]);

  return null;
}
