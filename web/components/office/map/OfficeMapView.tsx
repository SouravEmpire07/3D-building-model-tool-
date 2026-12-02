'use client';

import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ELEV, fitCamera } from '@/lib/office/camera';
import { makeMapFrame, mapCamera, type MapFrameInput } from '@/lib/office/map-frame';
import { siteBox, type GroundBox, type Viewport } from '@/lib/office/projection';
import type { Scene } from '@/lib/office/scene';
import { COMPOUND } from '@/lib/office/view-state';
import SvgScene from '../renderer/SvgScene';
import { LAWN } from '../renderer/svg-renderer';
import { PICK_ATTR } from '../renderer/types';
import { useCamera } from '../renderer/use-camera';
import FloorHoverCard from '../viewer/FloorHoverCard';
import { useFloorHover } from '../viewer/useFloorHover';
import { useOfficeLiveStatus } from '../viewer/useOfficeLiveStatus';
import { OFM_STYLE, prepareParallelMap } from './parallel-map';
import '../viewer/viewer.css';

/** How far past the park the camera may roam, metres. */
const PAN_MARGIN_M = 3000;

export type OfficeMapViewProps = {
  /** The park in map metres, already clipped to the park outline (see the page). */
  scene: Scene;
  /** What the scene was converted with; rebuilt here to mirror the camera onto the map. */
  frameInput: MapFrameInput;
  projectId: string;
  /** Live status: subscribe to this project's office-unit changes, as the staff 3D view does. */
  liveProjectId?: string | null;
};

/**
 * View in Map (design docs/superpowers/specs/2026-12-01-office-map-view-design.md): the free street map underneath,
 * driven every frame by our own camera, and the park drawn on top by the same SVG renderer as Open 3D view.
 * MapLibre takes no input of its own; drags, wheel and pinch move OUR camera (`useCamera`), and each camera frame
 * jumps the map to match, then redraws it synchronously so the two never drift apart while moving.
 */
export default function OfficeMapView({ scene: serverScene, frameInput, projectId, liveProjectId = null }: OfficeMapViewProps) {
  const scene = useOfficeLiveStatus(liveProjectId, serverScene);
  const frameKey = JSON.stringify(frameInput);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the value, not the prop's identity
  const frame = useMemo(() => makeMapFrame(frameInput), [frameKey]);
  const camera = useCamera({ yaw: -0.42, elev: ELEV.compound, zoom: 1, tx: 0, ty: 0 });
  const router = useRouter();
  const [tint, setTint] = useState(false);
  const [mapDown, setMapDown] = useState(false);
  const mapEl = useRef<HTMLDivElement>(null);
  const fitted = useRef(false);

  useEffect(() => {
    const el = mapEl.current;
    if (!el) return;
    let styled = false;
    let alive = true;
    let redrawQueued = false;
    const map = new maplibregl.Map({
      container: el,
      style: OFM_STYLE,
      interactive: false,
      attributionControl: false,
      maxPitch: 85,
      maxZoom: 24,
      fadeDuration: 0,
      ...mapCamera(camera.cam.current, frame),
    });
    const sync = () => {
      map.jumpTo(mapCamera(camera.cam.current, frame));
      // Redraw synchronously (same frame as our SVG), but once per task, not per camera update: two fingers move
      // the camera twice a frame, and the map's draw is the expensive half (~9 ms here).
      if (styled && !redrawQueued) {
        redrawQueued = true;
        queueMicrotask(() => {
          redrawQueued = false;
          if (alive) map.redraw();
        });
      }
    };
    // The park outline in [lng, lat], from the server's scene: it never changes with live status.
    const parkRing = serverScene.site.map((p) => frame.toLngLat(p));
    map.on('style.load', () => {
      prepareParallelMap(map, { ring: parkRing, color: LAWN });
      styled = true;
      sync();
    });
    // Only a failure before the style arrives means "no street map"; later tile hiccups just leave a gap.
    map.on('error', () => {
      if (!styled) setMapDown(true);
    });
    const unsubscribe = camera.subscribe(sync);
    return () => {
      alive = false;
      unsubscribe();
      map.remove();
    };
  }, [camera, frame, serverScene]);

  const onResize = useCallback((vp: Viewport) => {
    if (fitted.current || vp.w <= 1 || vp.h <= 1) return;
    fitted.current = true;
    const pts: [number, number, number][] = scene.site.map(([x, y]) => [x, y, 0]);
    for (const t of scene.towers) for (const f of t.floors) for (const [x, y] of f.ring) pts.push([x, y, f.z0], [x, y, f.z]);
    if (pts.length === 0) return;
    const elev = ELEV.compound;
    camera.goTo({ elev, ...fitCamera(pts, elev, camera.cam.current.yaw, vp, 0.78), mix: 0 }, 0);
  }, [camera, scene]);

  const onTap = useCallback((x: number, y: number) => {
    const hit = document.elementFromPoint(x, y);
    if (!hit || hit.closest('.ov-panel')) return;
    const towerId = hit.getAttribute(PICK_ATTR.tower);
    if (towerId) router.push(`/admin/projects/${projectId}/office?tower=${encodeURIComponent(towerId)}`);
  }, [projectId, router]);

  const getBox = useCallback((): GroundBox | null => {
    const b = siteBox(scene.site);
    return b && { x0: b.x0 - PAN_MARGIN_M, y0: b.y0 - PAN_MARGIN_M, x1: b.x1 + PAN_MARGIN_M, y1: b.y1 + PAN_MARGIN_M };
  }, [scene]);

  const modelHover = useFloorHover(scene, true);
  const hoverFloorId = modelHover.hovered?.floor.id ?? null;
  const input = useMemo(() => ({ scene, view: COMPOUND, tint, hoverFloorId }), [scene, tint, hoverFloorId]);

  return (
    <div className="ov-root ov-on-map" {...modelHover.bind}>
      <div ref={mapEl} className="ov-map" aria-hidden />
      <SvgScene input={input} camera={camera} onTap={onTap} onResize={onResize} getBox={getBox} />
      {scene.towers.length === 0 && (
        <p className="ov-panel ov-crumb" role="status">No towers have been drawn for {scene.name} yet.</p>
      )}
      {mapDown && (
        <p className="ov-panel ov-crumb" role="status">Street map unavailable — showing the model only.</p>
      )}
      {modelHover.hovered && (
        <FloorHoverCard hover={modelHover.hovered} cardRef={modelHover.cardRef} hint="Click to open this tower in the 3D view" />
      )}
      <p className="ov-map-credit">
        <a href="https://openfreemap.org" target="_blank" rel="noopener noreferrer">OpenFreeMap</a>{' '}
        <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener noreferrer">© OpenMapTiles</a>{' '}
        Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>
      </p>
      <div className="ov-panel ov-rail">
        <button type="button" className="ov-tgl" aria-pressed={tint} onClick={() => setTint((t) => !t)}>
          Tint by availability
        </button>
        <p className="ov-hint">Drag to move · right-drag or Shift + drag to turn · scroll or pinch to zoom · hover a floor for its details · click a tower to open it in the 3D view.</p>
      </div>
    </div>
  );
}
