'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ELEV, fitCamera, nearestAngle } from '@/lib/office/camera';
import type { Viewport } from '@/lib/office/projection';
import type { Scene } from '@/lib/office/scene';
import { back, COMPOUND, escapeKeepsCard, selectFloor, selectTower, selectUnit, viewForTower, viewForUnit, type View } from '@/lib/office/view-state';
import type { UnitPrivate } from '@/server/office/services/office-model.service';
import SvgScene from '../renderer/SvgScene';
import { PICK_ATTR } from '../renderer/types';
import { useCamera } from '../renderer/use-camera';
import Breadcrumb from './Breadcrumb';
import FloorHoverCard from './FloorHoverCard';
import FloorSelector from './FloorSelector';
import Legend from './Legend';
import UnitCard, { type CardEnquiry } from './UnitCard';
import { useFloorHover } from './useFloorHover';
import { useOfficeLiveStatus } from './useOfficeLiveStatus';
import './viewer.css';

type P3 = [number, number, number];

/**
 * The managed-office model viewer: compound → tower → floor → unit.
 * The scene arrives as plain data built on the server; lease-derived facts
 * arrive separately (`privateByUnit`) and only on staff pages.
 */
export default function OfficeViewer({
  scene: serverScene, privateByUnit = null, className = '', projectId = null, canSetStatus = false,
  initialUnitId = null, initialTowerId = null, enquiry = null, homeLink = null, liveProjectId = null,
}: {
  scene: Scene;
  privateByUnit?: Record<string, UnitPrivate> | null;
  /** Staff pages only: lets viewers and up change a unit's status from its card. */
  projectId?: string | null;
  canSetStatus?: boolean;
  /** Public page: open this unit's card first (`?unit=` deep link). */
  initialUnitId?: string | null;
  /** Staff page: open framed on this tower (`?tower=` link from View in Map); an unknown id opens the compound. */
  initialTowerId?: string | null;
  /** Public page only: lets visitors enquire about an open unit from its card. */
  enquiry?: CardEnquiry | null;
  /** Public page: a way back to the project's landing page, shown in the rail. */
  homeLink?: { href: string; label: string } | null;
  /** Live status (Phase 6): subscribe to this project's office-unit changes. */
  liveProjectId?: string | null;
  className?: string;
}) {
  const scene = useOfficeLiveStatus(liveProjectId, serverScene);
  const camera = useCamera({ yaw: -0.42, elev: ELEV.compound, zoom: 1, tx: 0, ty: 0 });
  const [view, setView] = useState<View>(COMPOUND);
  const [tint, setTint] = useState(false);
  // Two ways to point at a floor: its row in the floor list (tower view), or the model itself (hover details).
  const [hover, setHover] = useState<string | null>(null);
  const modelHover = useFloorHover(scene, view.kind === 'compound' || view.kind === 'tower');
  const clearModelHover = modelHover.clear;
  const viewRef = useRef(view);
  const vpRef = useRef<Viewport>({ w: 1, h: 1 });
  const fitted = useRef(false);

  const pointsFor = useCallback((v: View): P3[] => {
    const tower = v.kind === 'compound' ? null : scene.towers.find((t) => t.id === v.towerId);
    if (!tower) {
      const pts: P3[] = scene.site.map(([x, y]) => [x, y, 0]);
      for (const t of scene.towers) for (const f of t.floors) for (const [x, y] of f.ring) pts.push([x, y, f.z0], [x, y, f.z]);
      return pts;
    }
    if (v.kind === 'tower') return tower.floors.flatMap((f) => f.ring.flatMap(([x, y]) => [[x, y, f.z0], [x, y, f.z]] as P3[]));
    const floor = tower.floors.find((f) => f.id === (v.kind === 'compound' ? '' : (v as { floorId: string }).floorId));
    if (!floor) return tower.ring.map(([x, y]) => [x, y, 0]);
    if (v.kind === 'unit') {
      const unit = floor.units.find((u) => u.id === v.unitId);
      if (unit) return unit.poly.map(([x, y]) => [x, y, floor.z]);
    }
    return floor.ring.map(([x, y]) => [x, y, floor.z]);
  }, [scene]);

  const go = useCallback((v: View, instant = false) => {
    viewRef.current = v;
    setView(v);
    if (v.kind !== 'tower') setHover(null);
    // The camera is about to move under a still pointer: what it rested on is no longer there.
    clearModelHover();
    const vp = vpRef.current;
    const yaw = camera.cam.current.yaw;
    const pts = pointsFor(v);
    if (pts.length === 0) return;
    if (v.kind === 'compound' || v.kind === 'tower') {
      const elev = ELEV[v.kind];
      const f = fitCamera(pts, elev, yaw, vp, v.kind === 'compound' ? 0.78 : 0.66);
      camera.goTo({ elev, ...f, mix: 0 }, instant ? 0 : 780);
      return;
    }
    // A plan is read square-on: the yaw unwinds to the nearest 0 during the same move.
    const elev = ELEV[v.kind];
    const f = fitCamera(pts, elev, 0, vp, v.kind === 'floor' ? 0.62 : 0.5);
    camera.goTo({ yaw: nearestAngle(0, yaw), elev, ...f, mix: 1 }, instant ? 0 : v.kind === 'floor' ? 900 : 720);
  }, [camera, pointsFor, clearModelHover]);

  const onResize = useCallback((vp: Viewport) => {
    vpRef.current = vp;
    if (!fitted.current && vp.w > 1 && vp.h > 1) {
      fitted.current = true;
      go(
        (initialUnitId && viewForUnit(scene, initialUnitId))
          || (initialTowerId && viewForTower(scene, initialTowerId))
          || COMPOUND,
        true,
      );
    }
  }, [go, initialUnitId, initialTowerId, scene]);

  const onTap = useCallback((x: number, y: number) => {
    const hit = document.elementFromPoint(x, y);
    if (!hit || hit.closest('.ov-panel')) return;
    const towerId = hit.getAttribute(PICK_ATTR.tower);
    const floorId = hit.getAttribute(PICK_ATTR.floor);
    const unitId = hit.getAttribute(PICK_ATTR.unit);
    const v = viewRef.current;
    if (unitId && (v.kind === 'floor' || v.kind === 'unit')) { go(selectUnit(v, unitId)); return; }
    if (!towerId) return;
    if (v.kind === 'compound' || v.towerId !== towerId) { go(selectTower(v, towerId)); return; }
    if (floorId) go(selectFloor(v, towerId, floorId));
  }, [go]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      // Escape inside the card's enquiry form must not close the card and lose the typing.
      if (escapeKeepsCard(e.target as HTMLElement | null)) return;
      const v = viewRef.current;
      if (v.kind !== 'compound') go(back(v));
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [go]);

  const hoverFloorId = modelHover.hovered?.floor.id ?? hover;
  const input = useMemo(() => ({ scene, view, tint, hoverFloorId }), [scene, view, tint, hoverFloorId]);

  const tower = view.kind === 'compound' ? null : scene.towers.find((t) => t.id === view.towerId) ?? null;
  const floor = tower && (view.kind === 'floor' || view.kind === 'unit') ? tower.floors.find((f) => f.id === view.floorId) ?? null : null;
  const unit = floor && view.kind === 'unit' ? floor.units.find((u) => u.id === view.unitId) ?? null : null;

  if (scene.towers.length === 0) {
    return (
      <div className={`ov-root ${className}`}>
        <p className="ov-panel ov-crumb" role="status">No towers have been drawn for {scene.name} yet.</p>
      </div>
    );
  }

  return (
    <div className={`ov-root ${className}`} {...modelHover.bind}>
      <SvgScene input={input} camera={camera} onTap={onTap} onResize={onResize} />
      {/* OpenStreetMap data is ODbL: credit it wherever its roads are shown (landscaping design, L6). */}
      {scene.roadsSource === 'osm' && (
        <a className="ov-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
          © OpenStreetMap contributors
        </a>
      )}
      <Breadcrumb view={view} scene={scene} onGo={go} />
      {tower && tower.floors.length > 0 && (
        <FloorSelector
          tower={tower}
          currentFloorId={floor?.id ?? null}
          onPick={(id) => go(selectFloor(viewRef.current, tower.id, id))}
          onHover={(id) => { if (viewRef.current.kind === 'tower') setHover(id); }}
        />
      )}
      {unit && floor && tower && <UnitCard key={unit.id} unit={unit} floor={floor} tower={tower} staff={privateByUnit?.[unit.id] ?? null} projectId={projectId} canSetStatus={canSetStatus} enquiry={enquiry} />}
      {floor && <Legend />}
      {modelHover.hovered && (
        <FloorHoverCard
          hover={modelHover.hovered}
          cardRef={modelHover.cardRef}
          hint={view.kind === 'tower' && view.towerId === modelHover.hovered.tower.id ? 'Click to open the floor plan' : 'Click to open this tower'}
        />
      )}
      <div className="ov-panel ov-rail">
        {homeLink && <Link href={homeLink.href} className="ov-home"><span aria-hidden>←</span> {homeLink.label}</Link>}
        <button type="button" className="ov-tgl" aria-pressed={tint} onClick={() => setTint((t) => !t)}>
          Tint by availability
        </button>
        <p className="ov-hint">Drag to move · right-drag or Shift + drag to turn · scroll or pinch to zoom · hover a floor for its details · click a tower, a floor, then a unit · Esc goes back.</p>
      </div>
    </div>
  );
}
