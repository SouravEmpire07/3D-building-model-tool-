'use client';

import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createBrowserClient } from '@/lib/supabase/client';
import { UNIT_COLUMNS } from '@/lib/queries';
import { isValidUnitIdentifier } from '@/lib/tenant';
import {
  imageBounds, latLngToPixel, latLngsToPolygon, polygonToLatLngs,
} from '@/lib/leaflet-coords';
import { FACINGS, STATUS_COLOR, STATUS_LABEL, UNIT_STATUSES } from '@/types/db';
import type { Facing, Floor, Project, Unit, UnitShape, UnitStatus } from '@/types/db';

/**
 * The admin's mapping tool: draw and edit unit polygons on ANY image surface.
 *
 * `floor === null` is the project site plan (plots; shapes carry
 * `floor_id null`). A floor makes it that floor's plan. Everything else — the
 * drawing UX, vertex handles, group move, status, delete — is identical.
 *
 * Coordinates: Leaflet works in CRS.Simple (lat = 0 at the image BOTTOM). The
 * database stores y = 0 at the TOP. The flip happens only through
 * `lib/leaflet-coords.ts`, at load (`polygonToLatLngs`) and at save
 * (`latLngsToPolygon`). Working copies in this file are Leaflet latlngs.
 *
 * The image's NATURAL size defines the pixel space, not the stored width and
 * height (which drift when a file is replaced). A mismatch is surfaced with a
 * one-click fix, because `lib/geo.ts` projects with the stored size.
 */

export interface PolygonEditorProps {
  project: Project;
  /** null ⇒ the project site plan. */
  floor: Floor | null;
  imageUrl: string;
  /** Stored size — only used if the image reports no intrinsic size. */
  fallbackWidth: number | null;
  fallbackHeight: number | null;
  /** Every unit that belongs on this surface. */
  units: Unit[];
  /** Every shape of those units, on ANY surface (is_primary needs the others). */
  shapes: UnitShape[];
  /**
   * Optional guidance about this surface, drawn as a banner above the canvas.
   *
   * It is a PROP rather than a wrapper on purpose. The editor must be rendered
   * from exactly ONE position in the surface picker's tree: moving it between
   * two parents (a wrapper when the surface is empty, bare when it is not)
   * makes React destroy and rebuild the whole editor — Leaflet map, background
   * image and all — the instant the first shape is saved and the counts change.
   */
  hint?: { title: string; body: string } | null;
}

type Mode = 'view' | 'draw' | 'name';

type Drag =
  | { kind: 'vertex'; idx: number; moved: boolean }
  | { kind: 'move'; last: L.LatLng; moved: boolean }
  | null;

interface Actions {
  onMapClick: (e: L.LeafletMouseEvent) => void;
  onMapDblClick: (e: L.LeafletMouseEvent) => void;
  onMapMouseMove: (e: L.LeafletMouseEvent) => void;
  onMouseUp: () => void;
  onShapeClick: (id: string, e: L.LeafletMouseEvent) => void;
  onShapeMouseDown: (id: string, e: L.LeafletMouseEvent) => void;
  startDraw: (unitId: string | null) => void;
  finishDraw: () => void;
  cancelDraw: () => void;
  undoVertex: () => void;
  enterView: () => void;
  clearSelection: () => void;
  discardEdits: () => void;
  deleteVertex: () => void;
  askDelete: () => void;
  fitView: () => void;
}

const ACCENT = '#0f7b8a';

function shapeStyle(status: UnitStatus, selected: boolean): L.PathOptions {
  const c = STATUS_COLOR[status];
  return {
    color: selected ? ACCENT : c,
    weight: selected ? 2.5 : 1.5,
    opacity: 1,
    fillColor: c,
    fillOpacity: selected ? 0.45 : 0.28,
  };
}

function toLatLngs(imageH: number, polygon: UnitShape['polygon']): L.LatLng[] {
  return polygonToLatLngs(imageH, polygon).map((t) => L.latLng(t[0], t[1]));
}

const CSS = `
.pe-map { background: var(--color-paper-2); outline: none; }
.pe-map.pe-draw, .pe-map.pe-draw .leaflet-interactive { cursor: crosshair !important; }
.pe-label { background: transparent; border: 0; box-shadow: none; padding: 0; margin: 0;
  font: 600 11px/1 var(--font-mono); color: #141a22; letter-spacing: .02em; white-space: nowrap;
  text-shadow: 0 0 2px #fff, 0 0 2px #fff, 0 0 5px #fff; }
.pe-label::before { display: none; }
.pe-hide-labels .pe-label { display: none; }
.pe-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  padding: 6px 11px; border-radius: 6px; border: 1px solid var(--color-line); background: #fff;
  color: var(--color-ink); font-size: 12.5px; font-weight: 550; cursor: pointer; line-height: 1.2; }
.pe-btn:hover { background: var(--color-paper-2); }
.pe-btn:disabled { opacity: .5; cursor: not-allowed; }
.pe-btn.primary { background: var(--color-accent); border-color: transparent; color: #fff; }
.pe-btn.primary:hover { background: var(--color-accent); filter: brightness(1.08); }
.pe-btn.danger { color: var(--color-booked); border-color: #f3c2c2; }
.pe-btn.danger:hover { background: #fdecec; }
.pe-btn.on { background: var(--color-accent-bg); border-color: var(--color-accent); color: var(--color-accent); }
.pe-btn.full { width: 100%; }
.pe-kbd { font: 600 10px/1 var(--font-mono); padding: 2px 4px; border: 1px solid var(--color-line);
  border-radius: 3px; color: var(--color-muted); background: #fff; }
.pe-ctl { width: 32px; height: 32px; display: flex; align-items: center; justify-content: center;
  font: 600 14px/1 var(--font-mono); color: var(--color-ink); background: transparent; border: 0;
  border-bottom: 1px solid var(--color-line-soft); cursor: pointer; }
.pe-ctl:last-child { border-bottom: 0; }
.pe-ctl:hover { background: var(--color-paper-2); }
.pe-ctl.on { color: var(--color-accent); }
`;

/**
 * Adopt refreshed server rows without churning object identity.
 *
 * `router.refresh()` hands back brand-new arrays after every write, so a naive
 * `setState(props)` would re-key every polygon layer on every save. Rows that
 * are unchanged keep their previous object, and the previous array is returned
 * whole when nothing moved, so the layer effects simply do not fire. Rows this
 * session created but the payload has not caught up with are kept.
 */
function reconcile<T extends { id: string }>(server: T[], local: T[]): T[] {
  const prevById = new Map(local.map((r) => [r.id, r]));
  const serverIds = new Set(server.map((r) => r.id));
  let changed = false;
  const next = server.map((row) => {
    const prev = prevById.get(row.id);
    if (prev && JSON.stringify(prev) === JSON.stringify(row)) return prev;
    changed = true;
    return row;
  });
  local.forEach((row) => {
    if (!serverIds.has(row.id)) { next.push(row); changed = true; }
  });
  return changed || next.length !== local.length ? next : local;
}

export default function PolygonEditor(props: PolygonEditorProps) {
  const { project, floor, imageUrl, fallbackWidth, fallbackHeight, hint = null } = props;
  const surfaceFloorId = floor?.id ?? null;
  const surfaceNoun = floor ? 'floor' : 'site plan';
  const router = useRouter();
  const db = useMemo(() => createBrowserClient(), []);

  // Working data. Props seed it; after that this session's writes keep it
  // current and router.refresh() keeps the rest of the app in step. Refreshed
  // props are reconciled back in (below) so the editor can never drift from
  // the server without being rebuilt.
  const [units, setUnits] = useState<Unit[]>(props.units);
  const [shapes, setShapes] = useState<UnitShape[]>(props.shapes);

  /**
   * The background. `img` is the very element that measured the surface, so it
   * is already decoded when Leaflet adopts it: exactly one request is made for
   * the plan, and the map can never end up with a background that "failed to
   * arrive". `w`/`h` are its NATURAL size, which is the polygon coordinate
   * space (the stored size may have drifted — see the mismatch banner).
   */
  const [plan, setPlan] = useState<{ img: HTMLImageElement; w: number; h: number } | null>(null);
  const dims = useMemo(() => (plan ? { w: plan.w, h: plan.h } : null), [plan]);
  const [imgFailed, setImgFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Bumped when a Leaflet map exists, so every effect that needs one re-runs.
  const [mapEpoch, setMapEpoch] = useState(0);
  const [mode, setMode] = useState<Mode>('view');
  const [selected, setSelected] = useState<string[]>([]); // shape ids
  const [handleIdx, setHandleIdx] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [drawTarget, setDrawTarget] = useState<string | null>(null); // unit id
  const [drawCount, setDrawCount] = useState(0);
  const [editTick, setEditTick] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [filter, setFilter] = useState('');

  // New-unit form (name mode).
  const [assignTo, setAssignTo] = useState('');
  const [nNumber, setNNumber] = useState('');
  const [nArea, setNArea] = useState('');
  const [nBeds, setNBeds] = useState('');
  const [nType, setNType] = useState('');
  const [nFacing, setNFacing] = useState('');

  const containerRef = useRef<HTMLDivElement>(null);
  const coordsRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayRef = useRef<L.ImageOverlay | null>(null);
  const layersRef = useRef<Map<string, L.Polygon>>(new Map());
  const drawGroupRef = useRef<L.LayerGroup | null>(null);
  const editGroupRef = useRef<L.LayerGroup | null>(null);
  const handlesRef = useRef<L.CircleMarker[]>([]);
  const rubberRef = useRef<L.Polyline | null>(null);
  const drawRef = useRef<L.LatLng[]>([]);
  const workingRef = useRef<Map<string, L.LatLng[]>>(new Map());
  const dragRef = useRef<Drag>(null);
  const suppressClickRef = useRef(false);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Event handlers attached once to Leaflet read the latest state and
  // actions through these refs, so no handler ever closes over stale state.
  const live = useRef({ mode, selected, dirty, handleIdx, units, shapes, dims });
  const actionsRef = useRef<Actions | null>(null);

  // ── derived ────────────────────────────────────────────────────────────
  const unitById = useMemo(() => new Map(units.map((u) => [u.id, u])), [units]);
  const surfaceShapes = useMemo(
    () => shapes.filter((s) => s.floor_id === surfaceFloorId),
    [shapes, surfaceFloorId],
  );
  const shapeByUnit = useMemo(
    () => new Map(surfaceShapes.map((s) => [s.unit_id, s])),
    [surfaceShapes],
  );
  const sortedUnits = useMemo(
    () => [...units].sort((a, b) =>
      a.identifier.localeCompare(b.identifier, undefined, { numeric: true })),
    [units],
  );
  const unshaped = useMemo(
    () => sortedUnits.filter((u) => !shapeByUnit.has(u.id)),
    [sortedUnits, shapeByUnit],
  );
  const selectedUnits = useMemo(
    () => selected
      .map((id) => shapes.find((s) => s.id === id))
      .map((s) => (s ? unitById.get(s.unit_id) : undefined))
      .filter((u): u is Unit => Boolean(u)),
    [selected, shapes, unitById],
  );
  const drawTargetUnit = drawTarget ? unitById.get(drawTarget) ?? null : null;

  const storedW = floor ? floor.plan_width : project.site_plan_width;
  const storedH = floor ? floor.plan_height : project.site_plan_height;
  const dimsMismatch = Boolean(dims && (storedW !== dims.w || storedH !== dims.h));

  // ── helpers ────────────────────────────────────────────────────────────
  function notify(msg: string) {
    setNotice(msg);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(() => setNotice(null), 3000);
  }

  function fail(err: { message: string } | null | undefined, fallback: string) {
    const msg = err?.message ?? fallback;
    setError(/row-level security/i.test(msg)
      ? `Not allowed — your role cannot change this project. (${msg})`
      : msg);
  }

  function seedWorking(ids: string[]) {
    const d = live.current.dims;
    if (!d) return;
    ids.forEach((id) => {
      if (workingRef.current.has(id)) return;
      const s = live.current.shapes.find((x) => x.id === id);
      if (s) workingRef.current.set(id, toLatLngs(d.h, s.polygon));
    });
  }

  function renderDraw(closed: boolean) {
    const g = drawGroupRef.current;
    if (!g) return;
    g.clearLayers();
    rubberRef.current = null;
    const v = drawRef.current;
    if (v.length === 0) return;
    if (closed) {
      L.polygon(v, {
        pane: 'pe-draw', color: ACCENT, weight: 2, fillColor: ACCENT, fillOpacity: 0.22, interactive: false,
      }).addTo(g);
      return;
    }
    if (v.length > 2) {
      L.polygon(v, { pane: 'pe-draw', stroke: false, fillColor: ACCENT, fillOpacity: 0.12, interactive: false }).addTo(g);
    }
    if (v.length > 1) {
      L.polyline(v, { pane: 'pe-draw', color: ACCENT, weight: 2, interactive: false }).addTo(g);
    }
    v.forEach((ll, i) => {
      L.circleMarker(ll, {
        pane: 'pe-draw', radius: i === 0 ? 6 : 4, color: ACCENT, weight: 2,
        fillColor: i === 0 ? ACCENT : '#fff', fillOpacity: 1, interactive: false,
      }).addTo(g);
    });
    const last = v[v.length - 1];
    rubberRef.current = L.polyline([last, last], {
      pane: 'pe-draw', color: ACCENT, weight: 1.5, dashArray: '5 4', opacity: 0.7, interactive: false,
    }).addTo(g);
  }

  /** Vertex + midpoint handles for the single selected shape. */
  function rebuildHandles(id: string | null, hi: number | null) {
    const group = editGroupRef.current;
    const map = mapRef.current;
    if (!group || !map) return;
    group.clearLayers();
    handlesRef.current = [];
    if (!id) return;
    const coords = workingRef.current.get(id);
    if (!coords) return;
    const n = coords.length;

    for (let i = 0; i < n; i += 1) {
      const a = coords[i];
      const b = coords[(i + 1) % n];
      const mid = L.circleMarker(L.latLng((a.lat + b.lat) / 2, (a.lng + b.lng) / 2), {
        pane: 'pe-handles', radius: 4, color: ACCENT, weight: 1.5, opacity: 0.8,
        fillColor: '#fff', fillOpacity: 0.9, bubblingMouseEvents: false,
      });
      mid.on('mousedown', (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e);
        const w = workingRef.current.get(id);
        if (!w) return;
        w.splice(i + 1, 0, e.latlng);
        layersRef.current.get(id)?.setLatLngs(w);
        dragRef.current = { kind: 'vertex', idx: i + 1, moved: true };
        map.dragging.disable();
        setDirty(true);
        setHandleIdx(null);
        rebuildHandles(id, null);
      });
      mid.on('click', (e: L.LeafletMouseEvent) => L.DomEvent.stopPropagation(e));
      mid.addTo(group);
    }

    coords.forEach((ll, idx) => {
      const on = idx === hi;
      const h = L.circleMarker(ll, {
        pane: 'pe-handles', radius: on ? 7 : 5, color: ACCENT, weight: 2,
        fillColor: on ? ACCENT : '#fff', fillOpacity: 1, bubblingMouseEvents: false,
      });
      h.on('mousedown', (e: L.LeafletMouseEvent) => {
        L.DomEvent.stopPropagation(e);
        dragRef.current = { kind: 'vertex', idx, moved: false };
        map.dragging.disable();
      });
      h.on('click', (e: L.LeafletMouseEvent) => L.DomEvent.stopPropagation(e));
      h.addTo(group);
      handlesRef.current.push(h);
    });
  }

  // ── actions ────────────────────────────────────────────────────────────
  function clearSelection() {
    if (!live.current.dirty) workingRef.current.clear();
    setSelected([]);
    setHandleIdx(null);
    setConfirm(false);
  }

  function selectShape(id: string, additive: boolean) {
    const s = live.current;
    if (s.dirty) { notify('Save or discard the shape changes first.'); return; }
    const next = additive
      ? (s.selected.includes(id) ? s.selected.filter((x) => x !== id) : [...s.selected, id])
      : [id];
    workingRef.current.clear();
    seedWorking(next);
    setSelected(next);
    setHandleIdx(null);
    setConfirm(false);
  }

  function startDraw(unitId: string | null) {
    if (live.current.dirty) { notify('Save or discard the shape changes first.'); return; }
    workingRef.current.clear();
    setSelected([]);
    setHandleIdx(null);
    setConfirm(false);
    setError(null);
    drawRef.current = [];
    setDrawCount(0);
    setDrawTarget(unitId);
    setAssignTo('');
    setNNumber(''); setNArea(''); setNBeds(''); setNType(''); setNFacing('');
    renderDraw(false);
    setMode('draw');
  }

  function cancelDraw() {
    drawRef.current = [];
    setDrawCount(0);
    setDrawTarget(null);
    renderDraw(false);
    setMode('view');
  }

  function enterView() {
    if (live.current.mode !== 'view') cancelDraw();
  }

  function addVertex(latlng: L.LatLng, point: L.Point) {
    const map = mapRef.current;
    if (!map) return;
    const v = drawRef.current;
    if (v.length >= 3 && map.latLngToContainerPoint(v[0]).distanceTo(point) < 10) {
      finishDraw();
      return;
    }
    v.push(latlng);
    setDrawCount(v.length);
    renderDraw(false);
  }

  function undoVertex() {
    const v = drawRef.current;
    if (!v.length) return;
    v.pop();
    setDrawCount(v.length);
    renderDraw(false);
    if (live.current.mode === 'name') setMode('draw');
  }

  function finishDraw() {
    if (drawRef.current.length < 3) { notify('A shape needs at least 3 points.'); return; }
    renderDraw(true);
    setMode('name');
  }

  function discardEdits() {
    const d = live.current.dims;
    if (!d) return;
    live.current.selected.forEach((id) => {
      const s = live.current.shapes.find((x) => x.id === id);
      if (!s) return;
      const ll = toLatLngs(d.h, s.polygon);
      workingRef.current.set(id, ll);
      layersRef.current.get(id)?.setLatLngs(ll);
    });
    setDirty(false);
    setHandleIdx(null);
    setEditTick((t) => t + 1);
  }

  function deleteVertex() {
    const s = live.current;
    const id = s.selected[0];
    const w = id ? workingRef.current.get(id) : undefined;
    if (s.handleIdx === null || !w) return;
    if (w.length <= 3) { notify('A shape needs at least 3 points.'); return; }
    w.splice(s.handleIdx, 1);
    layersRef.current.get(id)?.setLatLngs(w);
    setHandleIdx(null);
    setDirty(true);
    setEditTick((t) => t + 1);
  }

  function askDelete() {
    if (live.current.selected.length) setConfirm(true);
  }

  function fitView() {
    const d = live.current.dims;
    if (d) mapRef.current?.fitBounds(imageBounds(d.w, d.h), { padding: [16, 16] });
  }

  function focusShape(id: string) {
    const layer = layersRef.current.get(id);
    if (layer) mapRef.current?.fitBounds(layer.getBounds(), { padding: [80, 80], maxZoom: 1 });
  }

  // ── Leaflet event handlers (routed through actionsRef) ─────────────────
  function onMapClick(e: L.LeafletMouseEvent) {
    if (suppressClickRef.current) return;
    const s = live.current;
    if (s.mode === 'draw') { addVertex(e.latlng, e.containerPoint); return; }
    if (s.mode !== 'view' || !s.selected.length) return;
    if (s.dirty) { notify('Save or discard the shape changes first.'); return; }
    clearSelection();
  }

  function onMapDblClick(e: L.LeafletMouseEvent) {
    if (live.current.mode !== 'draw') return;
    L.DomEvent.stop(e);
    // A double-click arrives as click, click, dblclick — the second click
    // added a duplicate vertex at the same spot.
    if (drawRef.current.length) drawRef.current.pop();
    setDrawCount(drawRef.current.length);
    finishDraw();
  }

  function onMapMouseMove(e: L.LeafletMouseEvent) {
    const d = live.current.dims;
    if (coordsRef.current && d) {
      const [x, y] = latLngToPixel(d.h, e.latlng);
      coordsRef.current.textContent = `${x}, ${y} px`;
    }
    const drag = dragRef.current;
    if (!drag) {
      if (live.current.mode === 'draw' && rubberRef.current && drawRef.current.length) {
        rubberRef.current.setLatLngs([drawRef.current[drawRef.current.length - 1], e.latlng]);
      }
      return;
    }
    drag.moved = true;
    const sel = live.current.selected;
    if (drag.kind === 'vertex') {
      const id = sel[0];
      const w = id ? workingRef.current.get(id) : undefined;
      if (!w) return;
      w[drag.idx] = e.latlng;
      layersRef.current.get(id)?.setLatLngs(w);
      handlesRef.current[drag.idx]?.setLatLng(e.latlng);
    } else {
      const dLat = e.latlng.lat - drag.last.lat;
      const dLng = e.latlng.lng - drag.last.lng;
      drag.last = e.latlng;
      sel.forEach((id) => {
        const w = workingRef.current.get(id);
        if (!w) return;
        const next = w.map((ll) => L.latLng(ll.lat + dLat, ll.lng + dLng));
        workingRef.current.set(id, next);
        layersRef.current.get(id)?.setLatLngs(next);
      });
      if (sel.length === 1) {
        workingRef.current.get(sel[0])?.forEach((ll, i) => handlesRef.current[i]?.setLatLng(ll));
      }
    }
    if (!live.current.dirty) setDirty(true);
  }

  function onMouseUp() {
    const drag = dragRef.current;
    if (!drag) return;
    dragRef.current = null;
    mapRef.current?.dragging.enable();
    if (drag.kind === 'vertex' && !drag.moved) {
      setHandleIdx((cur) => (cur === drag.idx ? null : drag.idx));
    }
    if (drag.moved) {
      // The browser still fires a click for this press; swallow it.
      suppressClickRef.current = true;
      setTimeout(() => { suppressClickRef.current = false; }, 0);
      // Midpoint handles need re-seating after a move.
      setEditTick((t) => t + 1);
    }
  }

  function onShapeClick(id: string, e: L.LeafletMouseEvent) {
    const s = live.current;
    if (s.mode === 'draw') return; // let it reach the map → adds a vertex
    L.DomEvent.stopPropagation(e);
    if (s.mode !== 'view' || suppressClickRef.current) return;
    selectShape(id, e.originalEvent.shiftKey);
  }

  function onShapeMouseDown(id: string, e: L.LeafletMouseEvent) {
    const s = live.current;
    if (s.mode !== 'view' || !s.selected.includes(id)) return;
    L.DomEvent.stopPropagation(e);
    dragRef.current = { kind: 'move', last: e.latlng, moved: false };
    mapRef.current?.dragging.disable();
  }

  // Keep the refs current. Declared before every other effect on purpose:
  // effects run in order, so later ones in this commit see fresh values.
  useEffect(() => {
    live.current = { mode, selected, dirty, handleIdx, units, shapes, dims };
    actionsRef.current = {
      onMapClick, onMapDblClick, onMapMouseMove, onMouseUp, onShapeClick, onShapeMouseDown,
      startDraw, finishDraw, cancelDraw, undoVertex, enterView, clearSelection,
      discardEdits, deleteVertex, askDelete, fitView,
    };
  });

  // ── writes ─────────────────────────────────────────────────────────────
  async function saveNew() {
    const d = dims;
    if (!d || drawRef.current.length < 3) return;
    setError(null);
    const polygon = latLngsToPolygon(d.w, d.h, drawRef.current);

    let unit: Unit | undefined;
    const existingId = drawTarget ?? (assignTo || null);
    if (existingId) {
      unit = unitById.get(existingId);
      if (!unit) { setError('That unit no longer exists.'); return; }
      if (shapeByUnit.has(unit.id)) { setError(`${unit.identifier} already has a shape on this ${surfaceNoun}.`); return; }
    } else {
      const num = nNumber.trim();
      if (!num) { setError('Give the unit a number.'); return; }
      // Static routes under /{project} win over the [identifier] segment, so a
      // unit named after one would never be reachable.
      if (!isValidUnitIdentifier(num)) {
        setError(`“${num}” is a reserved word — its public page would never open.`); return;
      }
      if (units.some((u) => u.number.trim().toLowerCase() === num.toLowerCase())) {
        setError(`Number ${num} is already used on this ${surfaceNoun}.`); return;
      }
      const area = Number(nArea);
      if (!Number.isFinite(area) || area <= 0) { setError('Area must be a positive number of ft².'); return; }

      setBusy('save');
      const { data, error: err } = await db.from('units').insert({
        project_id: project.id,
        company_id: project.company_id,
        building_id: floor?.building_id ?? null,
        floor_id: surfaceFloorId,
        number: num,
        area_sqft: area,
        status: 'available',
        bedrooms: floor && nBeds ? Number(nBeds) || null : null,
        type_label: floor ? nType.trim() || null : null,
        facing: (nFacing || null) as Facing | null,
      }).select(UNIT_COLUMNS).single();
      if (err || !data) { setBusy(null); fail(err, 'Could not create the unit.'); return; }
      // UNIT_COLUMNS is a concatenation, so its type widens to `string` and
      // PostgREST's select parser yields GenericStringError. The row is real.
      unit = data as unknown as Unit;
      const created = unit;
      setUnits((prev) => [...prev, created]);
    }

    setBusy('save');
    const hasPrimary = shapes.some((s) => s.unit_id === unit!.id && s.is_primary);
    const { data: shape, error: shapeErr } = await db.from('unit_shapes').insert({
      unit_id: unit.id,
      floor_id: surfaceFloorId,
      company_id: project.company_id,
      polygon,
      is_primary: !hasPrimary,
    }).select('*').single();
    setBusy(null);
    if (shapeErr || !shape) {
      fail(shapeErr, 'Could not save the shape.');
      if (!existingId) notify(`Unit ${unit.identifier} was created without a shape — draw it from the list.`);
      return;
    }

    const saved = shape as UnitShape;
    setShapes((prev) => [...prev, saved]);
    drawRef.current = [];
    setDrawCount(0);
    setDrawTarget(null);
    renderDraw(false);
    setMode('view');
    notify(`Saved ${unit.identifier}.`);
    router.refresh();
  }

  async function saveShapes() {
    const d = dims;
    if (!d || !selected.length) return;
    setError(null);
    setBusy('save');
    const results = await Promise.all(selected.map(async (id) => {
      const w = workingRef.current.get(id);
      if (!w) return { id, polygon: null, error: null };
      const polygon = latLngsToPolygon(d.w, d.h, w);
      const { error: err } = await db.from('unit_shapes').update({ polygon }).eq('id', id);
      return { id, polygon, error: err };
    }));
    setBusy(null);
    const failed = results.find((r) => r.error);
    if (failed) { fail(failed.error, 'Could not save the shape.'); return; }

    setShapes((prev) => prev.map((s) => {
      const r = results.find((x) => x.id === s.id);
      return r?.polygon ? { ...s, polygon: r.polygon } : s;
    }));
    // Re-seat working copies on the clamped, rounded values that were stored.
    results.forEach((r) => {
      if (r.polygon) workingRef.current.set(r.id, toLatLngs(d.h, r.polygon));
    });
    setDirty(false);
    setHandleIdx(null);
    setEditTick((t) => t + 1);
    notify(selected.length === 1 ? 'Shape saved.' : `${selected.length} shapes saved.`);
    router.refresh();
  }

  async function setStatus(status: UnitStatus) {
    const ids = selectedUnits.map((u) => u.id);
    if (!ids.length) return;
    setError(null);
    setBusy('status');
    const { error: err } = await db.from('units').update({ status }).in('id', ids);
    setBusy(null);
    if (err) { fail(err, 'Could not change the status.'); return; }
    const at = new Date().toISOString();
    setUnits((prev) => prev.map((u) =>
      ids.includes(u.id) ? { ...u, status, status_changed_at: at } : u));
    router.refresh();
  }

  async function removeShapes() {
    const ids = [...selected];
    if (!ids.length) return;
    setError(null);
    setBusy('delete');
    const { error: err } = await db.from('unit_shapes').delete().in('id', ids);
    setBusy(null);
    if (err) { fail(err, 'Could not remove the shape.'); return; }
    setShapes((prev) => prev.filter((s) => !ids.includes(s.id)));
    workingRef.current.clear();
    setSelected([]);
    setHandleIdx(null);
    setDirty(false);
    setConfirm(false);
    notify(ids.length === 1 ? 'Shape removed — the unit is kept.' : `${ids.length} shapes removed.`);
    router.refresh();
  }

  async function deleteUnits() {
    const ids = selectedUnits.map((u) => u.id);
    if (!ids.length) return;
    setError(null);
    setBusy('delete');
    const { error: err } = await db.from('units').delete().in('id', ids);
    setBusy(null);
    if (err) { fail(err, 'Could not delete the unit.'); return; }
    setUnits((prev) => prev.filter((u) => !ids.includes(u.id)));
    setShapes((prev) => prev.filter((s) => !ids.includes(s.unit_id)));
    workingRef.current.clear();
    setSelected([]);
    setHandleIdx(null);
    setDirty(false);
    setConfirm(false);
    notify(ids.length === 1 ? 'Unit deleted.' : `${ids.length} units deleted.`);
    router.refresh();
  }

  async function saveStoredDims() {
    if (!dims) return;
    setError(null);
    setBusy('dims');
    const { error: err } = floor
      ? await db.from('floors').update({ plan_width: dims.w, plan_height: dims.h }).eq('id', floor.id)
      : await db.from('projects').update({ site_plan_width: dims.w, site_plan_height: dims.h }).eq('id', project.id);
    setBusy(null);
    if (err) { fail(err, 'Could not save the image size.'); return; }
    notify('Stored image size updated.');
    router.refresh();
  }

  // ── refreshed props → working data ─────────────────────────────────────
  // Every write here ends in router.refresh(); this is where that payload
  // lands. `reconcile` keeps identities, so a refresh that changed nothing
  // costs nothing and never disturbs a selection, an unsaved drag or a draw.
  useEffect(() => {
    setUnits((local) => reconcile(props.units, local));
  }, [props.units]);

  useEffect(() => {
    setShapes((local) => reconcile(props.shapes, local));
  }, [props.shapes]);

  // ── the plan image ─────────────────────────────────────────────────────
  // Loaded ONCE, as an element, and handed to Leaflet as-is further down. The
  // natural size it reports is the coordinate space every polygon is stored in.
  // The stored size is read through a ref: storing a corrected size must not
  // re-request the artwork and reset the view.
  const fallbackRef = useRef({ w: fallbackWidth, h: fallbackHeight });
  fallbackRef.current = { w: fallbackWidth, h: fallbackHeight };

  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const w = img.naturalWidth || fallbackRef.current.w || 0;
      const h = img.naturalHeight || fallbackRef.current.h || 0;
      if (!w || !h) { setImgFailed(true); return; }
      img.alt = '';
      setImgFailed(false);
      setPlan({ img, w, h });
    };
    img.onerror = () => { if (!cancelled) setImgFailed(true); };
    // A retry has to miss the cache, or a transiently failed response is all
    // the browser will ever hand back.
    img.src = attempt === 0
      ? imageUrl
      : `${imageUrl}${imageUrl.includes('?') ? '&' : '?'}retry=${attempt}`;
    return () => { cancelled = true; };
  }, [imageUrl, attempt]);

  // ── map init (once per mount, independent of the image) ────────────────
  // The map deliberately does NOT depend on the image or its size. Tying the
  // two together is what made the background a one-shot: the only place it was
  // ever attached was inside this effect, so anything that skipped or re-ran
  // the effect left a live map with polygons and no plan behind them.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const map = L.map(el, {
      crs: L.CRS.Simple,
      minZoom: -6,
      maxZoom: 4,
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      attributionControl: false,
      zoomControl: false,
      doubleClickZoom: false,
      maxBoundsViscosity: 0.5,
      // The map now outlives the artwork, so it exists for a moment with no
      // view at all. Panning or zooming one has no defined centre, so the
      // handlers stay off until the plan sets the coordinate space below.
      dragging: false,
      scrollWheelZoom: false,
      touchZoom: false,
      boxZoom: false,
      keyboard: false,
    });
    map.createPane('pe-draw').style.zIndex = '640';
    map.createPane('pe-handles').style.zIndex = '660';

    drawGroupRef.current = L.layerGroup().addTo(map);
    editGroupRef.current = L.layerGroup().addTo(map);

    map.on('click', (e) => actionsRef.current?.onMapClick(e));
    map.on('dblclick', (e) => actionsRef.current?.onMapDblClick(e));
    map.on('mousemove', (e) => actionsRef.current?.onMapMouseMove(e));
    map.on('mouseout', () => { if (coordsRef.current) coordsRef.current.textContent = ''; });
    const onUp = () => actionsRef.current?.onMouseUp();
    window.addEventListener('mouseup', onUp);

    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(el);
    mapRef.current = map;
    setMapEpoch((n) => n + 1);

    return () => {
      window.removeEventListener('mouseup', onUp);
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
      layersRef.current.clear();
      handlesRef.current = [];
      drawGroupRef.current = null;
      editGroupRef.current = null;
    };
  }, []);

  // ── background + coordinate space ──────────────────────────────────────
  // Re-runs for every (map, image) pair, so a rebuilt map always gets its
  // background back and a replaced plan swaps in without a remount. Leaflet is
  // handed the already-decoded element, so there is no second request to lose.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !plan) return;
    const bounds = L.latLngBounds(imageBounds(plan.w, plan.h));
    map.setMaxBounds(bounds.pad(0.6));
    // `ImageOverlay` accepts an <img> element (leaflet-src `_initImage`:
    // `wasElementSupplied`), which is the whole point here — it adopts the
    // decoded element instead of issuing a second request that could fail.
    // @types/leaflet only declares the string form.
    const overlay = L.imageOverlay(plan.img as unknown as string, bounds).addTo(map);
    overlayRef.current = overlay;
    // Runs for a new map or a new coordinate space, never for a data refresh,
    // so this cannot yank the view out from under someone mid-edit.
    map.fitBounds(bounds, { padding: [16, 16] });
    map.dragging.enable();
    map.scrollWheelZoom.enable();
    map.touchZoom.enable();
    map.boxZoom.enable();
    map.keyboard.enable();
    return () => {
      overlay.remove();
      if (overlayRef.current === overlay) overlayRef.current = null;
    };
  }, [plan, mapEpoch]);

  // ── shape layers (rebuilt whenever the working data changes) ───────────
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !dims) return;
    layersRef.current.forEach((l) => l.remove());
    layersRef.current.clear();

    surfaceShapes.forEach((s) => {
      const unit = unitById.get(s.unit_id);
      if (!unit || !Array.isArray(s.polygon) || s.polygon.length < 3) return;
      const isSel = selected.includes(s.id);
      const latlngs = workingRef.current.get(s.id) ?? toLatLngs(dims.h, s.polygon);
      const layer = L.polygon(latlngs, shapeStyle(unit.status, isSel))
        .bindTooltip(unit.identifier, { permanent: true, direction: 'center', className: 'pe-label' })
        .addTo(map);
      layer.on('click', (e: L.LeafletMouseEvent) => actionsRef.current?.onShapeClick(s.id, e));
      layer.on('mousedown', (e: L.LeafletMouseEvent) => actionsRef.current?.onShapeMouseDown(s.id, e));
      layersRef.current.set(s.id, layer);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [surfaceShapes, unitById, dims, mapEpoch]);

  // ── selection styling ──────────────────────────────────────────────────
  useEffect(() => {
    layersRef.current.forEach((layer, id) => {
      const s = shapes.find((x) => x.id === id);
      const unit = s ? unitById.get(s.unit_id) : undefined;
      if (!unit) return;
      const isSel = selected.includes(id);
      layer.setStyle(shapeStyle(unit.status, isSel));
      const el = layer.getElement() as SVGElement | null;
      if (el) el.style.cursor = isSel ? 'move' : 'pointer';
    });
  }, [selected, shapes, unitById]);

  // ── vertex handles ─────────────────────────────────────────────────────
  useEffect(() => {
    rebuildHandles(mode === 'view' && selected.length === 1 ? selected[0] : null, handleIdx);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, selected, handleIdx, editTick, dims, mapEpoch]);

  // ── keyboard ───────────────────────────────────────────────────────────
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const a = actionsRef.current;
      const s = live.current;
      if (!a) return;
      const mod = e.ctrlKey || e.metaKey;
      switch (e.key) {
        case 'Escape':
          if (s.mode !== 'view') a.cancelDraw();
          else if (s.dirty) a.discardEdits();
          else a.clearSelection();
          break;
        case 'Enter':
          if (s.mode === 'draw') { e.preventDefault(); a.finishDraw(); }
          break;
        case 'd': case 'D':
          if (!mod) a.startDraw(null);
          break;
        case 'v': case 'V':
          if (!mod) a.enterView();
          break;
        case 'f': case 'F':
          if (!mod) a.fitView();
          break;
        case 'z': case 'Z':
          if (mod && s.mode !== 'view') { e.preventDefault(); a.undoVertex(); }
          break;
        case 'Delete': case 'Backspace':
          if (s.mode !== 'view') { e.preventDefault(); a.undoVertex(); }
          else if (s.selected.length) {
            e.preventDefault();
            if (s.handleIdx !== null) a.deleteVertex(); else a.askDelete();
          }
          break;
        default:
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => () => { if (noticeTimer.current) clearTimeout(noticeTimer.current); }, []);

  // ── list ───────────────────────────────────────────────────────────────
  const q = filter.trim().toLowerCase();
  const listUnits = q
    ? sortedUnits.filter((u) => u.identifier.toLowerCase().includes(q) || u.number.toLowerCase().includes(q))
    : sortedUnits;

  function onListClick(u: Unit, additive: boolean) {
    const shape = shapeByUnit.get(u.id);
    if (!shape) { startDraw(u.id); return; }
    if (mode !== 'view') return;
    selectShape(shape.id, additive);
    if (!additive) focusShape(shape.id);
  }

  const one = selectedUnits.length === 1 ? selectedUnits[0] : null;

  // ── render ─────────────────────────────────────────────────────────────
  return (
    <div className="flex h-full min-h-0 flex-col">
      <style>{CSS}</style>

      {hint && (
        <div className="shrink-0 border-b border-[color:var(--color-line)] bg-white px-5 py-3">
          <p className="text-[13.5px] font-semibold">{hint.title}</p>
          <p className="mt-0.5 max-w-2xl text-[12.5px] text-[color:var(--color-muted)]">{hint.body}</p>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
      {/* canvas */}
      <div className="relative min-w-0 flex-1">
        <div
          ref={containerRef}
          className={`pe-map absolute inset-0 ${mode === 'draw' ? 'pe-draw' : ''} ${showLabels ? '' : 'pe-hide-labels'}`}
        />

        {!dims && (
          <div className="absolute inset-0 z-[750] flex items-center justify-center bg-[color:var(--color-paper-2)] px-6 text-center text-[13px] text-[color:var(--color-muted)]">
            {imgFailed ? (
              <div>
                <p className="text-[13.5px] font-semibold text-[color:var(--color-ink)]">
                  The plan image didn’t load
                </p>
                <p className="mx-auto mt-1 max-w-sm">
                  Nothing can be drawn without it — the image’s pixels are the coordinate
                  space. Try again, or re-upload the {surfaceNoun} on the project page.
                </p>
                <button type="button" className="pe-btn mt-3" onClick={() => { setImgFailed(false); setAttempt((a) => a + 1); }}>
                  Try again
                </button>
              </div>
            ) : (
              'Loading plan image…'
            )}
          </div>
        )}

        <div className="panel absolute left-3 top-3 z-[700] flex flex-col overflow-hidden">
          <button type="button" className="pe-ctl" title="Zoom in" onClick={() => mapRef.current?.zoomIn()}>+</button>
          <button type="button" className="pe-ctl" title="Zoom out" onClick={() => mapRef.current?.zoomOut()}>−</button>
          <button type="button" className="pe-ctl" title="Fit (F)" onClick={fitView}>⤢</button>
          <button type="button" className={`pe-ctl ${showLabels ? 'on' : ''}`} title="Labels"
                  onClick={() => setShowLabels((v) => !v)}>Aa</button>
        </div>

        <div className="panel absolute left-3 top-[156px] z-[700] px-2.5 py-1.5 text-[11.5px] text-[color:var(--color-muted)]">
          {mode === 'draw' && (drawTargetUnit
            ? <>Drawing <span className="mono font-semibold text-[color:var(--color-ink)]">{drawTargetUnit.identifier}</span> · {drawCount} pt</>
            : <>Drawing · {drawCount} pt</>)}
          {mode === 'name' && 'Name the shape in the panel'}
          {mode === 'view' && selected.length === 0 && 'Click a shape to select'}
          {mode === 'view' && selected.length > 0 && (dirty ? 'Unsaved changes' : `${selected.length} selected`)}
        </div>

        <div ref={coordsRef} className="mono panel absolute bottom-3 left-3 z-[700] min-w-[92px] px-2.5 py-1 text-[11px] text-[color:var(--color-muted)]" />

        <div className="panel absolute bottom-3 right-3 z-[700] flex flex-wrap gap-x-3 gap-y-1 px-3 py-1.5 text-[11px]">
          {UNIT_STATUSES.map((s) => (
            <span key={s} className="flex items-center gap-1.5">
              <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: STATUS_COLOR[s] }} />
              {STATUS_LABEL[s]}
            </span>
          ))}
        </div>
      </div>

      {/* side panel */}
      <aside className="flex w-[300px] shrink-0 flex-col border-l border-[color:var(--color-line)] bg-white">
        <div className="border-b border-[color:var(--color-line-soft)] px-4 py-3">
          <div className="flex gap-1.5">
            <button type="button" className={`pe-btn ${mode !== 'view' ? 'on' : ''}`} onClick={() => startDraw(null)}
                    disabled={!dims}>
              Draw <span className="pe-kbd">D</span>
            </button>
            <button type="button" className={`pe-btn ${mode === 'view' ? 'on' : ''}`} onClick={enterView}>
              Select <span className="pe-kbd">V</span>
            </button>
            <button type="button" className="pe-btn" onClick={fitView} disabled={!dims}>
              Fit <span className="pe-kbd">F</span>
            </button>
          </div>
          <p className="mono mt-2 text-[11.5px] text-[color:var(--color-muted)]">
            {units.length} unit{units.length === 1 ? '' : 's'} · {surfaceShapes.length} drawn
            {unshaped.length > 0 && <span className="text-[#a8620b]"> · {unshaped.length} without a shape</span>}
            {dims && <> · {dims.w}×{dims.h} px</>}
          </p>
        </div>

        {(error || notice) && (
          <div className="px-4 pt-3">
            {error && (
              <p className="rounded-md bg-[#fdecec] px-3 py-2 text-[12.5px] font-medium text-[color:var(--color-booked)]">
                {error}
              </p>
            )}
            {notice && !error && (
              <p className="rounded-md bg-[color:var(--color-accent-bg)] px-3 py-2 text-[12.5px] font-medium text-[color:var(--color-accent)]">
                {notice}
              </p>
            )}
          </div>
        )}

        {dimsMismatch && dims && (
          <div className="mx-4 mt-3 rounded-md bg-[#fdf3e3] px-3 py-2 text-[12px] text-[#a8620b]">
            The image is {dims.w}×{dims.h} px but the stored size is{' '}
            {storedW && storedH ? `${storedW}×${storedH}` : 'not set'}. Shapes are drawn against the
            image; the map projection uses the stored size, so they should match.
            <button type="button" className="pe-btn mt-2 w-full" disabled={busy === 'dims'} onClick={saveStoredDims}>
              {busy === 'dims' ? 'Saving…' : `Store ${dims.w}×${dims.h} as the plan size`}
            </button>
          </div>
        )}

        <div className="border-b border-[color:var(--color-line-soft)] px-4 py-3">
          {/* draw */}
          {mode === 'draw' && (
            <div className="flex flex-col gap-2.5">
              {drawTargetUnit && (
                <p className="text-[13px]">
                  Drawing the shape for{' '}
                  <span className="mono font-semibold">{drawTargetUnit.identifier}</span>
                </p>
              )}
              <p className="text-[12px] text-[color:var(--color-muted)]">
                Click to add points. Close with a double-click, <span className="pe-kbd">Enter</span>, or by
                clicking the first point. <span className="pe-kbd">Backspace</span> removes the last point,{' '}
                <span className="pe-kbd">Esc</span> cancels.
              </p>
              <div className="flex gap-1.5">
                <button type="button" className="pe-btn primary flex-1" onClick={finishDraw} disabled={drawCount < 3}>
                  Close shape
                </button>
                <button type="button" className="pe-btn" onClick={undoVertex} disabled={drawCount === 0}>Undo point</button>
                <button type="button" className="pe-btn" onClick={cancelDraw}>Cancel</button>
              </div>
            </div>
          )}

          {/* name */}
          {mode === 'name' && (
            <div className="flex flex-col gap-2.5">
              <p className="hd">New shape · {drawCount} points</p>
              {drawTargetUnit ? (
                <p className="text-[13px]">
                  Shape for <span className="mono font-semibold">{drawTargetUnit.identifier}</span>
                </p>
              ) : (
                <>
                  {unshaped.length > 0 && (
                    <label className="flex flex-col gap-1">
                      <span className="hd">Unit</span>
                      <select className="field" value={assignTo} onChange={(e) => setAssignTo(e.target.value)}>
                        <option value="">New unit…</option>
                        {unshaped.map((u) => (
                          <option key={u.id} value={u.id}>{u.identifier} — no shape yet</option>
                        ))}
                      </select>
                    </label>
                  )}
                  {!assignTo && (
                    <>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="flex flex-col gap-1">
                          <span className="hd">Number</span>
                          <input className="field mono" value={nNumber} autoFocus
                                 onChange={(e) => setNNumber(e.target.value)}
                                 onKeyDown={(e) => { if (e.key === 'Enter') saveNew(); }}
                                 placeholder={floor ? '01' : '12'} />
                        </label>
                        <label className="flex flex-col gap-1">
                          <span className="hd">Area ft²</span>
                          <input className="field mono" inputMode="decimal" value={nArea}
                                 onChange={(e) => setNArea(e.target.value)}
                                 onKeyDown={(e) => { if (e.key === 'Enter') saveNew(); }}
                                 placeholder={floor ? '1050' : '1200'} />
                        </label>
                        {floor && (
                          <>
                            <label className="flex flex-col gap-1">
                              <span className="hd">Bedrooms</span>
                              <input className="field mono" inputMode="numeric" value={nBeds}
                                     onChange={(e) => setNBeds(e.target.value)} placeholder="2" />
                            </label>
                            <label className="flex flex-col gap-1">
                              <span className="hd">Type label</span>
                              <input className="field" value={nType}
                                     onChange={(e) => setNType(e.target.value)} placeholder="2BHK-A" />
                            </label>
                          </>
                        )}
                        <label className={`flex flex-col gap-1 ${floor ? 'col-span-2' : ''}`}>
                          <span className="hd">Facing</span>
                          <select className="field" value={nFacing} onChange={(e) => setNFacing(e.target.value)}>
                            <option value="">—</option>
                            {FACINGS.map((f) => <option key={f} value={f}>{f}</option>)}
                          </select>
                        </label>
                      </div>
                      <p className="text-[11px] text-[color:var(--color-muted)]">
                        Identifier composes automatically from{' '}
                        <span className="mono">{project.identifier_pattern}</span>.
                      </p>
                    </>
                  )}
                </>
              )}
              <div className="flex gap-1.5">
                <button type="button" className="pe-btn primary flex-1" onClick={saveNew} disabled={busy === 'save'}>
                  {busy === 'save' ? 'Saving…' : 'Save'}
                </button>
                <button type="button" className="pe-btn" onClick={() => { renderDraw(false); setMode('draw'); }}>
                  Back
                </button>
                <button type="button" className="pe-btn" onClick={cancelDraw}>Cancel</button>
              </div>
            </div>
          )}

          {/* view, nothing selected */}
          {mode === 'view' && selectedUnits.length === 0 && (
            <p className="text-[12px] text-[color:var(--color-muted)]">
              Click a shape to select it; <span className="pe-kbd">Shift</span>+click adds to the selection.
              Press <span className="pe-kbd">D</span> to draw a new unit, or pick a unit marked
              <span className="ml-1 rounded border border-[#f0d9b5] bg-[#fdf3e3] px-1 py-px text-[10px] font-semibold text-[#a8620b]">Draw</span>{' '}
              in the list to give it a shape.
            </p>
          )}

          {/* view, selection */}
          {mode === 'view' && selectedUnits.length > 0 && (
            <div className="flex flex-col gap-2.5">
              {one ? (
                <div>
                  <p className="mono text-[15px] font-semibold leading-tight">{one.identifier}</p>
                  <p className="mt-0.5 text-[12px] text-[color:var(--color-muted)]">
                    {one.type_label ?? (one.bedrooms ? `${one.bedrooms} BHK` : floor ? 'Unit' : 'Plot')}
                    {' · '}{Number(one.area_sqft).toLocaleString('en-IN')} ft²
                    {one.facing && ` · ${one.facing}`}
                  </p>
                </div>
              ) : (
                <p className="text-[13px] font-semibold">{selectedUnits.length} units selected</p>
              )}

              <label className="flex flex-col gap-1">
                <span className="hd">Status</span>
                <select
                  className="field"
                  value={one ? one.status : ''}
                  disabled={busy === 'status'}
                  onChange={(e) => { if (e.target.value) setStatus(e.target.value as UnitStatus); }}
                  style={one ? { color: STATUS_COLOR[one.status], borderColor: STATUS_COLOR[one.status], fontWeight: 600 } : undefined}
                >
                  {!one && <option value="">Set for all…</option>}
                  {UNIT_STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
                </select>
              </label>

              <p className="text-[11.5px] text-[color:var(--color-muted)]">
                {one
                  ? (handleIdx !== null
                    ? `Point ${handleIdx + 1} selected — Delete removes it.`
                    : 'Drag a point to reshape, a midpoint to add a point, or the shape to move it.')
                  : 'Drag any selected shape to move them together.'}
              </p>

              {one && handleIdx !== null && (
                <button type="button" className="pe-btn full" onClick={deleteVertex}>
                  Remove point {handleIdx + 1}
                </button>
              )}

              {dirty && (
                <div className="flex gap-1.5">
                  <button type="button" className="pe-btn primary flex-1" onClick={saveShapes} disabled={busy === 'save'}>
                    {busy === 'save' ? 'Saving…' : one ? 'Save shape' : `Save ${selected.length} shapes`}
                  </button>
                  <button type="button" className="pe-btn" onClick={discardEdits}>Discard</button>
                </div>
              )}

              {!confirm ? (
                <button type="button" className="pe-btn danger full" onClick={() => setConfirm(true)}>
                  Delete… <span className="pe-kbd">Del</span>
                </button>
              ) : (
                <div className="flex flex-col gap-1.5 rounded-md border border-[#f3c2c2] bg-[#fdecec] p-2.5">
                  <p className="text-[12.5px] font-medium text-[color:var(--color-booked)]">
                    {one ? `Delete ${one.identifier}?` : `Delete ${selectedUnits.length} units?`}
                  </p>
                  <button type="button" className="pe-btn full" disabled={busy === 'delete'} onClick={removeShapes}>
                    Remove the shape only — keep the unit
                  </button>
                  <button type="button" className="pe-btn danger full" disabled={busy === 'delete'} onClick={deleteUnits}>
                    {busy === 'delete' ? 'Deleting…' : 'Delete the unit and its shape — cannot be undone'}
                  </button>
                  <button type="button" className="pe-btn full" onClick={() => setConfirm(false)}>Cancel</button>
                </div>
              )}

              <p className="text-[11px] text-[color:var(--color-faint)]">
                Other unit fields are edited on the project page.
              </p>
              <button type="button" className="pe-btn full" onClick={clearSelection}>
                Done <span className="pe-kbd">Esc</span>
              </button>
            </div>
          )}
        </div>

        {/* unit list */}
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="px-4 pt-3">
            <input className="field" placeholder="Filter units…" value={filter}
                   onChange={(e) => setFilter(e.target.value)} />
          </div>
          <ul className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
            {listUnits.length === 0 && (
              <li className="px-2.5 py-2 text-[12px] text-[color:var(--color-muted)]">
                {units.length === 0 ? `No units on this ${surfaceNoun} yet — draw one.` : 'No matches.'}
              </li>
            )}
            {listUnits.map((u) => {
              const shape = shapeByUnit.get(u.id);
              const isSel = shape ? selected.includes(shape.id) : false;
              return (
                <li key={u.id}>
                  <button
                    type="button"
                    onClick={(e) => onListClick(u, e.shiftKey)}
                    className={`flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-[12.5px] hover:bg-[color:var(--color-paper-2)] ${isSel ? 'bg-[color:var(--color-accent-bg)] font-semibold' : ''}`}
                  >
                    {shape ? (
                      <i className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: STATUS_COLOR[u.status] }} />
                    ) : (
                      <i className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm border border-dashed border-[#a8620b]" />
                    )}
                    <span className="mono truncate">{u.identifier}</span>
                    <span className="ml-auto shrink-0 text-[11px] text-[color:var(--color-muted)]">
                      {shape
                        ? `${Number(u.area_sqft).toLocaleString('en-IN')} ft²`
                        : <span className="rounded border border-[#f0d9b5] bg-[#fdf3e3] px-1 py-px text-[10px] font-semibold text-[#a8620b]">Draw</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </aside>
      </div>
    </div>
  );
}
