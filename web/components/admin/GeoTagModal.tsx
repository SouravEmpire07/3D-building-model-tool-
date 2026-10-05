'use client';

import { useEffect, useRef, useState } from 'react';
import maplibregl, { type Map as MlMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { createBrowserClient } from '@/lib/supabase/client';
import type { GeoBounds, Project } from '@/types/db';

/**
 * "Pin to map": place the site plan on the ground by dragging it about and
 * pulling a corner. The geo box is the source of truth; the on-screen
 * rectangle is re-projected on every map move, so the plan stays pinned while
 * you pan and zoom underneath it.
 *
 * Deliberately simpler than v1's editor: no rotation (geo_bounds is an
 * axis-aligned box, so the map is locked to bearing 0 / pitch 0 and the
 * rectangle maps 1:1 onto it), no decorators, no cutout tool.
 *
 * Render through GeoTagButton, which portals this to document.body — a
 * `position:fixed` overlay nested inside an animated container gets clipped.
 */

export interface GeoTagModalProps {
  project: Project;
  /** NEXT_PUBLIC_MAPTILER_KEY, handed down from a Server Component. */
  maptilerKey: string;
  onClose: () => void;
  /** Fires after `projects.geo_bounds` (and latitude/longitude, if set here) is written. */
  onSaved: (bounds: GeoBounds) => void;
}

type Rect = { left: number; top: number; width: number; height: number };
type Corner = 'nw' | 'ne' | 'se' | 'sw';
type Basemap = 'streets' | 'satellite';

const CORNERS: Corner[] = ['nw', 'ne', 'se', 'sw'];
const DEFAULT_OPACITY = 0.72;
const MIN_PX = 40;
const INDIA: [number, number] = [78.9629, 20.5937];

/** Geo box → screen rect. Exact at bearing 0 / pitch 0, which the modal enforces. */
function projectBox(map: MlMap, b: GeoBounds): Rect {
  const tl = map.project([b.west, b.north]);
  const br = map.project([b.east, b.south]);
  return { left: tl.x, top: tl.y, width: br.x - tl.x, height: br.y - tl.y };
}

function unprojectBox(map: MlMap, r: Rect): GeoBounds {
  const tl = map.unproject([r.left, r.top]);
  const br = map.unproject([r.left + r.width, r.top + r.height]);
  return { west: tl.lng, north: tl.lat, east: br.lng, south: br.lat };
}

function metresWide(b: GeoBounds): number {
  const midLat = ((b.north + b.south) / 2) * (Math.PI / 180);
  return (b.east - b.west) * 111_320 * Math.cos(midLat);
}

function scaleAbout(r: Rect, factor: number): Rect {
  const width = r.width * factor;
  const height = r.height * factor;
  return {
    left: r.left + r.width / 2 - width / 2,
    top: r.top + r.height / 2 - height / 2,
    width, height,
  };
}

function moveFrom(start: Rect) {
  return (dx: number, dy: number): Rect => ({ ...start, left: start.left + dx, top: start.top + dy });
}

/** Aspect-locked resize: the opposite corner stays put; follow whichever axis moved more. */
function resizeFrom(start: Rect, corner: Corner, aspect: number) {
  const sx = corner === 'ne' || corner === 'se' ? 1 : -1;
  const sy = corner === 'se' || corner === 'sw' ? 1 : -1;
  return (dx: number, dy: number): Rect => {
    const byX = sx * dx;
    const byY = sy * dy * aspect;
    const width = Math.max(MIN_PX, start.width + (Math.abs(byX) >= Math.abs(byY) ? byX : byY));
    const height = width / aspect;
    return {
      left: sx > 0 ? start.left : start.left + start.width - width,
      top: sy > 0 ? start.top : start.top + start.height - height,
      width, height,
    };
  };
}

function handleStyle(c: Corner): React.CSSProperties {
  return {
    position: 'absolute',
    width: 14, height: 14,
    background: 'var(--color-accent)',
    border: '2px solid #fff',
    borderRadius: 3,
    touchAction: 'none',
    top: c.startsWith('n') ? -7 : undefined,
    bottom: c.startsWith('s') ? -7 : undefined,
    left: c.endsWith('w') ? -7 : undefined,
    right: c.endsWith('e') ? -7 : undefined,
    cursor: c === 'nw' || c === 'se' ? 'nwse-resize' : 'nesw-resize',
  };
}

export default function GeoTagModal({ project, maptilerKey, onClose, onSaved }: GeoTagModalProps) {
  // The cutout is what the public map drapes, so align with that when it exists.
  const imageUrl = project.map_overlay_image_url ?? project.site_plan_image_url;

  const holder = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);

  const [bounds, setBounds] = useState<GeoBounds | null>(project.geo_bounds);
  const [location, setLocation] = useState<[number, number] | null>(
    project.latitude != null && project.longitude != null
      ? [project.longitude, project.latitude]
      : null,
  );
  const [locationDirty, setLocationDirty] = useState(false);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  const [drag, setDrag] = useState<Rect | null>(null);
  const [opacity, setOpacity] = useState(DEFAULT_OPACITY);
  const [widthText, setWidthText] = useState('');
  const [basemap, setBasemap] = useState<Basemap>('streets');
  const [mapReady, setMapReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Latest values for the handlers bound once at map creation.
  const boundsRef = useRef(bounds);
  const locationRef = useRef(location);
  useEffect(() => { boundsRef.current = bounds; }, [bounds]);
  useEffect(() => { locationRef.current = location; }, [location]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // The aspect ratio comes from the file itself, not the stored plan size —
  // a replaced image can drift from what the project row says.
  useEffect(() => {
    if (!imageUrl) return;
    const img = new Image();
    img.onload = () => setNatural({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = () => setError('The site plan image could not be loaded.');
    img.src = imageUrl;
  }, [imageUrl]);

  // ── map ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!holder.current || mapRef.current) return;
    const loc = locationRef.current;
    const map = new maplibregl.Map({
      container: holder.current,
      style: {
        version: 8,
        sources: {
          streets: {
            type: 'raster',
            tiles: [`https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=${maptilerKey}`],
            tileSize: 256,
            attribution: '&copy; MapTiler &copy; OpenStreetMap contributors',
          },
          satellite: {
            type: 'raster',
            tiles: [`https://api.maptiler.com/tiles/satellite-v2/{z}/{x}/{y}.jpg?key=${maptilerKey}`],
            tileSize: 256,
            attribution: '&copy; MapTiler',
          },
        },
        layers: [
          { id: 'streets', type: 'raster', source: 'streets' },
          { id: 'satellite', type: 'raster', source: 'satellite', layout: { visibility: 'none' } },
        ],
      },
      center: loc ?? INDIA,
      zoom: loc ? 16 : 4.4,
      bearing: 0,
      pitch: 0,
      // The overlay rectangle is axis-aligned, so the camera must stay that way too.
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      attributionControl: { compact: true },
    });
    map.keyboard.disableRotation();
    map.touchZoomRotate.disableRotation();
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
    mapRef.current = map;

    map.on('load', () => {
      const b = boundsRef.current;
      if (b) map.fitBounds([[b.west, b.south], [b.east, b.north]], { padding: 120, duration: 0 });
      setMapReady(true);
    });

    // A project with no location yet: the first click on the map sets it.
    map.on('click', (e) => {
      if (locationRef.current) return;
      const c: [number, number] = [e.lngLat.lng, e.lngLat.lat];
      map.jumpTo({ center: c, zoom: 16 });
      setLocation(c);
      setLocationDirty(true);
    });

    return () => { map.remove(); mapRef.current = null; };
    // Mount-once; handlers read the latest state through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    map.setLayoutProperty('streets', 'visibility', basemap === 'streets' ? 'visible' : 'none');
    map.setLayoutProperty('satellite', 'visibility', basemap === 'satellite' ? 'visible' : 'none');
  }, [basemap, mapReady]);

  // Keep the on-screen rectangle glued to its geo box.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const sync = () => setRect(bounds ? projectBox(map, bounds) : null);
    sync();
    map.on('move', sync);
    return () => { map.off('move', sync); };
  }, [mapReady, bounds]);

  // First placement: a box of comfortable screen size centred on the location.
  useEffect(() => {
    const map = mapRef.current;
    const el = holder.current;
    if (!map || !el || !mapReady || bounds || !location || !natural) return;
    if (map.getZoom() < 14) map.jumpTo({ center: location, zoom: 16 });
    const aspect = natural.w / natural.h;
    const width = Math.min(el.clientWidth * 0.45, el.clientHeight * 0.6 * aspect);
    const height = width / aspect;
    const c = map.project(location);
    setBounds(unprojectBox(map, { left: c.x - width / 2, top: c.y - height / 2, width, height }));
  }, [mapReady, bounds, location, natural]);

  useEffect(() => {
    setWidthText(bounds ? String(Math.round(metresWide(bounds))) : '');
  }, [bounds]);

  // ── interactions ───────────────────────────────────────────────────────
  function track(e: React.PointerEvent, onMove: (dx: number, dy: number) => Rect) {
    e.preventDefault();
    e.stopPropagation();
    const map = mapRef.current;
    if (!map) return;
    const sx = e.clientX;
    const sy = e.clientY;
    let last: Rect | null = null;
    const move = (ev: PointerEvent) => { last = onMove(ev.clientX - sx, ev.clientY - sy); setDrag(last); };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      setDrag(null);
      if (last) setBounds(unprojectBox(map, last));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  }

  /** Typed width → scale the box about its centre so the number and the picture agree. */
  function commitWidth() {
    const map = mapRef.current;
    const m = Number(widthText);
    if (!map || !bounds || !rect || !(m > 0)) {
      setWidthText(bounds ? String(Math.round(metresWide(bounds))) : '');
      return;
    }
    setBounds(unprojectBox(map, scaleAbout(rect, m / metresWide(bounds))));
  }

  async function save() {
    if (!bounds) { setError('Place the plan first.'); return; }
    setSaving(true);
    setError(null);
    const payload: Partial<Project> = { geo_bounds: bounds };
    if (locationDirty && location) {
      payload.longitude = location[0];
      payload.latitude = location[1];
    }
    const db = createBrowserClient();
    const { error: err } = await db.from('projects').update(payload).eq('id', project.id);
    setSaving(false);
    if (err) { setError(err.message); return; }
    onSaved(bounds);
  }

  // ── render ─────────────────────────────────────────────────────────────
  if (!imageUrl) {
    return (
      <div className="fixed inset-0 z-50 grid place-items-center bg-[rgba(20,26,34,0.5)]" onClick={onClose}>
        <div className="panel max-w-sm p-5" onClick={(e) => e.stopPropagation()}>
          <p className="text-[15px] font-semibold">No site plan yet</p>
          <p className="mt-1.5 text-[13px] text-[color:var(--color-muted)]">
            Upload the site plan first. Pinning drapes that image onto the ground.
          </p>
          <button type="button" className="btn btn-ghost mt-4" onClick={onClose}>Close</button>
        </div>
      </div>
    );
  }

  const shown = drag ?? rect;
  const aspect = natural ? natural.w / natural.h : 1;
  const dimsMismatch = Boolean(
    natural && project.site_plan_width && project.site_plan_height &&
    (natural.w !== project.site_plan_width || natural.h !== project.site_plan_height),
  );

  return (
    <div role="dialog" aria-modal="true" aria-label="Pin to map"
         className="fixed inset-0 z-50 flex flex-col bg-[color:var(--color-paper)]">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-[color:var(--color-line)] bg-[color:var(--color-card)] px-5 py-3">
        <div className="min-w-[220px]">
          <h2 className="text-[15px] font-semibold tracking-tight">Pin to map</h2>
          <p className="mt-0.5 text-[12px] text-[color:var(--color-muted)]">
            {location
              ? 'Drag the plan to move it. Pull a corner to scale it. It stays pinned while the map moves.'
              : 'Click the map where the project is. The plan appears there.'}
          </p>
        </div>

        <label className="flex flex-col gap-1">
          <span className="hd">Site width (m)</span>
          <input
            className="field mono w-28"
            inputMode="numeric"
            value={widthText}
            disabled={!bounds}
            onChange={(e) => setWidthText(e.target.value)}
            onBlur={commitWidth}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); commitWidth(); } }}
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="hd">Opacity · alignment aid, not saved</span>
          <span className="flex items-center gap-2">
            <input
              type="range" min={0.1} max={1} step={0.05} value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              className="w-32 accent-[color:var(--color-accent)]"
            />
            <span className="mono w-9 text-right text-[12px]">{Math.round(opacity * 100)}%</span>
          </span>
        </label>

        <div className="flex flex-col gap-1">
          <span className="hd">Basemap</span>
          <div className="flex gap-1">
            {(['streets', 'satellite'] as Basemap[]).map((b) => (
              <button
                key={b} type="button" onClick={() => setBasemap(b)} aria-pressed={basemap === b}
                className={`mono rounded-md border px-2.5 py-[5px] text-[11.5px] font-medium capitalize ${
                  basemap === b
                    ? 'border-[color:var(--color-accent)] bg-[color:var(--color-accent-bg)] text-[color:var(--color-accent)] font-semibold'
                    : 'border-transparent bg-[color:var(--color-paper-2)] text-[color:var(--color-muted)] hover:text-[color:var(--color-ink)]'
                }`}
              >
                {b}
              </button>
            ))}
          </div>
        </div>

        <div className="ml-auto flex items-center gap-2.5">
          {error && (
            <span className="max-w-[280px] text-[12.5px] font-medium text-[color:var(--color-booked)]">{error}</span>
          )}
          <button type="button" className="btn btn-ghost" onClick={onClose} disabled={saving}>Cancel</button>
          <button type="button" className="btn" onClick={save} disabled={saving || !bounds}>
            {saving ? 'Saving…' : 'Save placement'}
          </button>
        </div>
      </header>

      {dimsMismatch && natural && (
        <p className="border-b border-[color:var(--color-line)] bg-[#fdf3e3] px-5 py-2 text-[12.5px] text-[#a8620b]">
          This image is {natural.w}×{natural.h}px but the project&rsquo;s plan size is{' '}
          {project.site_plan_width}×{project.site_plan_height}px. Plot polygons are placed in the
          project&rsquo;s plan size, so set it to match in Settings or they will not line up.
        </p>
      )}

      <div className="relative min-h-0 flex-1">
        {/* Sized by height on purpose: MapLibre's own `.maplibregl-map { position:relative }`
            would beat a Tailwind `absolute inset-0` here and collapse the map to 0px. */}
        <div ref={holder} className="h-full w-full" />

        {!location && mapReady && (
          <div className="panel pointer-events-none absolute left-1/2 top-4 -translate-x-1/2 whitespace-nowrap px-3.5 py-2 text-[12.5px] font-medium">
            Click the map to set the project location
          </div>
        )}

        {shown && (
          <div
            onPointerDown={(e) => track(e, moveFrom(shown))}
            style={{
              position: 'absolute',
              left: shown.left, top: shown.top, width: shown.width, height: shown.height,
              touchAction: 'none',
              cursor: 'move',
              userSelect: 'none',
              outline: '2px solid var(--color-accent)',
              outlineOffset: -1,
            }}
          >
            {/* Raw <img>: the box is coordinate-sensitive, and next/image would resample it. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageUrl} alt="" draggable={false}
              style={{
                display: 'block', width: '100%', height: '100%', objectFit: 'fill',
                opacity, pointerEvents: 'none', userSelect: 'none',
              }}
            />
            {CORNERS.map((c) => (
              <div key={c} onPointerDown={(e) => track(e, resizeFrom(shown, c, aspect))} style={handleStyle(c)} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
