'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createBrowserClient } from '@/lib/supabase/client';
import type { BuildingWithFloors } from '@/lib/queries';
import { STATUS_COLOR } from '@/types/db';
import type { Polygon, Project, Unit, UnitShape, UnitStatus } from '@/types/db';
import {
  cleanPolygon, planMatrix, pointInPolygon, polygonCentroid, roundedPolygonPath, scalePolygon,
  unprojectPoint, PERSPECTIVE,
} from './geometry';
import {
  buildFacets, buildSurfaces, buildingLabel, defaultSurface, matchesFilters, shapeOnSurface,
  DEFAULT_FILTERS,
  type PlanTransform, type Surface, type ViewerFilters,
} from './types';
import { PLAN_CHROME_CSS } from './chrome';
import FilterBar from './FilterBar';
import StatusLegend from './StatusLegend';
import SurfaceSwitcher, { type SurfaceCounts } from './SurfaceSwitcher';
import UnitPopup from './UnitPopup';

/**
 * The public plan viewer: pan/zoom/tilt over ONE surface at a time (the site
 * plan, or a floor plan), units drawn as coloured polygons and labelled with
 * their identifier, a surface switcher for moving between towers/floors, a
 * filter bar and a permanent status key.
 *
 * FRAMING (deliberate, and the opposite of v1): the resting view is FIT, not
 * cover. The whole plan is always on screen and the dark vignette around it is
 * a mount, not spare space. Cover looked better on a wide desktop but on a
 * 390×844 phone a typical 3:2 plan cropped to about a third of its width, so
 * the buyer never saw the layout — which is the only reason this page exists.
 * The opening move is a slow push-in from slightly wider than fit, so the
 * arrival still reads as cinematic without ever hiding the plan.
 *
 * Two traps this file must never reintroduce (see CLAUDE.md):
 *  1. The innermost rotate div stays FLAT (no transformStyle:'preserve-3d') —
 *     the img and the polygon SVG must composite into one projected plane or
 *     Chrome's native hit-test fails on the receding half of a tilt.
 *  2. Hit-testing reads document.elementFromPoint() as the PRIMARY test (the
 *     browser's own projection), with the geometry.ts planMatrix/unproject +
 *     point-in-polygon math as a fallback. Never read e.target at pointerdown
 *     — setPointerCapture happens in the same handler and the target lies.
 *     Overlay chrome (filter bar, surface switcher, legend, popup) must
 *     therefore stopPropagation() on pointerdown; unit/building polygons and
 *     their labels must NOT.
 */

interface Props {
  project: Project;
  buildings: BuildingWithFloors[];
  units: Unit[];
  shapes: UnitShape[];
}

type Point = { x: number; y: number };
type Size = { w: number; h: number };

type DragState =
  | { mode: 'pan'; pointerId: number; start: Point; origin: Point }
  | { mode: 'angle'; pointerId: number; start: Point; pitch: number; bearing: number };

type TouchGesture =
  | { mode: 'touch-pan'; pointerId: number; start: Point; origin: Point }
  | {
      mode: 'pinch'; startDist: number; startAngle: number; startMid: Point;
      origin: { scale: number; x: number; y: number; bearing: number };
    };

type HitResult = { type: 'unit'; shapeId: string } | { type: 'building'; buildingId: string };
type TapCandidate = { x: number; y: number; moved: boolean; hit: HitResult | null };

type ShapeItem = {
  shape: UnitShape; unit: Unit; poly: Polygon;
  cx: number; cy: number; bw: number; bh: number;
};

// A near-ink vignette the plan is mounted on. Neutral so it works for any
// tenant's brand, and dark enough that the artwork is the only bright thing.
const VIEW_BG = 'radial-gradient(125% 115% at 50% 30%, #1d2530 0%, #12171f 52%, #080b0f 100%)';
const VIEW_PADDING = 40;
const VIEW_PADDING_MOBILE = 12;
const MIN_IMAGE_SIZE = 1;
/** Deepest zoom, as a multiple of the resting FIT scale. */
const MAX_ZOOM_MULTIPLIER = 8;
const UNIT_CORNER_RADIUS = 12;
const MASS_CORNER_RADIUS = 6;
const SWITCH_FADE_MS = 170;
const INTRO_MS = 1250;
/** The intro starts this fraction of fit — a touch further away — and settles in. */
const INTRO_FROM = 0.86;
const TILT_STOPS = [0, 34, 56];
const TILT_MS = 280;

// Labels are sized in SCREEN pixels (divided back through the scale) so they
// stay legible at every zoom, and shrink to LABEL_MIN before being dropped.
const LABEL_PX = 13;
const LABEL_PX_MOBILE = 11;
const LABEL_MIN_PX = 8.5;
const MASS_LABEL_PX = 15;
const MASS_LABEL_PX_MOBILE = 12;
/** Rough advance width of the mono face, as a fraction of the font size. */
const MONO_ADVANCE = 0.62;

function frameAt(w: number, h: number, vp: Size, scale: number): PlanTransform {
  return { scale, x: vp.w / 2 - (w / 2) * scale, y: vp.h / 2 - (h / 2) * scale, pitch: 0, bearing: 0 };
}

function fitScaleFor(w: number, h: number, vp: Size, pad: number): number {
  if (!vp.w || !vp.h) return 1;
  return Math.max(Math.min((vp.w - pad * 2) / w, (vp.h - pad * 2) / h), 0.01);
}

/** The label size that fits inside a shape, or null when even the floor doesn't. */
function labelSizeFor(
  text: string, screenW: number, screenH: number, base: number,
): number | null {
  if (!text) return null;
  const byWidth = (screenW - 8) / Math.max(text.length * MONO_ADVANCE, 0.5);
  const byHeight = screenH / 1.9;
  const size = Math.min(base, byWidth, byHeight);
  return size >= LABEL_MIN_PX ? size : null;
}

export default function SitePlanViewer({ project, buildings, units, shapes }: Props) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const pointersRef = useRef<Map<number, Point>>(new Map());
  const touchRef = useRef<TouchGesture | null>(null);
  const tapRef = useRef<TapCandidate | null>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const transformRef = useRef<PlanTransform>({ scale: 1, x: 0, y: 0, pitch: 0, bearing: 0 });
  const snapRafRef = useRef(0);
  const snapTimerRef = useRef(0);
  const tiltRafRef = useRef(0);
  const introDoneRef = useRef(false);
  const fadeTimerRef = useRef(0);
  /** Has the buyer moved the view themselves? Framing only auto-corrects until then. */
  const touchedRef = useRef(false);

  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const update = () => setIsMobile(window.innerWidth < 768);
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  // ── surfaces ─────────────────────────────────────────────────────────
  const surfaces = useMemo(() => buildSurfaces(project, buildings, shapes), [project, buildings, shapes]);
  const [activeSurfaceId, setActiveSurfaceId] = useState<string | null>(
    () => defaultSurface(surfaces)?.id ?? null,
  );
  const activeSurface: Surface | null = useMemo(
    () => surfaces.find((s) => s.id === activeSurfaceId) ?? defaultSurface(surfaces),
    [surfaces, activeSurfaceId],
  );

  const unitById = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);

  // The image's REAL natural size (measured onLoad) is the render/coordinate
  // box — stored width/height can drift if a file was replaced. Reset to the
  // surface's stored size whenever the surface changes; onLoad refines it.
  const [naturalDims, setNaturalDims] = useState<Size>(() => ({
    w: Math.max(activeSurface?.width || 1200, MIN_IMAGE_SIZE),
    h: Math.max(activeSurface?.height || 800, MIN_IMAGE_SIZE),
  }));
  const imageW = Math.max(naturalDims.w, MIN_IMAGE_SIZE);
  const imageH = Math.max(naturalDims.h, MIN_IMAGE_SIZE);
  /** Last dims the view was framed against — see the re-settle effect below. */
  const dimsRef = useRef({ w: imageW, h: imageH });

  const [viewport, setViewport] = useState<Size>({ w: 0, h: 0 });
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setViewport({ w: rect.width, h: rect.height });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const [transform, setTransform] = useState<PlanTransform>({ scale: 1, x: 0, y: 0, pitch: 0, bearing: 0 });
  useEffect(() => { transformRef.current = transform; }, [transform]);

  const padding = isMobile ? VIEW_PADDING_MOBILE : VIEW_PADDING;

  const fitScale = useMemo(
    () => fitScaleFor(imageW, imageH, viewport, padding),
    [imageW, imageH, viewport, padding],
  );

  const coverScale = useMemo(() => {
    if (!viewport.w || !viewport.h) return 1;
    return Math.max(viewport.w / imageW, viewport.h / imageH);
  }, [imageW, imageH, viewport.w, viewport.h]);

  // Wheel/pinch may peek a little past fit, but the view springs back to it.
  const minScale = Math.max(fitScale * 0.55, 0.01);
  const maxScale = Math.max(fitScale * MAX_ZOOM_MULTIPLIER, coverScale * 2);

  const clampTransform = useCallback((next: PlanTransform): PlanTransform => {
    if (!viewport.w || !viewport.h) return next;
    const scale = Math.min(Math.max(next.scale, minScale), maxScale);
    const scaledW = imageW * scale;
    const scaledH = imageH * scale;
    let x = next.x;
    let y = next.y;
    if (scaledW <= viewport.w) x = (viewport.w - scaledW) / 2;
    else x = Math.min(0, Math.max(viewport.w - scaledW, x));
    if (scaledH <= viewport.h) y = (viewport.h - scaledH) / 2;
    else y = Math.min(0, Math.max(viewport.h - scaledH, y));
    return { ...next, scale, x, y };
  }, [imageW, imageH, minScale, maxScale, viewport.w, viewport.h]);

  const resetView = useCallback(() => {
    touchedRef.current = false;
    cancelAnimationFrame(tiltRafRef.current);
    setTransform(clampTransform(frameAt(imageW, imageH, viewport, fitScale)));
  }, [clampTransform, imageW, imageH, viewport, fitScale]);

  const [ready, setReady] = useState(false);
  const [imgReady, setImgReady] = useState(false);
  /** False until the opening frame is computed — the plan layer stays hidden so
   *  no polygon is ever painted at the placeholder 1:1 transform. */
  const [framed, setFramed] = useState(false);
  const [showHint, setShowHint] = useState(true);
  const [fading, setFading] = useState(false);

  useEffect(() => {
    if (viewport.w && viewport.h) setReady(true);
  }, [viewport.w, viewport.h]);

  // A missing or slow plan image must never hold the framing hostage.
  useEffect(() => {
    if (imgReady) return;
    const t = window.setTimeout(() => setImgReady(true), 900);
    return () => window.clearTimeout(t);
  }, [imgReady]);

  // One-time arrival: a slow push-in from slightly wider than fit, settling on
  // fit. Waits for the image so it animates against the real natural size.
  useEffect(() => {
    if (introDoneRef.current || !viewport.w || !viewport.h || !activeSurface || !imgReady) return;
    introDoneRef.current = true;
    // Claim the current dims so the re-settle effect below doesn't fire in this
    // same commit and stomp the first frame of the animation.
    dimsRef.current = { w: imageW, h: imageH };
    setFramed(true);

    const fit = fitScaleFor(imageW, imageH, viewport, padding);
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce) { setTransform(frameAt(imageW, imageH, viewport, fit)); return; }

    const from = fit * INTRO_FROM;
    setTransform(frameAt(imageW, imageH, viewport, from));
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / INTRO_MS);
      const e = 1 - Math.pow(1 - t, 3);
      setTransform(frameAt(imageW, imageH, viewport, from + (fit - from) * e));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewport.w, viewport.h, activeSurface, imgReady]);

  // The measured natural size can differ from the stored one. Re-settle on it
  // (silently) as long as the buyer hasn't taken the view over themselves.
  useEffect(() => {
    if (dimsRef.current.w === imageW && dimsRef.current.h === imageH) return;
    dimsRef.current = { w: imageW, h: imageH };
    if (!introDoneRef.current || touchedRef.current) return;
    setTransform(clampTransform(frameAt(imageW, imageH, viewport, fitScaleFor(imageW, imageH, viewport, padding))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageW, imageH]);

  // Keep the plan framed if the browser window resizes after the intro.
  useEffect(() => {
    if (!introDoneRef.current) return;
    if (!touchedRef.current) {
      setTransform(clampTransform(frameAt(imageW, imageH, viewport, fitScaleFor(imageW, imageH, viewport, padding))));
      return;
    }
    setTransform((cur) => clampTransform(cur));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewport.w, viewport.h]);

  useEffect(() => () => {
    window.clearTimeout(fadeTimerRef.current);
    cancelAnimationFrame(tiltRafRef.current);
  }, []);

  // ── selection ────────────────────────────────────────────────────────
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);

  // A move through the building, not a new scene: a brief dip-fade, hard-cut
  // the surface underneath it, then settle on that surface's own fit frame.
  const switchSurface = useCallback((next: Surface) => {
    if (next.id === activeSurfaceId) return;
    window.clearTimeout(fadeTimerRef.current);
    setSelectedShapeId(null);
    setFading(true);
    fadeTimerRef.current = window.setTimeout(() => {
      const w = Math.max(next.width, MIN_IMAGE_SIZE);
      const h = Math.max(next.height, MIN_IMAGE_SIZE);
      touchedRef.current = false;
      dimsRef.current = { w, h };
      setNaturalDims({ w, h });
      setActiveSurfaceId(next.id);
      setTransform(clampTransform(frameAt(w, h, viewport, fitScaleFor(w, h, viewport, padding))));
      setFading(false);
    }, SWITCH_FADE_MS);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSurfaceId, viewport, clampTransform, padding]);

  useEffect(() => {
    if (!showHint) return;
    const t = window.setTimeout(() => setShowHint(false), 5000);
    return () => window.clearTimeout(t);
  }, [showHint]);

  // ── live status ──────────────────────────────────────────────────────
  const [statusOverride, setStatusOverride] = useState<Record<string, UnitStatus>>({});
  useEffect(() => {
    const supabase = createBrowserClient();
    const channel = supabase
      .channel(`plan-${project.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'units', filter: `project_id=eq.${project.id}` },
        (payload) => {
          const row = payload.new as { id: string; status: UnitStatus };
          if (!row?.id) return;
          setStatusOverride((prev) => (prev[row.id] === row.status ? prev : { ...prev, [row.id]: row.status }));
        },
      )
      .subscribe();
    return () => { channel.unsubscribe(); supabase.removeChannel(channel); };
  }, [project.id]);

  const effectiveStatus = useCallback(
    (unit: Unit): UnitStatus => statusOverride[unit.id] ?? unit.status,
    [statusOverride],
  );

  // ── geometry for the active surface ─────────────────────────────────
  const surfaceShapeItems = useMemo<ShapeItem[]>(() => {
    if (!activeSurface) return [];
    const sw = activeSurface.width || 1;
    const sh = activeSurface.height || 1;
    const sx = imageW / sw;
    const sy = imageH / sh;
    const out: ShapeItem[] = [];
    for (const shape of shapes) {
      if (!shapeOnSurface(shape, activeSurface)) continue;
      const unit = unitById.get(shape.unit_id);
      if (!unit) continue;
      const cleaned = cleanPolygon(shape.polygon, sw, sh);
      if (!cleaned) continue;
      const poly = scalePolygon(cleaned, sx, sy);
      const [cx, cy] = polygonCentroid(poly);
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [x, y] of poly) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      out.push({ shape, unit, poly, cx, cy, bw: maxX - minX, bh: maxY - minY });
    }
    return out;
  }, [activeSurface, shapes, unitById, imageW, imageH]);

  const siteBuildingItems = useMemo(() => {
    if (!activeSurface || activeSurface.kind !== 'site') return [];
    const sw = activeSurface.width || 1;
    const sh = activeSurface.height || 1;
    const sx = imageW / sw;
    const sy = imageH / sh;
    const out: { building: BuildingWithFloors; poly: Polygon; cx: number; cy: number; bw: number; bh: number }[] = [];
    for (const b of buildings) {
      if (!b.is_sellable || !b.footprint) continue;
      const cleaned = cleanPolygon(b.footprint, sw, sh);
      if (!cleaned || cleaned.length < 3) continue;
      const poly = scalePolygon(cleaned, sx, sy);
      const [cx, cy] = polygonCentroid(poly);
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const [x, y] of poly) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      out.push({ building: b, poly, cx, cy, bw: maxX - minX, bh: maxY - minY });
    }
    return out;
  }, [activeSurface, buildings, imageW, imageH]);

  // First (lowest) floor per building, so tapping a footprint on the site
  // plan walks the buyer straight into that tower.
  const firstFloorByBuilding = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of surfaces) {
      if (s.kind !== 'floor') continue;
      if (!m.has(s.building.id)) m.set(s.building.id, s.id);
    }
    return m;
  }, [surfaces]);

  // ── filters ──────────────────────────────────────────────────────────
  const facets = useMemo(() => buildFacets(units), [units]);
  const [filters, setFilters] = useState<ViewerFilters>(DEFAULT_FILTERS);
  const resetFilters = useCallback(() => setFilters(DEFAULT_FILTERS), []);
  const setStatusFilter = useCallback(
    (status: string) => setFilters((prev) => ({ ...prev, status })),
    [],
  );

  const matchSet = useMemo(() => {
    const m = new Set<string>();
    for (const u of units) if (matchesFilters(u, filters, effectiveStatus(u))) m.add(u.id);
    return m;
  }, [units, filters, effectiveStatus]);

  const countsBySurface = useMemo(() => {
    const m = new Map<string, SurfaceCounts>();
    for (const s of surfaces) {
      let total = 0;
      let available = 0;
      const byStatus: Partial<Record<UnitStatus, number>> = {};
      for (const shape of shapes) {
        if (!shapeOnSurface(shape, s)) continue;
        const unit = unitById.get(shape.unit_id);
        if (!unit) continue;
        const st = effectiveStatus(unit);
        total += 1;
        if (st === 'available') available += 1;
        byStatus[st] = (byStatus[st] ?? 0) + 1;
      }
      m.set(s.id, { total, available, byStatus });
    }
    return m;
  }, [surfaces, shapes, unitById, effectiveStatus]);

  const surfaceCounts = activeSurface ? countsBySurface.get(activeSurface.id) : undefined;
  const surfaceTotal = surfaceCounts?.total ?? 0;
  const visibleCount = useMemo(
    () => surfaceShapeItems.reduce((n, item) => n + (matchSet.has(item.unit.id) ? 1 : 0), 0),
    [surfaceShapeItems, matchSet],
  );

  const selected = useMemo(
    () => (selectedShapeId ? surfaceShapeItems.find((i) => i.shape.id === selectedShapeId) ?? null : null),
    [selectedShapeId, surfaceShapeItems],
  );
  const locationLabel = activeSurface?.kind === 'floor'
    ? `Floor ${activeSurface.floor.label} of ${buildingLabel(activeSurface.building)}`
    : null;

  const [hoveredShapeId, setHoveredShapeId] = useState<string | null>(null);
  const [hoveredBuildingId, setHoveredBuildingId] = useState<string | null>(null);

  function hideTooltip() {
    setHoveredShapeId(null);
    setHoveredBuildingId(null);
    if (tooltipRef.current) tooltipRef.current.style.opacity = '0';
  }

  // A tooltip pinned to a unit that a filter has just removed is a lie. Clear
  // it (and any hover emphasis) whenever the matching set or surface changes.
  useEffect(() => {
    hideTooltip();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchSet, activeSurfaceId]);

  // Filtered-out units drop out of the plan's interaction entirely — they are
  // drawn as ghosts, so they must not answer to hover, tap or the hit-test.
  const selectedOutOfSet = selected && !matchSet.has(selected.unit.id);
  useEffect(() => {
    if (selectedOutOfSet) setSelectedShapeId(null);
  }, [selectedOutOfSet]);

  // ── hit-testing ──────────────────────────────────────────────────────
  // Primary: the BROWSER's own projection via elementFromPoint — correct at
  // every tilt because the rotate div is flat (see the header comment).
  // Fallback: unproject through the exact transform chain and test manually.
  function localPointFromClient(clientX: number, clientY: number): Point | null {
    const vp = viewportRef.current;
    if (!vp) return null;
    const rect = vp.getBoundingClientRect();
    const M = planMatrix(transformRef.current, imageW, imageH, rect.width, rect.height);
    return unprojectPoint(M, clientX - rect.left, clientY - rect.top);
  }

  const hitAtPoint = useCallback((clientX: number, clientY: number): HitResult | null => {
    if (typeof document !== 'undefined') {
      const el = document.elementFromPoint(clientX, clientY);
      const shapeEl = el?.closest('[data-shape-id]');
      if (shapeEl) return { type: 'unit', shapeId: shapeEl.getAttribute('data-shape-id')! };
      const buildingEl = el?.closest('[data-building-id]');
      if (buildingEl) return { type: 'building', buildingId: buildingEl.getAttribute('data-building-id')! };
    }
    const p = localPointFromClient(clientX, clientY);
    if (!p) return null;
    for (let i = surfaceShapeItems.length - 1; i >= 0; i--) {
      const item = surfaceShapeItems[i];
      if (!matchSet.has(item.unit.id)) continue;
      if (pointInPolygon(p.x, p.y, item.poly)) return { type: 'unit', shapeId: item.shape.id };
    }
    for (let i = siteBuildingItems.length - 1; i >= 0; i--) {
      if (pointInPolygon(p.x, p.y, siteBuildingItems[i].poly)) {
        return { type: 'building', buildingId: siteBuildingItems[i].building.id };
      }
    }
    return null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surfaceShapeItems, siteBuildingItems, matchSet, imageW, imageH]);

  const selectHit = useCallback((hit: HitResult | null) => {
    if (!hit) { setSelectedShapeId(null); return; }
    if (hit.type === 'unit') { setSelectedShapeId(hit.shapeId); return; }
    const floorId = firstFloorByBuilding.get(hit.buildingId);
    const target = floorId ? surfaces.find((s) => s.id === floorId) : null;
    if (target) switchSurface(target);
  }, [firstFloorByBuilding, surfaces, switchSurface]);

  function updateHover(clientX: number, clientY: number) {
    const hit = hitAtPoint(clientX, clientY);
    setHoveredShapeId(hit?.type === 'unit' ? hit.shapeId : null);
    setHoveredBuildingId(hit?.type === 'building' ? hit.buildingId : null);

    const tip = tooltipRef.current;
    const vp = viewportRef.current;
    if (!tip || !vp) return;
    const rect = vp.getBoundingClientRect();

    let label: string | null = null;
    if (hit?.type === 'unit') {
      const item = surfaceShapeItems.find((i) => i.shape.id === hit.shapeId);
      if (item && matchSet.has(item.unit.id)) {
        const { unit } = item;
        const kind = unit.type_label ?? (unit.bedrooms != null ? `${unit.bedrooms} BHK` : '');
        label = kind ? `${unit.identifier} · ${kind}` : unit.identifier;
      }
    } else if (hit?.type === 'building') {
      const b = siteBuildingItems.find((i) => i.building.id === hit.buildingId)?.building;
      if (b) label = buildingLabel(b);
    }

    if (!label) { tip.style.opacity = '0'; return; }
    tip.textContent = label;
    tip.style.opacity = '1';
    tip.style.left = `${clientX - rect.left}px`;
    tip.style.top = `${clientY - rect.top - 14}px`;
  }

  // ── pan / zoom / tilt ────────────────────────────────────────────────
  function cancelSnap() {
    cancelAnimationFrame(snapRafRef.current);
    window.clearTimeout(snapTimerRef.current);
  }

  function snapToFit() {
    if (!viewport.w || !viewport.h) return;
    const cur = transformRef.current;
    const fit = fitScaleFor(imageW, imageH, viewport, padding);
    if (cur.scale >= fit - 0.0005) return;
    cancelAnimationFrame(snapRafRef.current);
    const target = frameAt(imageW, imageH, viewport, fit);
    const from = { scale: cur.scale, x: cur.x, y: cur.y };
    const start = performance.now();
    const dur = 340;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      const e = 1 - Math.pow(1 - t, 3);
      setTransform((prev) => ({
        ...prev,
        scale: from.scale + (target.scale - from.scale) * e,
        x: from.x + (target.x - from.x) * e,
        y: from.y + (target.y - from.y) * e,
      }));
      if (t < 1) snapRafRef.current = requestAnimationFrame(step);
    };
    snapRafRef.current = requestAnimationFrame(step);
  }

  function scheduleSnapBack() {
    window.clearTimeout(snapTimerRef.current);
    snapTimerRef.current = window.setTimeout(snapToFit, 200);
  }

  function handleWheel(e: WheelEvent) {
    e.preventDefault();
    e.stopPropagation();
    setShowHint(false);
    touchedRef.current = true;
    cancelSnap();
    const rect = viewportRef.current!.getBoundingClientRect();
    const cursor = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const cur = transformRef.current;
    const zoomFactor = Math.exp(-e.deltaY * 0.0012);
    const nextScale = Math.min(Math.max(cur.scale * zoomFactor, minScale), maxScale);
    const imagePoint = { x: (cursor.x - cur.x) / cur.scale, y: (cursor.y - cur.y) / cur.scale };
    setTransform(clampTransform({
      scale: nextScale,
      x: cursor.x - imagePoint.x * nextScale,
      y: cursor.y - imagePoint.y * nextScale,
      pitch: cur.pitch,
      bearing: cur.bearing,
    }));
    scheduleSnapBack();
  }

  // React binds onWheel passively at the root, so preventDefault() inside a
  // React handler is a no-op. Bind a native non-passive listener instead.
  const onWheelRef = useRef<(e: WheelEvent) => void>(() => {});
  onWheelRef.current = handleWheel;
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const listener = (e: WheelEvent) => onWheelRef.current(e);
    el.addEventListener('wheel', listener, { passive: false });
    return () => el.removeEventListener('wheel', listener);
  }, []);

  function twoPointerMetrics() {
    const pts = [...pointersRef.current.values()];
    const a = pts[0];
    const b = pts[1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return {
      dist: Math.hypot(dx, dy),
      angle: (Math.atan2(dy, dx) * 180) / Math.PI,
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  }

  function startTouchGesture(el: HTMLElement) {
    const count = pointersRef.current.size;
    const cur = transformRef.current;
    if (count === 1) {
      const id = [...pointersRef.current.keys()][0];
      const p = pointersRef.current.get(id)!;
      touchRef.current = {
        mode: 'touch-pan', pointerId: id,
        start: { x: p.x, y: p.y }, origin: { x: cur.x, y: cur.y },
      };
    } else if (count >= 2) {
      const rect = el.getBoundingClientRect();
      const m = twoPointerMetrics();
      touchRef.current = {
        mode: 'pinch', startDist: m.dist, startAngle: m.angle,
        startMid: { x: m.mid.x - rect.left, y: m.mid.y - rect.top },
        origin: { scale: cur.scale, x: cur.x, y: cur.y, bearing: cur.bearing },
      };
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    setShowHint(false);
    cancelSnap();

    if (e.pointerType === 'touch') {
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* no active pointer */ }
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      tapRef.current = pointersRef.current.size === 1
        ? { x: e.clientX, y: e.clientY, moved: false, hit: hitAtPoint(e.clientX, e.clientY) }
        : null;
      startTouchGesture(e.currentTarget);
      return;
    }

    if (e.button !== 0 && e.button !== 2) return;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* no active pointer */ }
    const cur = transformRef.current;
    if (e.button === 2) {
      tapRef.current = null;
      dragRef.current = {
        mode: 'angle', pointerId: e.pointerId,
        start: { x: e.clientX, y: e.clientY }, pitch: cur.pitch, bearing: cur.bearing,
      };
    } else {
      tapRef.current = { x: e.clientX, y: e.clientY, moved: false, hit: hitAtPoint(e.clientX, e.clientY) };
      dragRef.current = {
        mode: 'pan', pointerId: e.pointerId,
        start: { x: e.clientX, y: e.clientY }, origin: { x: cur.x, y: cur.y },
      };
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'touch') {
      if (!pointersRef.current.has(e.pointerId)) return;
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (tapRef.current && !tapRef.current.moved) {
        if (Math.hypot(e.clientX - tapRef.current.x, e.clientY - tapRef.current.y) > 10) tapRef.current.moved = true;
      }
      const g = touchRef.current;
      if (!g) return;

      if (g.mode === 'pinch' && pointersRef.current.size >= 2) {
        touchedRef.current = true;
        const rect = e.currentTarget.getBoundingClientRect();
        const m = twoPointerMetrics();
        const mid = { x: m.mid.x - rect.left, y: m.mid.y - rect.top };
        const scaleFactor = m.dist / (g.startDist || 1);
        const nextScale = Math.min(Math.max(g.origin.scale * scaleFactor, minScale), maxScale);
        const imagePoint = {
          x: (g.startMid.x - g.origin.x) / g.origin.scale,
          y: (g.startMid.y - g.origin.y) / g.origin.scale,
        };
        setTransform((current) => clampTransform({
          scale: nextScale,
          x: mid.x - imagePoint.x * nextScale,
          y: mid.y - imagePoint.y * nextScale,
          pitch: current.pitch,
          bearing: g.origin.bearing + (m.angle - g.startAngle),
        }));
        return;
      }

      if (g.mode === 'touch-pan' && pointersRef.current.size === 1) {
        const p = pointersRef.current.get(e.pointerId)!;
        setTransform((current) => clampTransform({
          ...current, x: g.origin.x + p.x - g.start.x, y: g.origin.y + p.y - g.start.y,
        }));
      }
      return;
    }

    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) {
      if (e.pointerType === 'mouse') updateHover(e.clientX, e.clientY);
      return;
    }

    if (tapRef.current && !tapRef.current.moved) {
      if (Math.hypot(e.clientX - tapRef.current.x, e.clientY - tapRef.current.y) > 6) tapRef.current.moved = true;
    }

    if (drag.mode === 'angle') {
      touchedRef.current = true;
      const dx = e.clientX - drag.start.x;
      const dy = e.clientY - drag.start.y;
      setTransform((current) => ({
        ...current,
        pitch: Math.min(62, Math.max(0, drag.pitch - dy * 0.22)),
        bearing: drag.bearing + dx * 0.22,
      }));
      return;
    }

    touchedRef.current = true;
    setTransform((current) => clampTransform({
      ...current, x: drag.origin.x + e.clientX - drag.start.x, y: drag.origin.y + e.clientY - drag.start.y,
    }));
  }

  function selectTapped() {
    // A tap on bare plan clears the selection — the card never outlives the
    // shape it describes.
    if (tapRef.current && !tapRef.current.moved) selectHit(tapRef.current.hit);
  }

  function endDrag(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'touch') {
      pointersRef.current.delete(e.pointerId);
      if (pointersRef.current.size === 0) {
        selectTapped();
        tapRef.current = null;
        touchRef.current = null;
        snapToFit();
      } else if (pointersRef.current.size === 1) {
        tapRef.current = null;
        startTouchGesture(e.currentTarget);
      }
      return;
    }

    const drag = dragRef.current;
    if (drag?.pointerId === e.pointerId) dragRef.current = null;
    selectTapped();
    tapRef.current = null;
    snapToFit();
  }

  /** One control, three stops — the two unlabelled arrows meant nothing. */
  function cycleTilt() {
    touchedRef.current = true;
    const cur = transformRef.current.pitch;
    const idx = TILT_STOPS.findIndex((s) => cur < s - 2);
    const next = idx === -1 ? TILT_STOPS[0] : TILT_STOPS[idx];
    cancelAnimationFrame(tiltRafRef.current);
    const from = cur;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / TILT_MS);
      const e = 1 - Math.pow(1 - t, 3);
      setTransform((c) => ({ ...c, pitch: from + (next - from) * e }));
      if (t < 1) tiltRafRef.current = requestAnimationFrame(step);
    };
    tiltRafRef.current = requestAnimationFrame(step);
  }

  function zoomBy(multiplier: number) {
    if (!viewport.w || !viewport.h) return;
    touchedRef.current = true;
    const center = { x: viewport.w / 2, y: viewport.h / 2 };
    const cur = transformRef.current;
    // Buttons never rest inside the plan's own frame — they floor at FIT.
    const nextScale = Math.min(Math.max(cur.scale * multiplier, fitScale), maxScale);
    const imagePoint = { x: (center.x - cur.x) / cur.scale, y: (center.y - cur.y) / cur.scale };
    setTransform(clampTransform({
      scale: nextScale,
      x: center.x - imagePoint.x * nextScale,
      y: center.y - imagePoint.y * nextScale,
      pitch: cur.pitch,
      bearing: cur.bearing,
    }));
  }

  if (!activeSurface) {
    return (
      <div className="grid h-full place-items-center p-8 text-center" style={{ height: '100dvh' }}>
        <p className="text-[14px] text-[color:var(--color-muted)]">This project has nothing to show yet.</p>
      </div>
    );
  }

  const labelBase = isMobile ? LABEL_PX_MOBILE : LABEL_PX;
  const massLabelBase = isMobile ? MASS_LABEL_PX_MOBILE : MASS_LABEL_PX;
  const px = (screenPx: number) => screenPx / (transform.scale || 1);
  const spin = transform.bearing ? -transform.bearing : 0;
  const filtersActive = visibleCount !== surfaceTotal;
  const nothingMatches = ready && surfaceTotal > 0 && visibleCount === 0;

  return (
    <div className="relative h-full w-full overflow-hidden" style={{ height: '100dvh' }}>
      <style>{PLAN_CHROME_CSS}</style>

      <div
        ref={viewportRef}
        className="absolute inset-0"
        draggable={false}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={hideTooltip}
        onDoubleClick={resetView}
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
        style={{
          background: VIEW_BG,
          touchAction: 'none',
          userSelect: 'none',
          WebkitUserSelect: 'none',
          cursor: dragRef.current ? 'grabbing' : 'grab',
          perspective: PERSPECTIVE,
          opacity: fading ? 0.3 : 1,
          transition: 'opacity .17s ease',
        }}
      >
        {activeSurface.imageUrl ? (
          <div
            style={{
              position: 'absolute',
              width: imageW * transform.scale,
              height: imageH * transform.scale,
              transformOrigin: '0 0',
              transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
              transformStyle: 'preserve-3d',
              // Held back until the opening frame exists, then eased up as one
              // plane — image and polygons together, never one before the other.
              opacity: framed ? 1 : 0,
              transition: 'opacity .5s ease',
            }}
          >
            <div
              style={{
                position: 'absolute', inset: 0, width: imageW, height: imageH,
                transformOrigin: '0 0', transform: `scale(${transform.scale})`,
                transformStyle: 'preserve-3d',
              }}
            >
              <div
                style={{
                  position: 'absolute', inset: 0, width: imageW, height: imageH,
                  transformOrigin: '50% 50%',
                  transform: `rotateX(${transform.pitch}deg) rotateZ(${transform.bearing}deg)`,
                  // FLAT — do not add transformStyle:'preserve-3d' here. See the
                  // header comment: the img + polygon SVG must stay coplanar or
                  // native hit-testing fails on the receding half of the tilt.
                }}
              >
                <img
                  key={activeSurface.id}
                  src={activeSurface.imageUrl}
                  alt={`${activeSurface.label} plan`}
                  draggable={false}
                  onLoad={(e) => {
                    const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
                    if (w && h) setNaturalDims((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
                    setImgReady(true);
                  }}
                  onError={() => setImgReady(true)}
                  style={{
                    position: 'absolute', inset: 0, width: imageW, height: imageH,
                    userSelect: 'none', pointerEvents: 'none',
                    // The plan is mounted on the vignette, not bleeding off it:
                    // a hairline and a deep drop make the letterbox deliberate.
                    boxShadow: '0 0 0 1px rgba(255,255,255,0.08), 0 30px 90px rgba(0,0,0,0.55)',
                  }}
                />

                <svg
                  width={imageW} height={imageH} viewBox={`0 0 ${imageW} ${imageH}`}
                  style={{ position: 'absolute', inset: 0, overflow: 'visible' }}
                >
                  {siteBuildingItems.map(({ building, poly }) => (
                    <path
                      key={building.id}
                      data-building-id={building.id}
                      d={roundedPolygonPath(poly, MASS_CORNER_RADIUS)}
                      fill="var(--color-mass)"
                      fillOpacity={hoveredBuildingId === building.id ? 0.32 : 0.16}
                      stroke="var(--color-mass-edge)"
                      strokeOpacity={0.7}
                      strokeWidth={Math.max(1.4 / transform.scale, 0.6)}
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                      style={{ cursor: firstFloorByBuilding.has(building.id) ? 'pointer' : 'default' }}
                    />
                  ))}

                  {surfaceShapeItems.map(({ shape, unit, poly }) => {
                    const status = effectiveStatus(unit);
                    const matches = matchSet.has(unit.id);
                    const emphasised = hoveredShapeId === shape.id || selectedShapeId === shape.id;
                    const fill = STATUS_COLOR[status];
                    return (
                      <path
                        key={shape.id}
                        data-shape-id={shape.id}
                        d={roundedPolygonPath(poly, UNIT_CORNER_RADIUS)}
                        fill={fill}
                        fillOpacity={matches ? (emphasised ? 0.62 : 0.42) : 0.05}
                        stroke={fill}
                        strokeOpacity={matches ? (emphasised ? 1 : 0.9) : 0.12}
                        strokeWidth={Math.max((emphasised ? 2.6 : 1.6) / transform.scale, 0.8)}
                        strokeLinejoin="round"
                        vectorEffect="non-scaling-stroke"
                        style={{
                          cursor: 'pointer',
                          pointerEvents: matches ? 'auto' : 'none',
                          transition: 'fill-opacity .15s ease, stroke-opacity .15s ease, stroke-width .15s ease',
                        }}
                      />
                    );
                  })}

                  {/* Identity, drawn on the plan. Hover-only labels do not exist
                      on touch, and "which one is plot 57?" is the whole page.
                      Sized in screen px so they hold at every zoom, dropped when
                      the shape is too small on screen to carry them, and never
                      hit-testable (they'd shadow their own polygon). */}
                  {siteBuildingItems.map(({ building, cx, cy, bw, bh }) => {
                    const text = buildingLabel(building);
                    const size = labelSizeFor(
                      text, bw * transform.scale, bh * transform.scale, massLabelBase,
                    );
                    if (size == null) return null;
                    return (
                      <text
                        key={`bl-${building.id}`}
                        x={cx} y={cy}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={px(size)}
                        fill="#fff"
                        stroke="rgba(6,9,13,0.72)"
                        strokeWidth={px(size * 0.24)}
                        strokeLinejoin="round"
                        transform={spin ? `rotate(${spin} ${cx} ${cy})` : undefined}
                        style={{
                          paintOrder: 'stroke',
                          pointerEvents: 'none',
                          userSelect: 'none',
                          fontFamily: 'var(--font-sans)',
                          fontWeight: 600,
                          letterSpacing: px(size * 0.12),
                          textTransform: 'uppercase',
                        }}
                      >
                        {text}
                      </text>
                    );
                  })}

                  {surfaceShapeItems.map(({ shape, unit, cx, cy, bw, bh }) => {
                    if (!matchSet.has(unit.id)) return null;
                    const text = unit.identifier ?? '';
                    const size = labelSizeFor(
                      text, bw * transform.scale, bh * transform.scale, labelBase,
                    );
                    if (size == null) return null;
                    return (
                      <text
                        key={`ul-${shape.id}`}
                        x={cx} y={cy}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={px(size)}
                        fill="#fff"
                        stroke="rgba(6,9,13,0.7)"
                        strokeWidth={px(size * 0.26)}
                        strokeLinejoin="round"
                        transform={spin ? `rotate(${spin} ${cx} ${cy})` : undefined}
                        style={{
                          paintOrder: 'stroke',
                          pointerEvents: 'none',
                          userSelect: 'none',
                          fontFamily: 'var(--font-mono)',
                          fontWeight: 600,
                        }}
                      >
                        {text}
                      </text>
                    );
                  })}
                </svg>
              </div>
            </div>
          </div>
        ) : (
          <div className="absolute inset-0 flex items-center justify-center p-8">
            <div className="plan-glass plan-glass-strong max-w-sm p-6 text-center">
              <p className="text-[15px] font-semibold">
                {activeSurface.label} isn&rsquo;t available yet
              </p>
              <p className="mt-2 text-[13px] plan-dim">
                {surfaces.length > 1
                  ? 'This plan hasn’t been published. Pick another level above to keep looking.'
                  : 'This plan hasn’t been published yet.'}
              </p>
            </div>
          </div>
        )}

        <div
          ref={tooltipRef}
          className="mono plan-glass plan-glass-strong pointer-events-none absolute z-30 whitespace-nowrap px-2.5 py-1.5 text-[12px] opacity-0 transition-opacity"
          style={{ transform: 'translate(-50%, -100%)', borderRadius: 9 }}
        />
      </div>

      {/* Top chrome. ONE flex row, so the surface switcher and the filter bar
          share the width instead of being two opposite-corner absolutes that
          collide below ~370px. The row itself is transparent to the pointer;
          only the panels inside it take events. */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-30 flex items-start justify-between gap-2">
        <div className="pointer-events-none min-w-0 flex-1">
          {ready && surfaces.length > 1 && (
            <SurfaceSwitcher
              surfaces={surfaces}
              activeId={activeSurface.id}
              counts={countsBySurface}
              onChange={(id) => {
                const target = surfaces.find((s) => s.id === id);
                if (target) switchSurface(target);
              }}
              isMobile={isMobile}
            />
          )}
        </div>
        <div className="pointer-events-none relative shrink-0">
          {ready && (
            <FilterBar
              facets={facets}
              filters={filters}
              onChange={setFilters}
              visibleCount={visibleCount}
              surfaceTotal={surfaceTotal}
              isMobile={isMobile}
            />
          )}
        </div>
      </div>

      {/* Bottom chrome: the hint, the permanent status key, then the corners. */}
      <div className="pointer-events-none absolute inset-x-3 bottom-3 z-20 flex flex-col items-stretch gap-2">
        {showHint && ready && surfaceTotal > 0 && (
          <div className="flex justify-center">
            <p className="plan-glass plan-glass-strong plan-dim m-0 px-3.5 py-1.5 text-[11.5px]">
              {isMobile ? 'Drag to pan · pinch to zoom' : 'Drag to pan · scroll to zoom · right-drag to tilt'}
            </p>
          </div>
        )}

        {ready && isMobile && surfaceTotal > 0 && (
          <div className="flex justify-start">
            <StatusLegend
              counts={surfaceCounts}
              value={filters.status}
              onChange={setStatusFilter}
              isMobile
            />
          </div>
        )}

        <div className="flex items-end justify-between gap-2">
          <div
            className="plan-glass pointer-events-auto flex min-w-0 items-center px-3 py-2"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <Link
              href={`/${project.slug}`}
              className="plan-link block max-w-[38vw] truncate text-[12px] font-medium tracking-[0.06em]"
            >
              {isMobile ? '← Back' : `← ${project.name}`}
            </Link>
          </div>

          {ready && !isMobile && (
            <StatusLegend
              counts={surfaceCounts}
              value={filters.status}
              onChange={setStatusFilter}
              isMobile={false}
            />
          )}

          <div
            className={`plan-glass pointer-events-auto flex shrink-0 overflow-hidden p-1 ${
              isMobile ? 'flex-row items-center gap-1' : 'flex-col gap-1'
            }`}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <ControlButton label="Tilt the plan" onClick={cycleTilt}>
              <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
                <path d="M2 11.5 L6 4.5 L14 4.5 L10 11.5 Z" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
              </svg>
            </ControlButton>
            <span className={`plan-rule shrink-0 ${isMobile ? 'h-5 w-px' : 'h-px w-full'}`} />
            <ControlButton label="Zoom in" onClick={() => zoomBy(1.25)}>
              <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
                <path d="M8 3.2 V12.8 M3.2 8 H12.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </ControlButton>
            <ControlButton label="Zoom out" onClick={() => zoomBy(1 / 1.25)}>
              <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
                <path d="M3.2 8 H12.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
              </svg>
            </ControlButton>
            <span className={`plan-rule shrink-0 ${isMobile ? 'h-5 w-px' : 'h-px w-full'}`} />
            <ControlButton label="Show the whole plan" onClick={resetView}>
              <svg viewBox="0 0 16 16" width="15" height="15" aria-hidden="true">
                <path d="M3 6V3h3M13 6V3h-3M3 10v3h3M13 10v3h-3" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </ControlButton>
          </div>
        </div>
      </div>

      {ready && activeSurface.imageUrl && surfaceTotal === 0 && (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center p-8">
          <p className="plan-glass plan-glass-strong px-4 py-2.5 text-center text-[12.5px] plan-dim">
            Nothing is released on this plan yet.
          </p>
        </div>
      )}

      {/* A filter that matches nothing must say so — a plan of faint outlines
          and a "0 / 36" in the corner is not an answer. */}
      {nothingMatches && (
        <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center p-8">
          <div
            className="plan-glass plan-glass-strong pointer-events-auto max-w-[300px] px-5 py-4 text-center"
            onPointerDown={(e) => e.stopPropagation()}
            role="status"
          >
            <p className="text-[14px] font-semibold">No units match these filters</p>
            <p className="plan-dim mt-1.5 text-[12.5px]">
              {surfaceTotal} {surfaceTotal === 1 ? 'unit is' : 'units are'} mapped on this plan.
            </p>
            <button
              type="button"
              onClick={resetFilters}
              className="plan-chip mt-3.5 px-3 py-1.5 text-[12px] font-medium"
            >
              Clear filters
            </button>
          </div>
        </div>
      )}

      {selected && (
        <UnitPopup
          unit={selected.unit}
          status={effectiveStatus(selected.unit)}
          projectSlug={project.slug}
          location={locationLabel}
          onClose={() => setSelectedShapeId(null)}
        />
      )}

      {/* Screen-reader parity for a canvas made of paths: the same counts the
          filter bar shows, announced when they change. */}
      <p className="sr-only" aria-live="polite">
        {filtersActive
          ? `${visibleCount} of ${surfaceTotal} units match on ${activeSurface.label}.`
          : `${surfaceTotal} units on ${activeSurface.label}.`}
      </p>
    </div>
  );
}

function ControlButton({
  label, onClick, children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="plan-btn flex h-8 w-8 shrink-0 items-center justify-center"
    >
      {children}
    </button>
  );
}
