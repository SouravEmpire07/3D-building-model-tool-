import type {
  ExpressionSpecification, GeoJSONSource, Map as MlMap, MapLayerMouseEvent,
} from 'maplibre-gl';
import type { GeoBounds, Polygon, Project, Unit, UnitShape } from '@/types/db';
import { STATUS_COLOR } from '@/types/db';
import { closeRing, siteToLngLat, type LngLat } from '@/lib/geo';

/**
 * Drapes a plotted project's site plan onto the geo map and draws its plot
 * polygons on top as clickable, hoverable fills.
 *
 * Framework-free on purpose: ProjectMap owns the map and its React lifecycle;
 * this just adds/updates/removes a group of `siteplan-*` sources and layers.
 *
 *  - The image is `map_overlay_image_url` (the transparent cutout) when there
 *    is one, else `site_plan_image_url`. Both share the plan's pixel space, so
 *    `geo_bounds` positions either. Image y runs DOWN, so top-left = (west, north).
 *  - Raster and polygons ride ONE zoom band, 14.4 → 0 to 16.4 → full, so pulling
 *    away dissolves the plan and its plots together rather than leaving bare
 *    polygons floating. The band starts above the zoom the map opens at only by
 *    a little, so at rest the plan is a faint hint that firms up as you fly in.
 *  - Only shapes with `floor_id === null` are drawn: those are the ones authored
 *    on the SITE plan. Floor-plan shapes belong to the tower/slab view.
 *
 * Safe to call before or after the map's `load` event.
 */

export const SITE_PLAN_LAYER_IDS = {
  imageSource: 'siteplan-image',
  raster: 'siteplan-raster',
  plotSource: 'siteplan-plots',
  fill: 'siteplan-fill',
  outline: 'siteplan-outline',
} as const;

const FADE_FROM = 14.4;
const FADE_TO = 16.4;
const FILL_PEAK = 0.32;
const OUTLINE_PEAK = 0.9;
/** Layers mount at 0 and ease up, so installing mid-flight never pops. */
const MOUNT_FADE_MS = 900;
/** Plot corners are softened in PIXEL space before projection (mirrors the plan viewer). */
const CORNER_RADIUS_PX = 13;

const zoomFade = (peak: number | ExpressionSpecification): ExpressionSpecification =>
  ['interpolate', ['linear'], ['zoom'], FADE_FROM, 0, FADE_TO, peak];

const isSelected: ExpressionSpecification = ['boolean', ['feature-state', 'selected'], false];
const isHovered: ExpressionSpecification = ['boolean', ['feature-state', 'hover'], false];

/**
 * MapLibre will not transition a data-driven value (feature-state makes one), so
 * the fill mounts on a zoom-only expression and swaps to this one — same resting
 * value, so the swap is invisible — once the fade has finished.
 */
const fillOpacityMount = zoomFade(FILL_PEAK);
const fillOpacityFinal = zoomFade(['case', isSelected, 0.65, isHovered, 0.55, FILL_PEAK]);
const outlineWidth: ExpressionSpecification = ['case', isSelected, 2.6, 1.2];

export interface SitePlanLayerOptions {
  project: Project;
  units: Unit[];
  shapes: UnitShape[];
  onUnitClick?: (unit: Unit) => void;
  /**
   * Insert the group beneath this layer id when it exists at install time (a
   * route line, say). Otherwise the group goes on top of whatever is there.
   */
  beforeId?: string;
}

export interface SitePlanLayerHandle {
  /** Replace the plot data (status changes, realtime updates, filters). */
  update(units: Unit[], shapes: UnitShape[]): void;
  /** Emphasise every polygon of one unit, or none. */
  setSelected(unitId: string | null): void;
  /** Detach handlers and remove every `siteplan-*` layer and source. Idempotent. */
  remove(): void;
}

const NOOP_HANDLE: SitePlanLayerHandle = { update() {}, setSelected() {}, remove() {} };

/** Quadratic-rounded corners, sampled into short segments. Input and output are pixels. */
function roundRing(input: Polygon, radius: number): [number, number][] {
  let pts = input;
  const last = pts[pts.length - 1];
  if (pts.length > 3 && last[0] === pts[0][0] && last[1] === pts[0][1]) pts = pts.slice(0, -1);
  const n = pts.length;
  if (n < 3) return pts;
  const SEG = 4;
  const out: [number, number][] = [];
  for (let i = 0; i < n; i += 1) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const v1x = p0[0] - p1[0], v1y = p0[1] - p1[1];
    const v2x = p2[0] - p1[0], v2y = p2[1] - p1[1];
    const l1 = Math.hypot(v1x, v1y) || 1;
    const l2 = Math.hypot(v2x, v2y) || 1;
    const r = Math.min(radius, l1 / 2, l2 / 2);
    const ax = p1[0] + (v1x / l1) * r, ay = p1[1] + (v1y / l1) * r;
    const bx = p1[0] + (v2x / l2) * r, by = p1[1] + (v2y / l2) * r;
    for (let s = 0; s <= SEG; s += 1) {
      const t = s / SEG, u = 1 - t;
      out.push([
        u * u * ax + 2 * u * t * p1[0] + t * t * bx,
        u * u * ay + 2 * u * t * p1[1] + t * t * by,
      ]);
    }
  }
  return out;
}

export function attachSitePlanLayer(map: MlMap, opts: SitePlanLayerOptions): SitePlanLayerHandle {
  const { project, onUnitClick } = opts;
  const ids = SITE_PLAN_LAYER_IDS;

  // Declared non-null so the narrowing survives into install()/refresh() closures.
  if (!project.geo_bounds || !project.site_plan_width || !project.site_plan_height) return NOOP_HANDLE;
  const g: GeoBounds = project.geo_bounds;
  const imageUrl = project.map_overlay_image_url ?? project.site_plan_image_url;

  let units = opts.units;
  let shapes = opts.shapes;
  let unitById = new Map<string, Unit>();
  let shapeIdsByUnit = new Map<string, string[]>();
  let selectedUnit: string | null = null;
  let hoveredUnit: string | null = null;
  let installed = false;
  let removed = false;
  let raf = 0;
  let swapTimer: ReturnType<typeof setTimeout> | undefined;

  /** Rebuilds the lookups as a side effect — they must match the data on the map. */
  function collection() {
    unitById = new Map(units.map((u) => [u.id, u]));
    shapeIdsByUnit = new Map();
    const features = [];
    for (const s of shapes) {
      if (s.floor_id !== null) continue;
      const unit = unitById.get(s.unit_id);
      if (!unit || !Array.isArray(s.polygon) || s.polygon.length < 3) continue;
      const ring = roundRing(s.polygon, CORNER_RADIUS_PX)
        .map(([x, y]) => siteToLngLat(project, x, y)) as LngLat[];
      features.push({
        type: 'Feature' as const,
        properties: { sid: s.id, uid: unit.id, status: unit.status, colour: STATUS_COLOR[unit.status] },
        geometry: { type: 'Polygon' as const, coordinates: [closeRing(ring)] },
      });
      const list = shapeIdsByUnit.get(unit.id) ?? [];
      list.push(s.id);
      shapeIdsByUnit.set(unit.id, list);
    }
    return { type: 'FeatureCollection' as const, features };
  }

  function setUnitState(uid: string | null, state: Record<string, boolean>) {
    if (!uid) return;
    for (const sid of shapeIdsByUnit.get(uid) ?? []) {
      map.setFeatureState({ source: ids.plotSource, id: sid }, state);
    }
  }

  function applySelected() {
    if (!installed || removed || !map.getSource(ids.plotSource)) return;
    for (const uid of shapeIdsByUnit.keys()) setUnitState(uid, { selected: uid === selectedUnit });
  }

  const onMove = (e: MapLayerMouseEvent) => {
    map.getCanvas().style.cursor = 'pointer';
    const uid = e.features?.[0]?.properties?.uid as string | undefined;
    if (!uid || uid === hoveredUnit) return;
    setUnitState(hoveredUnit, { hover: false });
    hoveredUnit = uid;
    setUnitState(uid, { hover: true });
  };
  const onLeave = () => {
    map.getCanvas().style.cursor = '';
    setUnitState(hoveredUnit, { hover: false });
    hoveredUnit = null;
  };
  const onClick = (e: MapLayerMouseEvent) => {
    const uid = e.features?.[0]?.properties?.uid as string | undefined;
    const unit = uid ? unitById.get(uid) : undefined;
    if (unit) onUnitClick?.(unit);
  };

  function install() {
    if (installed || removed) return;
    installed = true;
    const before = opts.beforeId && map.getLayer(opts.beforeId) ? opts.beforeId : undefined;
    const fade = { duration: MOUNT_FADE_MS, delay: 0 };

    if (imageUrl && !map.getSource(ids.imageSource)) {
      map.addSource(ids.imageSource, {
        type: 'image',
        url: imageUrl,
        coordinates: [
          [g.west, g.north], [g.east, g.north], [g.east, g.south], [g.west, g.south],
        ],
      });
      map.addLayer({
        id: ids.raster, type: 'raster', source: ids.imageSource,
        paint: { 'raster-opacity': 0, 'raster-fade-duration': 0, 'raster-opacity-transition': fade },
      }, before);
    }

    if (!map.getSource(ids.plotSource)) {
      map.addSource(ids.plotSource, { type: 'geojson', data: collection(), promoteId: 'sid' });
      map.addLayer({
        id: ids.fill, type: 'fill', source: ids.plotSource,
        paint: { 'fill-color': ['get', 'colour'], 'fill-opacity': 0, 'fill-opacity-transition': fade },
      }, before);
      map.addLayer({
        id: ids.outline, type: 'line', source: ids.plotSource,
        paint: {
          'line-color': ['get', 'colour'], 'line-width': outlineWidth,
          'line-opacity': 0, 'line-opacity-transition': fade,
        },
      }, before);
    }

    map.on('mousemove', ids.fill, onMove);
    map.on('mouseleave', ids.fill, onLeave);
    map.on('click', ids.fill, onClick);
    applySelected();

    // Next frame, so the 0-opacity mount has been committed and the change transitions.
    raf = requestAnimationFrame(() => {
      if (removed) return;
      if (map.getLayer(ids.raster)) map.setPaintProperty(ids.raster, 'raster-opacity', zoomFade(1));
      map.setPaintProperty(ids.outline, 'line-opacity', zoomFade(OUTLINE_PEAK));
      map.setPaintProperty(ids.fill, 'fill-opacity', fillOpacityMount);
      swapTimer = setTimeout(() => {
        if (removed || !map.getLayer(ids.fill)) return;
        map.setPaintProperty(ids.fill, 'fill-opacity-transition', { duration: 0, delay: 0 });
        map.setPaintProperty(ids.fill, 'fill-opacity', fillOpacityFinal);
      }, MOUNT_FADE_MS + 60);
    });
  }

  // `getStyle()` is undefined until the style JSON is in — precisely the point at
  // which addSource/addLayer become legal. `isStyleLoaded()` is stricter (false
  // while ANY source is still loading), so it would miss the case of being called
  // from inside `load` right after the caller added its own sources.
  if (map.getStyle()) install();
  else map.once('style.load', install);

  return {
    update(nextUnits, nextShapes) {
      units = nextUnits;
      shapes = nextShapes;
      if (!installed || removed) return;
      const src = map.getSource(ids.plotSource) as GeoJSONSource | undefined;
      src?.setData(collection());
      applySelected();
    },
    setSelected(unitId) {
      selectedUnit = unitId;
      applySelected();
    },
    remove() {
      if (removed) return;
      removed = true;
      map.off('style.load', install);
      cancelAnimationFrame(raf);
      if (swapTimer) clearTimeout(swapTimer);
      if (!installed) return;
      try {
        map.off('mousemove', ids.fill, onMove);
        map.off('mouseleave', ids.fill, onLeave);
        map.off('click', ids.fill, onClick);
        for (const id of [ids.outline, ids.fill, ids.raster]) if (map.getLayer(id)) map.removeLayer(id);
        for (const id of [ids.plotSource, ids.imageSource]) if (map.getSource(id)) map.removeSource(id);
        map.getCanvas().style.cursor = '';
      } catch {
        // The map itself was already removed — nothing left to tidy.
      }
    },
  };
}
