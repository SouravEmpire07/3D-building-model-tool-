'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import maplibregl, { type ExpressionSpecification, type Map as MlMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Building, Floor, Landmark, Project, Unit, UnitShape } from '@/types/db';
import { STATUS_COLOR, STATUS_LABEL } from '@/types/db';
import type { BuildingWithFloors } from '@/lib/queries';
import {
  bboxOf, buildingHeight, closeRing, floorToLngLat, footprintCentre, levelAltitude, siteToLngLat,
  type LngLat,
} from '@/lib/geo';
import { inr } from '@/lib/format';
import { attachSitePlanLayer, type SitePlanLayerHandle } from '@/lib/map/site-plan-layer';
import { fetchReach, type Reach, type RouteLine } from '@/lib/map/landmark-routing';
import LandmarkLayer from './LandmarkLayer';
import LandmarkRoute from './LandmarkRoute';
import NearbyPanel from './NearbyPanel';
import CutSection from './CutSection';
import FloorPlanOverlay from './FloorPlanOverlay';
import FacingBadges, { type FacingAnchor } from './FacingBadges';
import UnitRail, { UnitSummary } from './UnitRail';
import { FLOOR_PITCH, FLOOR_STACK, liftedCamera } from './altitude';
import { SELECT_COLOR } from './map-theme';
import './map-chrome.css';

const MASS = '#9aa3b1';

interface Props {
  project: Project;
  buildings: BuildingWithFloors[];
  units: Unit[];
  shapes: UnitShape[];
  /** Company-wide points of interest. Empty is the normal case — render nothing. */
  landmarks?: Landmark[];
  /** The developer's own mark, which reads first in the top-left corner. */
  brand?: { name: string; logoUrl: string | null };
  maptilerKey: string;
}

const NO_LANDMARKS: Landmark[] = [];

type View =
  | { kind: 'map' }
  | { kind: 'site' }
  // A plotted unit selected on the flat site-plan overlay — no tower/floor
  // involved, so it's its own branch rather than nested under 'floor'.
  | { kind: 'plot'; unit: Unit }
  | { kind: 'building'; building: BuildingWithFloors }
  | { kind: 'floor'; building: BuildingWithFloors; floor: Floor; unit?: Unit };

/**
 * HOW A FLOOR IS PRESENTED — one thing, not two.
 *
 * This used to be a Plan / Section toggle, and the only reason it existed was a
 * MapLibre limitation: a raster source is draped on the ground, so the plan
 * drawing could not be lifted to the floor's height. "Plan" was the drawing on
 * the grass; "Section" was the plates at true altitude with no drawing under
 * them. Each answered half the question and neither was the picture a buyer
 * wants.
 *
 * The custom WebGL layer removed that limitation, so the two halves are now one
 * frame: the tower cut at the selected level, the mass below left standing, the
 * shell above removed, the floor's own plan drawn at its real altitude on the
 * cut, and the unit plates as a low translucent ledge ON the plan. Bearing
 * stays 0 so the facing badges still mean what they say.
 *
 * ONE control survives, and it is a CAMERA control, not a mode: `topDown`
 * flattens the tilt to look straight down. Same scene either way — but a plan
 * read at an angle is a plan you are mentally un-rotating, and the moment a
 * buyer wants to compare it with the printed sheet in their hand they want it
 * square. The tilt is what shows the height; straight down is what shows the
 * plan. Both are worth having, and neither changes what is drawn.
 */

// feature-state on the slab source drives both the flat and the extruded plate,
// so a selection made anywhere paints the same way in both.
const IS_SELECTED: ExpressionSpecification = ['boolean', ['feature-state', 'selected'], false];
const IS_HOVERED: ExpressionSpecification = ['boolean', ['feature-state', 'hover'], false];

export default function ProjectMap({
  project, buildings, units, shapes, landmarks = NO_LANDMARKS, brand, maptilerKey,
}: Props) {
  const holder = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const siteLayerRef = useRef<SitePlanLayerHandle | null>(null);
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<View>({ kind: 'map' });
  const [topDown, setTopDown] = useState(false);
  /**
   * The one floor whose plan could not be drawn at altitude. Held per floor, so
   * a bad image does not condemn the rest of the tower, and so returning to a
   * known-bad floor does not retry it forever.
   */
  const [flatFloorId, setFlatFloorId] = useState<string | null>(null);
  const [tint, setTint] = useState(false);
  const [hoverUnitId, setHoverUnitId] = useState<string | null>(null);
  const [hoverFloorId, setHoverFloorId] = useState<string | null>(null);
  const [activeLandmarkId, setActiveLandmarkId] = useState<string | null>(null);
  const [reach, setReach] = useState<Map<string, Reach>>(() => new Map());
  const [reachLoading, setReachLoading] = useState(landmarks.length > 0);
  const hasPlots = useMemo(() => shapes.some((s) => s.floor_id === null), [shapes]);

  const georeferenced = Boolean(project.geo_bounds && project.site_plan_width && project.site_plan_height);

  const unitsByFloor = useMemo(() => {
    const m = new Map<string, Unit[]>();
    units.forEach((u) => {
      if (!u.floor_id) return;
      const list = m.get(u.floor_id) ?? [];
      list.push(u);
      m.set(u.floor_id, list);
    });
    return m;
  }, [units]);

  const unitById = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  // The map's own handlers are installed once and must not read a stale map.
  const unitByIdRef = useRef(unitById);
  unitByIdRef.current = unitById;
  // Read by callbacks that must not close over a stale view (and must not put a
  // side effect inside a setState updater, which StrictMode runs twice).
  const viewRef = useRef(view);
  viewRef.current = view;

  const shapesByFloor = useMemo(() => {
    const m = new Map<string, { unit: Unit; polygon: UnitShape['polygon'] }[]>();
    shapes.forEach((s) => {
      if (!s.floor_id) return;
      const u = unitById.get(s.unit_id);
      if (!u) return;
      const list = m.get(s.floor_id) ?? [];
      list.push({ unit: u, polygon: s.polygon });
      m.set(s.floor_id, list);
    });
    return m;
  }, [shapes, unitById]);

  /** Units drawn on more than one surface — a duplex, and worth saying so. */
  const duplexIds = useMemo(() => {
    const seen = new Map<string, number>();
    shapes.forEach((s) => seen.set(s.unit_id, (seen.get(s.unit_id) ?? 0) + 1));
    return new Set([...seen].filter(([, n]) => n > 1).map(([id]) => id));
  }, [shapes]);

  const unitsOfBuilding = useCallback(
    (b: Building) => units.filter((u) => u.building_id === b.id),
    [units],
  );

  const tintOf = useCallback((b: Building) => {
    const list = unitsOfBuilding(b);
    if (!list.length) return MASS;
    const ratio = list.filter((u) => u.status === 'available').length / list.length;
    if (ratio === 0) return STATUS_COLOR.sold;
    if (ratio < 0.34) return STATUS_COLOR.negotiation;
    return STATUS_COLOR.available;
  }, [unitsOfBuilding]);

  const selectedBuilding = view.kind === 'building' || view.kind === 'floor' ? view.building : null;
  const selectedFloor = view.kind === 'floor' ? view.floor : null;
  const selectedUnit = view.kind === 'floor' ? view.unit : view.kind === 'plot' ? view.unit : undefined;
  const selectedUnitId = selectedUnit?.id ?? null;
  /** This floor's plan could not be drawn at altitude, so the view is on the ground. */
  const planFlat = selectedFloor !== null && flatFloorId === selectedFloor.id;
  /** The height everything in the floor view is drawn at. Zero in the flat fallback. */
  const floorAlt = selectedBuilding && selectedFloor && !planFlat
    ? levelAltitude(selectedBuilding, selectedFloor.level)
    : 0;

  // ── sources ────────────────────────────────────────────────────────────
  const buildingsGeoJSON = useCallback(() => ({
    type: 'FeatureCollection' as const,
    features: buildings
      .filter((b) => b.footprint && b.footprint.length >= 3)
      .map((b) => ({
        type: 'Feature' as const,
        properties: {
          bid: b.id,
          name: b.name,
          height: buildingHeight(b, b.floors.length),
          colour: tint ? tintOf(b) : MASS,
          selected: view.kind !== 'map' && 'building' in view && view.building.id === b.id ? 1 : 0,
        },
        geometry: {
          type: 'Polygon' as const,
          coordinates: [closeRing(b.footprint!.map((p) => siteToLngLat(project, p[0], p[1])) as LngLat[])],
        },
      })),
  }), [buildings, project, tint, tintOf, view]);

  const slabGeoJSON = useCallback(() => {
    if (view.kind !== 'floor') return { type: 'FeatureCollection' as const, features: [] };
    const { building, floor } = view;
    // The plates sit ON the plan, a low ledge above it: high enough to read as
    // objects, low enough that the drawing shows through and does not slide out
    // from under them at a tilt (see FLOOR_STACK). In the flat fallback they
    // are drawn by the 2D fill layers instead and these numbers go unused.
    const flat = flatFloorId === floor.id;
    const altitude = flat ? 0 : levelAltitude(building, floor.level);
    const base = flat ? 0.2 : altitude + FLOOR_STACK.plateBase;
    const top = flat ? 1.2 : altitude + FLOOR_STACK.plateTop;
    const list = shapesByFloor.get(floor.id) ?? [];
    try {
      return {
        type: 'FeatureCollection' as const,
        features: list.map(({ unit, polygon }) => ({
          type: 'Feature' as const,
          properties: {
            uid: unit.id,
            colour: STATUS_COLOR[unit.status],
            base,
            top,
          },
          geometry: {
            type: 'Polygon' as const,
            coordinates: [closeRing(
              polygon.map((p) => floorToLngLat(project, building, floor, p[0], p[1])) as LngLat[],
            )],
          },
        })),
      };
    } catch {
      // A building with neither a footprint nor a floor outline has no pixel
      // box to project through. An empty plate is a poor screen; a thrown
      // projection is a blank site.
      return { type: 'FeatureCollection' as const, features: [] };
    }
  }, [view, flatFloorId, shapesByFloor, project]);

  /** One unit lit, one hovered — cleared wholesale so no stale state survives. */
  const applySlabState = useCallback((map: MlMap) => {
    if (!map.getSource('slab')) return;
    map.removeFeatureState({ source: 'slab' });
    if (selectedUnitId) map.setFeatureState({ source: 'slab', id: selectedUnitId }, { selected: true });
    if (hoverUnitId && hoverUnitId !== selectedUnitId) {
      map.setFeatureState({ source: 'slab', id: hoverUnitId }, { hover: true });
    }
  }, [selectedUnitId, hoverUnitId]);

  const selectUnit = useCallback((u: Unit | null) => {
    setView((v) => (v.kind === 'floor' ? { ...v, unit: u ?? undefined } : v));
  }, []);

  // ── init ───────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!holder.current || mapRef.current || !georeferenced) return;
    if (project.latitude == null || project.longitude == null) return;

    const map = new maplibregl.Map({
      container: holder.current,
      style: {
        version: 8,
        sources: {
          base: {
            type: 'raster',
            tiles: [`https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=${maptilerKey}`],
            tileSize: 256,
            attribution: '&copy; MapTiler &copy; OpenStreetMap contributors',
          },
        },
        layers: [{
          id: 'base',
          type: 'raster',
          source: 'base',
          // The basemap is GRADED BY ZOOM rather than swapped for a dark style:
          // out at neighbourhood range it stays legible, because street and
          // locality names are half of what a buyer is reading there; as the
          // camera closes on the site it dims to a stage so the developer's own
          // render is the brightest thing on screen.
          paint: {
            'raster-saturation': ['interpolate', ['linear'], ['zoom'], 15.4, -0.1, 17.2, -0.5],
            'raster-brightness-max': ['interpolate', ['linear'], ['zoom'], 15.4, 0.97, 17.2, 0.52],
            'raster-contrast': ['interpolate', ['linear'], ['zoom'], 15.4, 0, 17.2, 0.12],
          },
        }],
      },
      center: [project.longitude, project.latitude],
      zoom: 15.1,
      pitch: 0,
      bearing: -18,
      attributionControl: { compact: true },
    });
    mapRef.current = map;

    map.on('load', () => {
      map.addSource('bld', { type: 'geojson', data: buildingsGeoJSON() });
      // promoteId makes the unit id the feature id, which is what lets a pick
      // made in the list light the plate through feature-state.
      map.addSource('slab', { type: 'geojson', data: slabGeoJSON(), promoteId: 'uid' });

      // Towers fade in as you approach, so the map never pops.
      map.addLayer({
        id: 'bld-3d', type: 'fill-extrusion', source: 'bld',
        paint: {
          'fill-extrusion-color': ['get', 'colour'],
          'fill-extrusion-height': ['get', 'height'],
          'fill-extrusion-base': 0,
          'fill-extrusion-vertical-gradient': true,
          'fill-extrusion-opacity': ['interpolate', ['linear'], ['zoom'], 15.0, 0, 16.6, 0.92],
        },
      });
      map.addLayer({
        id: 'bld-outline', type: 'line', source: 'bld',
        paint: {
          'line-color': '#5b6675',
          'line-width': ['case', ['==', ['get', 'selected'], 1], 2.2, 0.7],
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 15.0, 0, 16.6, 0.75],
        },
      });
      // Two readings of ONE source. The extruded plates at altitude are the
      // normal one; the flat pair below is what a floor falls back to when its
      // plan could not be drawn at height. Only one set is ever visible.
      map.addLayer({
        id: 'slab-fill', type: 'fill', source: 'slab',
        layout: { visibility: 'none' },
        paint: {
          'fill-color': ['case', IS_SELECTED, SELECT_COLOR, ['get', 'colour']],
          'fill-opacity': ['case', IS_SELECTED, 0.68, IS_HOVERED, 0.5, 0.3],
        },
      });
      map.addLayer({
        id: 'slab-line', type: 'line', source: 'slab',
        layout: { visibility: 'none', 'line-join': 'round' },
        paint: {
          'line-color': ['case', IS_SELECTED, SELECT_COLOR, ['get', 'colour']],
          'line-width': ['case', IS_SELECTED, 2.8, IS_HOVERED, 1.9, 1.1],
          'line-opacity': 0.94,
        },
      });
      map.addLayer({
        id: 'slab-3d', type: 'fill-extrusion', source: 'slab',
        paint: {
          'fill-extrusion-color': ['case', IS_SELECTED, SELECT_COLOR, ['get', 'colour']],
          'fill-extrusion-base': ['get', 'base'],
          // The selected home stands proud of its neighbours and a hovered one
          // lifts a little, so both survive a shallow camera angle.
          // `fill-extrusion-opacity` is NOT data-driven in MapLibre, so height
          // and colour are the only two channels a feature-state can move.
          'fill-extrusion-height': [
            'case',
            IS_SELECTED, ['+', ['get', 'top'], FLOOR_STACK.plateSelectedLift],
            IS_HOVERED, ['+', ['get', 'top'], FLOOR_STACK.plateHoverLift],
            ['get', 'top'],
          ],
          // Translucent on purpose: these ride ON the plan drawing and the
          // drawing has to read through them. Opaque plates would hide the very
          // thing the layer below was built to show.
          'fill-extrusion-opacity': 0.5,
        },
      });

      map.on('click', 'bld-3d', (e) => {
        const bid = e.features?.[0]?.properties?.bid as string | undefined;
        const b = buildings.find((x) => x.id === bid);
        if (b) enterBuilding(b);
      });
      for (const id of ['slab-3d', 'slab-fill'] as const) {
        map.on('click', id, (e) => {
          const uid = e.features?.[0]?.properties?.uid as string | undefined;
          const u = uid ? unitByIdRef.current.get(uid) : undefined;
          if (u) selectUnit(u);
        });
        map.on('mousemove', id, (e) => {
          const uid = e.features?.[0]?.properties?.uid as string | undefined;
          if (uid) setHoverUnitId((prev) => (prev === uid ? prev : uid));
        });
      }
      for (const id of ['bld-3d', 'slab-3d', 'slab-fill']) {
        map.on('mouseenter', id, () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', id, () => {
          map.getCanvas().style.cursor = '';
          setHoverUnitId(null);
        });
      }

      // A plotted project has no towers, so its inventory has no other
      // representation on this map — the raster + plot polygons ARE its
      // markup. Inserted before 'bld-3d' so towers still draw above the flat
      // plan when both exist (mixed developments). No-op (raster still
      // shows, but an empty plot collection) when there are no floor_id=null
      // shapes, so this is safe to attach unconditionally.
      siteLayerRef.current = attachSitePlanLayer(map, {
        project, units, shapes,
        onUnitClick: (u) => setView({ kind: 'plot', unit: u }),
        beforeId: 'bld-3d',
      });

      setReady(true);
    });

    return () => {
      siteLayerRef.current?.remove();
      siteLayerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
    // Intentionally mount-once: handlers read the latest state via refs/setState.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [georeferenced]);

  // ── keep sources in step with state ────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    (map.getSource('bld') as maplibregl.GeoJSONSource | undefined)?.setData(buildingsGeoJSON());
    (map.getSource('slab') as maplibregl.GeoJSONSource | undefined)?.setData(slabGeoJSON());
    siteLayerRef.current?.update(units, shapes);
    siteLayerRef.current?.setSelected(view.kind === 'plot' ? view.unit.id : null);

    // Entering a tower REMOVES its shell rather than fading it: a translucent
    // fill-extrusion still writes depth, so a see-through tower would silently
    // occlude the floor slab inside it. The outline stays for context.
    if (view.kind === 'floor') {
      map.setFilter('bld-3d', ['!=', ['get', 'bid'], view.building.id]);
    } else {
      map.setFilter('bld-3d', null);
    }

    // The plates are extruded at the floor's altitude. Only when the plan has
    // fallen back to the ground do the flat 2D layers take over — and then they
    // are the whole floor view, exactly as the old Plan mode was.
    const onFloor = view.kind === 'floor';
    const flat = onFloor && flatFloorId === view.floor.id;
    const planUnder = onFloor && !flat && Boolean(view.floor.plan_image_url);
    for (const id of ['slab-fill', 'slab-line']) {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, 'visibility', onFloor && flat ? 'visible' : 'none');
      }
    }
    if (map.getLayer('slab-3d')) {
      map.setLayoutProperty('slab-3d', 'visibility', onFloor && !flat ? 'visible' : 'none');
      // See-through only when there is a drawing underneath worth seeing. A
      // level with no plan uploaded has nothing below the plates, so they go
      // near-solid and read as the floor itself.
      map.setPaintProperty('slab-3d', 'fill-extrusion-opacity', planUnder ? 0.5 : 0.92);
    }
  }, [view, flatFloorId, tint, ready, buildingsGeoJSON, slabGeoJSON, units, shapes]);

  // Selection is its own effect: hovering a plate must not push a whole new
  // FeatureCollection at the map. `slabGeoJSON` is in the deps because a data
  // swap is exactly when the state has to be reapplied.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    applySlabState(map);
  }, [ready, applySlabState, slabGeoJSON]);

  // ── navigation ─────────────────────────────────────────────────────────
  const flyToSite = useCallback(() => {
    const map = mapRef.current;
    setView({ kind: 'site' });
    if (map && project.latitude != null && project.longitude != null) {
      map.flyTo({
        center: [project.longitude, project.latitude],
        zoom: 17.1, pitch: 58, bearing: -18, duration: 2400,
      });
    }
  }, [project]);

  const enterBuilding = useCallback((b: BuildingWithFloors) => {
    const map = mapRef.current;
    // A drawn route belongs to the neighbourhood view, not to the inside of a
    // tower — leaving it up would orphan a line the panel can no longer clear.
    setActiveLandmarkId(null);
    setView({ kind: 'building', building: b });
    const centre = footprintCentre(project, b);
    if (map && centre) map.flyTo({ center: centre, zoom: 17.9, pitch: 62, duration: 1400 });
  }, [project]);

  /**
   * Frames one floor at the height it is drawn at.
   *
   * `cameraForBounds` answers for the GROUND, which is the wrong plane once the
   * floor is 90 m up: the lifted plan is both nearer the camera (bigger) and
   * off the camera's axis (it climbs the screen, straight off the top on a
   * phone). `liftedCamera` corrects both exactly — see components/map/altitude.
   * Bearing stays 0 in every case: a plan you have to mentally un-rotate
   * answers nothing about facing, and the badges have to mean what they say.
   */
  const frameFloor = useCallback((
    b: BuildingWithFloors,
    f: Floor,
    opts: { flat: boolean; topDown: boolean },
  ) => {
    const map = mapRef.current;
    if (!map) return;
    const pitch = opts.topDown ? 0 : FLOOR_PITCH;
    const altitude = opts.flat ? 0 : levelAltitude(b, f.level);
    // Same fallback chain as lib/geo.ts, so the camera frames exactly the box
    // the plan and the plates were projected into.
    const outline = b.footprint ?? f.outline;

    if (outline && outline.length >= 3) {
      const bb = bboxOf(outline);
      const bounds = new maplibregl.LngLatBounds(
        siteToLngLat(project, bb.x0, bb.y1),
        siteToLngLat(project, bb.x1, bb.y0),
      );
      const narrow = window.innerWidth < 640;
      const ground = map.cameraForBounds(bounds, {
        padding: narrow
          ? { top: 88, bottom: Math.round(window.innerHeight * 0.46) + 24, left: 104, right: 22 }
          : { top: 104, bottom: 104, left: 160, right: 300 },
        bearing: 0,
        maxZoom: 20.5,
      });
      if (ground?.center != null && ground.zoom != null) {
        const at = maplibregl.LngLat.convert(ground.center);
        const lifted = liftedCamera(map, [at.lng, at.lat], ground.zoom, altitude, pitch);
        map.easeTo({
          center: lifted.center,
          zoom: lifted.zoom,
          bearing: 0,
          pitch,
          duration: 1200,
        });
        return;
      }
    }

    // Degenerate bounds, or a building with no footprint at all.
    const centre = footprintCentre(project, b);
    const fallbackZoom = 18.3;
    const lifted = centre
      ? liftedCamera(map, centre, fallbackZoom, altitude, pitch)
      : { center: null, zoom: fallbackZoom };
    map.easeTo({
      ...(lifted.center ? { center: lifted.center } : {}),
      zoom: lifted.zoom, bearing: 0, pitch, duration: 1100,
    });
  }, [project]);

  const enterFloor = useCallback((b: BuildingWithFloors, f: Floor) => {
    setHoverFloorId(null);
    setView((v) => (
      v.kind === 'floor' && v.floor.id === f.id
        ? { ...v, building: b, floor: f }
        : { kind: 'floor', building: b, floor: f }
    ));
    frameFloor(b, f, { flat: flatFloorId === f.id, topDown });
  }, [frameFloor, flatFloorId, topDown]);

  /** The camera control, not a mode: same scene, looked at square or tilted. */
  const toggleTopDown = useCallback(() => {
    const next = !topDown;
    setTopDown(next);
    if (view.kind === 'floor') {
      frameFloor(view.building, view.floor, {
        flat: flatFloorId === view.floor.id,
        topDown: next,
      });
    }
  }, [topDown, view, flatFloorId, frameFloor]);

  /**
   * The plan could not be drawn at altitude for this floor. Drop the WHOLE
   * floor view to the ground — plates flat, no cut stump, camera square — so
   * the picture stays coherent instead of leaving a drawing on the grass under
   * plates floating ninety metres up.
   */
  const fallToGround = useCallback((floorId: string) => {
    setFlatFloorId(floorId);
    // A ground-level plan is read square, so the tilt goes with it.
    setTopDown(true);
    const v = viewRef.current;
    if (v.kind === 'floor' && v.floor.id === floorId) {
      frameFloor(v.building, v.floor, { flat: true, topDown: true });
    }
  }, [frameFloor]);

  const backToMap = useCallback(() => {
    const map = mapRef.current;
    setView({ kind: 'map' });
    if (map && project.latitude != null && project.longitude != null) {
      map.flyTo({
        center: [project.longitude, project.latitude],
        zoom: 15.1, pitch: 0, duration: 1600,
      });
    }
  }, [project]);

  // ── landmarks ──────────────────────────────────────────────────────────
  // The map instance as *state* rather than a ref, so the marker/route children
  // mount on the frame the map becomes usable.
  const liveMap = ready ? mapRef.current : null;

  const origin = useMemo(
    () => (project.latitude != null && project.longitude != null
      ? { lat: Number(project.latitude), lng: Number(project.longitude) }
      : null),
    [project.latitude, project.longitude],
  );

  const activeLandmark = useMemo(
    () => landmarks.find((l) => l.id === activeLandmarkId) ?? null,
    [landmarks, activeLandmarkId],
  );

  const routeDestinations = useMemo(
    () => (activeLandmark
      ? [{
          id: activeLandmark.id,
          lat: Number(activeLandmark.latitude),
          lng: Number(activeLandmark.longitude),
        }]
      : []),
    [activeLandmark],
  );

  // ONE table request for the whole list — twenty landmarks, one round trip.
  // It resolves even when the router is down (straight-line, flagged approx),
  // so there is no error branch to render.
  useEffect(() => {
    if (!origin || landmarks.length === 0) { setReachLoading(false); return; }
    const ctl = new AbortController();
    let live = true;
    setReachLoading(true);
    fetchReach(
      origin,
      landmarks.map((l) => ({ id: l.id, lat: Number(l.latitude), lng: Number(l.longitude) })),
      ctl.signal,
    )
      .then((result) => { if (live) setReach(result); })
      .finally(() => { if (live) setReachLoading(false); });
    return () => { live = false; ctl.abort(); };
  }, [origin, landmarks]);

  const selectLandmark = useCallback((landmark: Landmark | null) => {
    setActiveLandmarkId(landmark?.id ?? null);
    // Routing is a neighbourhood question; step back out of a tower to answer it.
    setView((v) => (landmark && (v.kind === 'building' || v.kind === 'floor') ? { kind: 'map' } : v));
  }, []);

  const handleRoutes = useCallback((routes: RouteLine[]) => {
    // The drawn route is the more precise number — adopt it, unless it fell back
    // to a straight line and the table had already given us a real driving one.
    setReach((prev) => {
      const next = new Map(prev);
      for (const r of routes) {
        const had = prev.get(r.id);
        if (r.approx && had && !had.approx) continue;
        next.set(r.id, { km: r.km, minutes: r.minutes, approx: r.approx });
      }
      return next;
    });

    const map = mapRef.current;
    if (!map) return;
    const bounds = new maplibregl.LngLatBounds();
    let any = false;
    for (const r of routes) for (const c of r.coords) { bounds.extend(c); any = true; }
    if (origin) { bounds.extend([origin.lng, origin.lat]); any = true; }
    if (!any) return;
    const narrow = window.innerWidth < 640;
    map.fitBounds(bounds, {
      // Leave room for the panel: a bottom sheet on a phone, a left rail above it.
      padding: narrow
        ? { top: 76, bottom: 140, left: 26, right: 26 }
        : { top: 84, bottom: 84, left: 300, right: 280 },
      pitch: 0,
      maxZoom: 15.6,
      duration: 1200,
    });
  }, [origin]);

  // ── project pin ────────────────────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || project.latitude == null || project.longitude == null) return;
    const el = document.createElement('div');
    el.className = 'map-projectpin';
    const avail = units.filter((u) => u.status === 'available').length;
    const inner = document.createElement('div');
    inner.className = 'map-projectpin__inner';
    const dot = document.createElement('span');
    dot.className = 'map-projectpin__dot';
    const meta = document.createElement('span');
    meta.className = 'map-projectpin__meta';
    meta.textContent = `${avail} available`;
    inner.append(dot, document.createTextNode(project.name), meta);
    el.appendChild(inner);
    el.addEventListener('click', flyToSite);
    const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
      .setLngLat([project.longitude, project.latitude])
      .addTo(map);
    return () => { marker.remove(); };
  }, [ready, project, units, flyToSite]);

  // ── facing badges ──────────────────────────────────────────────────────
  // Placed at the CARDINAL EDGE MIDPOINTS of the selected unit's box, nudged
  // outside it so they sit beside the home rather than on top of the drawing.
  const facingAnchors = useMemo<FacingAnchor[]>(() => {
    if (!ready || !selectedUnit) return [];
    const project4 = (
      poly: UnitShape['polygon'],
      to: (x: number, y: number) => LngLat,
    ): FacingAnchor[] => {
      if (!poly || poly.length < 3) return [];
      const b = bboxOf(poly);
      const cx = (b.x0 + b.x1) / 2;
      const cy = (b.y0 + b.y1) / 2;
      const padX = Math.max(6, (b.x1 - b.x0) * 0.09);
      const padY = Math.max(6, (b.y1 - b.y0) * 0.09);
      // Pixel y runs DOWN, so the smaller y is the NORTH edge. No flip anywhere
      // in v2 — see lib/geo.ts.
      return [
        { dir: 'N', at: to(cx, b.y0 - padY) },
        { dir: 'E', at: to(b.x1 + padX, cy) },
        { dir: 'S', at: to(cx, b.y1 + padY) },
        { dir: 'W', at: to(b.x0 - padX, cy) },
      ];
    };

    try {
      if (view.kind === 'plot') {
        const s = shapes.find((x) => x.unit_id === view.unit.id && x.floor_id === null);
        if (!s) return [];
        return project4(s.polygon, (x, y) => siteToLngLat(project, x, y));
      }
      // A Marker has no altitude, so FacingBadges is handed the floor's height
      // separately and puts each badge on the ground pixel the lifted point
      // projects to. Without that they would sit under the tower.
      if (view.kind === 'floor' && view.unit) {
        const s = shapes.find((x) => x.unit_id === view.unit!.id && x.floor_id === view.floor.id);
        if (!s) return [];
        return project4(s.polygon, (x, y) => floorToLngLat(project, view.building, view.floor, x, y));
      }
    } catch {
      // Not georeferenced, or a building with no footprint — no badges, no crash.
      return [];
    }
    return [];
  }, [ready, selectedUnit, view, shapes, project]);

  if (!georeferenced) {
    return (
      <div className="grid h-full place-items-center p-8 text-center">
        <div className="panel max-w-md p-6">
          <p className="text-[15px] font-semibold">{project.name} isn&rsquo;t on the map yet</p>
          <p className="mt-2 text-[13.5px] text-[color:var(--color-muted)]">
            Set the project&rsquo;s location and site dimensions in the admin, then pin it to the
            map. Until then the plan viewer still works.
          </p>
        </div>
      </div>
    );
  }

  // The Nearby sheet only exists when there is something to put in it. When it
  // does, the other bottom-anchored panels stack above it on a phone; when it
  // doesn't, nothing moves and no empty chrome is left behind.
  const nearbyVisible = Boolean(
    liveMap && origin && landmarks.length > 0
      && view.kind !== 'building' && view.kind !== 'floor',
  );
  const bottomStack = nearbyVisible ? 'bottom-[92px] sm:bottom-3.5' : 'bottom-3.5';

  const totals = { available: units.filter((u) => u.status === 'available').length, total: units.length };
  const sellable = buildings.filter((b) => b.is_sellable);
  const cheapest = units.length ? Math.min(...units.map((u) => Number(u.total_price) || 0)) : 0;
  const inFloor = view.kind === 'floor';
  const railUnits = selectedFloor
    ? [...(unitsByFloor.get(selectedFloor.id) ?? [])].sort((a, b) =>
        a.identifier.localeCompare(b.identifier, undefined, { numeric: true }))
    : [];
  const hoverFloor = hoverFloorId
    ? selectedBuilding?.floors.find((f) => f.id === hoverFloorId) ?? null
    : null;
  const buildingLabel = selectedBuilding
    ? (selectedBuilding.kind === 'tower' ? `Tower ${selectedBuilding.name}` : selectedBuilding.name)
    : '';

  return (
    <div className="map-cinema relative h-full w-full">
      {/*
        Fills the parent by HEIGHT, not by absolute inset. MapLibre adds its own
        `.maplibregl-map { position: relative }` to this node, which has the same
        specificity as Tailwind's `absolute` and lands later in the cascade — so
        `absolute inset-0` silently loses, the element gets no height, and the
        map renders blank. Same trap as the marker classes noted in CLAUDE.md.
      */}
      <div ref={holder} className="h-full w-full" />

      {/* Edge darkening, under every panel by DOM order — see map-chrome.css. */}
      <div className="map-vignette" aria-hidden="true" />

      {/* breadcrumb — the developer's mark leads it */}
      <nav className="panel absolute left-3.5 top-3.5 z-40 flex max-w-[calc(100%_-_28px)] items-center gap-0.5 overflow-x-auto px-2.5 py-2 text-[12.5px] sm:max-w-[min(60vw,660px)]">
        {brand && (
          <span className="map-brand">
            {brand.logoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={brand.logoUrl} alt={brand.name} />
            ) : (
              <span>{brand.name}</span>
            )}
          </span>
        )}
        <Crumb label="Map" onClick={backToMap} current={view.kind === 'map'} />
        <Sep />
        <Crumb
          label={project.name}
          onClick={flyToSite}
          current={view.kind === 'site' || view.kind === 'plot'}
        />
        {selectedBuilding && (
          <>
            <Sep />
            <Crumb
              label={buildingLabel}
              onClick={() => enterBuilding(selectedBuilding)}
              current={view.kind === 'building'}
            />
          </>
        )}
        {selectedFloor && (
          <>
            <Sep />
            <Crumb
              label={`Floor ${selectedFloor.label}`}
              // Back to the whole floor: drop the unit, keep the camera the
              // buyer chose rather than snapping the tilt back.
              onClick={() => {
                selectUnit(null);
                if (selectedBuilding) {
                  frameFloor(selectedBuilding, selectedFloor, { flat: planFlat, topDown });
                }
              }}
              current={inFloor && !selectedUnit}
            />
          </>
        )}
        {selectedUnit && (
          <>
            <Sep />
            <Crumb label={selectedUnit.identifier} current />
          </>
        )}
      </nav>

      {/* project card — the phone gets the name in the breadcrumb instead, so
          this never lands on top of it at 390px */}
      <aside className="panel absolute right-3.5 top-3.5 z-40 hidden w-[246px] p-3.5 sm:block">
        <h1 className="text-[16px] font-semibold tracking-[0.01em]">{project.name}</h1>
        {project.description && (
          <p className="mt-0.5 text-[12px] leading-snug text-[color:var(--color-muted)]">{project.description}</p>
        )}
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 border-t border-[color:var(--color-line-soft)] pt-2.5 text-[12px]">
          {/* A purely plotted project has no buildings at all — the row would
              just read "Buildings: 0", which is noise, not information. */}
          {buildings.length > 0 && (
            <Row k={sellable.length === 1 ? 'Building' : 'Buildings'} v={String(sellable.length)} />
          )}
          <Row k="Homes" v={String(totals.total)} />
          <Row k="Available" v={String(totals.available)} />
          {cheapest > 0 && <Row k="From" v={inr(cheapest)} />}
        </dl>
        {project.rera_number && (
          <p className="mono mt-2.5 break-all text-[9.5px] leading-snug text-[color:var(--color-muted)]">
            RERA {project.rera_number}
          </p>
        )}
      </aside>

      {/* floor selector */}
      {selectedBuilding && selectedBuilding.floors.length > 1 && (
        <aside
          /* Left rail, under the breadcrumb. It used to sit on the right and
             collided with the project card, whose height varies with the
             description. Anchored top AND bottom so its height is derived
             rather than guessed at — and on a phone it stops above the unit
             sheet, which owns the bottom half in floor view. */
          className={`panel absolute left-3.5 top-[62px] z-40 flex flex-col gap-1.5 p-2.5 ${
            inFloor ? 'bottom-[132px] max-sm:bottom-[calc(46dvh_+_22px)]' : 'bottom-[132px]'
          }`}
          onMouseLeave={() => setHoverFloorId(null)}
        >
          <div className="hd text-center">Floor</div>
          <div className="flex flex-col-reverse gap-0.5 overflow-y-auto pr-0.5">
            {selectedBuilding.floors.map((f) => {
              const list = unitsByFloor.get(f.id) ?? [];
              const counts: Partial<Record<Unit['status'], number>> = {};
              list.forEach((u) => { counts[u.status] = (counts[u.status] ?? 0) + 1; });
              const isCurrent = selectedFloor?.id === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => enterFloor(selectedBuilding, f)}
                  // Hovering a floor lights that storey on the standing tower.
                  onMouseEnter={() => setHoverFloorId(f.id)}
                  onFocus={() => setHoverFloorId(f.id)}
                  aria-current={isCurrent}
                  title={list.length ? `${list.filter((u) => u.status === 'available').length} of ${list.length} available` : f.kind}
                  className={`mono grid grid-cols-[26px_46px] items-center gap-[7px] rounded-[5px] px-1.5 py-[3px] text-right text-[11px] font-medium ${
                    isCurrent
                      ? 'bg-[color:var(--color-accent-bg)] text-[color:var(--color-accent)] font-semibold'
                      : 'text-[color:var(--color-muted)] hover:bg-[color:var(--color-paper-2)] hover:text-[color:var(--color-ink)]'
                  }`}
                >
                  <span>{f.label}</span>
                  <span className="flex h-[5px] overflow-hidden rounded-sm bg-[color:var(--color-line)]">
                    {(['available', 'negotiation', 'booked', 'sold', 'blocked'] as const).map((s) =>
                      counts[s] ? (
                        <i key={s} className="block h-full"
                           style={{ width: `${(counts[s]! / list.length) * 100}%`, background: STATUS_COLOR[s] }} />
                      ) : null,
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        </aside>
      )}

      {/* The floor's homes. Selecting here lights the plate on the map, and a
          pick on the map opens the matching row — one selection, two ends. */}
      {inFloor && selectedFloor && selectedBuilding && (
        <UnitRail
          units={railUnits}
          selectedId={selectedUnitId}
          onSelect={selectUnit}
          onHover={setHoverUnitId}
          floorLabel={selectedFloor.label}
          floorCount={selectedBuilding.floors.length}
          buildingLabel={buildingLabel}
          projectSlug={project.slug}
          duplexIds={duplexIds}
          topDown={topDown}
          onTopDown={toggleTopDown}
          notice={planFlat
            ? 'This floor’s plan could not be drawn in 3D, so the level is shown flat on the ground.'
            : undefined}
        />
      )}

      {/* plotted pick — no tower, no floor, so it gets its own card */}
      {view.kind === 'plot' && (
        <aside className={`panel absolute right-3.5 z-40 w-[248px] p-3.5 ${bottomStack}`}>
          <UnitSummary
            unit={view.unit}
            projectSlug={project.slug}
            duplex={duplexIds.has(view.unit.id)}
            showIdentifier
          />
        </aside>
      )}

      {/* controls — on a phone they ride above the collapsed Nearby sheet, and
          step aside entirely while a unit card or the floor sheet is open (they
          would collide on a 390px screen). */}
      <div
        className={`panel absolute left-3.5 z-40 flex max-w-[252px] flex-col gap-2.5 p-3 ${bottomStack} ${
          selectedUnit || inFloor ? 'max-sm:hidden' : ''
        }`}
      >
        <div>
          <div className="hd mb-1.5">Display</div>
          <button
            type="button"
            onClick={() => setTint((t) => !t)}
            aria-pressed={tint}
            className={`mono rounded-md border px-2.5 py-[5px] text-[11.5px] font-medium ${
              tint
                ? 'border-[color:var(--color-accent)] bg-[color:var(--color-accent-bg)] text-[color:var(--color-accent)] font-semibold'
                : 'border-transparent bg-[color:var(--color-paper-2)] text-[color:var(--color-muted)] hover:text-[color:var(--color-ink)]'
            }`}
          >
            Tint by availability
          </button>
        </div>
        {/* Mouse language — pointless on a touch screen, and it is the tallest
            thing in this panel. */}
        <p className="hidden text-[11.5px] leading-relaxed text-[color:var(--color-muted)] sm:block">
          {inFloor
            ? 'The plan is drawn at the floor’s real height. Pick a home on the right, or click its plate.'
            : selectedBuilding
              ? 'Pick a floor on the left — it lights on the tower. Click it to go inside.'
              : 'Click the pin to fly in, then click a building or plot. Drag to orbit, right-drag to tilt.'}
        </p>
      </div>

      {/* landmarks — pins and the one drawn route both live in the map's own
          overlay, so these render nothing into React's tree. The project's pin
          is drawn above; nothing here ever adds a second one at its coordinate. */}
      <LandmarkLayer
        map={liveMap}
        landmarks={landmarks}
        activeId={activeLandmarkId}
        onSelect={selectLandmark}
      />
      <LandmarkRoute
        map={liveMap}
        origin={origin}
        destinations={routeDestinations}
        onRoutes={handleRoutes}
      />
      {/* Needs a live map to act on. Hidden inside a tower too: the left rail is
          the floor selector's, and "what's nearby" is not the question you are
          asking in there. */}
      {nearbyVisible && (
        <NearbyPanel
          landmarks={landmarks}
          reach={reach}
          loading={reachLoading}
          activeId={activeLandmarkId}
          onSelect={selectLandmark}
        />
      )}

      {/* The three pieces of the drill-down that live in the map's own overlay.
          Each renders null; all they do is own a group of layers.

          Order matters here and it is why the two beforeIds differ. The stump
          goes in under 'slab-fill'; the elevated plan goes in under 'slab-3d',
          i.e. ABOVE the stump and BELOW the plates, which is the order the
          three have to blend in. The flat fallback raster goes back under
          'slab-fill' with the 2D layers it belongs to. */}
      <FloorPlanOverlay
        map={liveMap}
        project={project}
        building={selectedBuilding}
        floor={inFloor ? selectedFloor : null}
        active={inFloor}
        flat={planFlat}
        onFallback={fallToGround}
        beforeId="slab-3d"
        flatBeforeId="slab-fill"
      />
      <CutSection
        map={liveMap}
        project={project}
        building={selectedBuilding}
        floor={inFloor && !planFlat ? selectedFloor : hoverFloor}
        role={inFloor ? (planFlat ? 'none' : 'section') : (hoverFloor ? 'band' : 'none')}
        onBandClick={(f) => selectedBuilding && enterFloor(selectedBuilding, f)}
        beforeId="slab-fill"
      />
      <FacingBadges
        map={liveMap}
        anchors={facingAnchors}
        facing={selectedUnit?.facing ?? null}
        altitude={floorAlt}
      />

      {/* legend — shown whenever something on the map is coloured by status:
          a floor slab (selectedBuilding) or a plotted project's polygons. */}
      {(selectedBuilding || hasPlots) && (
        <div className="panel absolute bottom-3.5 left-1/2 z-40 hidden -translate-x-1/2 gap-3 whitespace-nowrap px-3 py-2 text-[11px] text-[color:var(--color-muted)] xl:flex">
          {(['available', 'negotiation', 'booked', 'sold', 'blocked'] as const).map((s) => (
            <span key={s} className="inline-flex items-center gap-1.5">
              <i className="block h-[7px] w-[7px] rounded-full" style={{ background: STATUS_COLOR[s] }} />
              {STATUS_LABEL[s]}
            </span>
          ))}
          {selectedUnit && (
            <span className="inline-flex items-center gap-1.5 border-l border-[color:var(--color-line-soft)] pl-3">
              <i className="block h-[7px] w-[7px] rounded-full" style={{ background: SELECT_COLOR }} />
              Selected
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function Crumb({ label, onClick, current }: { label: string; onClick?: () => void; current?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      aria-current={current}
      className={`whitespace-nowrap rounded-md px-[7px] py-1 font-medium ${
        current ? 'text-[color:var(--color-ink)] font-semibold' : 'text-[color:var(--color-muted)]'
      } ${onClick ? 'cursor-pointer hover:bg-[color:var(--color-paper-2)] hover:text-[color:var(--color-ink)]' : 'cursor-default'}`}
    >
      {label}
    </button>
  );
}

function Sep() {
  return <span className="text-[11px] text-[color:var(--color-line)]">/</span>;
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt className="text-[color:var(--color-muted)]">{k}</dt>
      <dd className="mono m-0 text-right font-medium">{v}</dd>
    </>
  );
}
