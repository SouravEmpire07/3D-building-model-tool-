'use client';

import { useEffect, useId, useRef, useState } from 'react';
import type { BuildingKind, Polygon } from '@/types/db';

const PAD_FALLBACK = { w: 2000, h: 1400 };

/**
 * Drag a rectangle in site-plan pixel space. Deliberately not a full polygon
 * tool: a rectangle covers almost every tower footprint, and the general
 * polygon editor belongs with the mapping page.
 *
 * The site plan itself is the backdrop — a footprint placed against a blank box
 * is a guess, and the coordinates it produces are read back by `lib/geo.ts`
 * `siteToLngLat` to put the massing on the real map. When there is no artwork
 * yet the pad says so and rules a grid, so the space being drawn into is at
 * least legible.
 *
 * Coordinate space: site-plan pixels, origin TOP-LEFT, y DOWN — the same as the
 * SVG viewBox, so nothing is flipped here (the one flip in the codebase is
 * `lib/leaflet-coords.ts`, for the Leaflet editor).
 */
export default function FootprintPad({
  planUrl, width, height, existing, value, onChange, readOnly, idle,
}: {
  planUrl: string | null;
  width: number | null;
  height: number | null;
  /** Buildings already placed, so a new one is not drawn on top of one. */
  existing: { name: string; kind: BuildingKind; poly: Polygon }[];
  value: Polygon | null;
  onChange: (p: Polygon | null) => void;
  readOnly?: boolean;
  /** One line under the pad when nothing is drawn yet. */
  idle?: string;
}) {
  const ref = useRef<SVGSVGElement>(null);
  // SVG ids are document-global and two pads can be on screen at once (the add
  // form and an open building), so the grid pattern gets its own.
  const gridId = `fp-grid-${useId().replace(/:/g, '')}`;
  const [drag, setDrag] = useState<{ x: number; y: number } | null>(null);
  // A site plan with no stored size still has a pixel space — its own. Measure
  // it rather than drawing into a 2000×1400 space that does not exist.
  const [measured, setMeasured] = useState<{ w: number; h: number } | null>(null);

  useEffect(() => {
    if (!planUrl || (width && height)) { setMeasured(null); return; }
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled || !img.naturalWidth || !img.naturalHeight) return;
      setMeasured({ w: img.naturalWidth, h: img.naturalHeight });
    };
    img.src = planUrl;
    return () => { cancelled = true; };
  }, [planUrl, width, height]);

  const w = width ?? measured?.w ?? PAD_FALLBACK.w;
  const h = height ?? measured?.h ?? PAD_FALLBACK.h;

  // The pixel space just changed underneath a half-drawn rectangle: drop it
  // rather than persist coordinates measured against a different image.
  const spaceRef = useRef(`${w}x${h}`);
  useEffect(() => {
    const key = `${w}x${h}`;
    if (spaceRef.current === key) return;
    spaceRef.current = key;
    onChange(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w, h]);

  const hair = w / 300;

  function at(e: React.PointerEvent) {
    const r = ref.current!.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(w, ((e.clientX - r.left) / r.width) * w)),
      y: Math.max(0, Math.min(h, ((e.clientY - r.top) / r.height) * h)),
    };
  }

  const xs = value?.map((p) => p[0]) ?? [];
  const ys = value?.map((p) => p[1]) ?? [];
  const box = value
    ? {
        x: Math.min(...xs), y: Math.min(...ys),
        w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys),
      }
    : null;

  return (
    <div className="flex w-full max-w-[320px] flex-col gap-1.5 md:w-[320px]">
      <div className="flex items-baseline justify-between gap-2">
        <span className="pj-label">Footprint</span>
        <span className="pj-num pj-micro">{w}×{h} px</span>
      </div>

      <svg
        ref={ref}
        viewBox={`0 0 ${w} ${h}`}
        style={{
          width: '100%',
          aspectRatio: `${w} / ${h}`,
          touchAction: 'none',
          cursor: readOnly ? 'default' : 'crosshair',
        }}
        className={`rounded-lg border border-dashed border-[color:var(--pj-line-strong)] bg-[color:var(--pj-sunk)] ${
          readOnly ? '' : 'hover:border-[color:var(--pj-ink)]'
        }`}
        aria-label="Site plan — drag to draw this building’s footprint"
        onPointerDown={(e) => {
          if (readOnly) return;
          // Capture on the <svg>, never on e.target: the target is often the
          // previous rectangle, which this very handler removes — the drag
          // would then die with the element that owned the capture.
          ref.current?.setPointerCapture?.(e.pointerId);
          const p = at(e);
          setDrag(p);
          onChange(null);
        }}
        onPointerMove={(e) => {
          if (!drag || readOnly) return;
          const p = at(e);
          onChange([
            [Math.round(drag.x), Math.round(drag.y)], [Math.round(p.x), Math.round(drag.y)],
            [Math.round(p.x), Math.round(p.y)], [Math.round(drag.x), Math.round(p.y)],
          ]);
        }}
        onPointerUp={() => setDrag(null)}
        onPointerCancel={() => setDrag(null)}
      >
        <defs>
          <pattern id={gridId} width={w / 12} height={w / 12} patternUnits="userSpaceOnUse">
            <path d={`M ${w / 12} 0 L 0 0 0 ${w / 12}`} fill="none"
                  stroke="var(--pj-line)" strokeWidth={hair} />
          </pattern>
        </defs>

        {planUrl ? (
          <image href={planUrl} x={0} y={0} width={w} height={h} preserveAspectRatio="none" />
        ) : (
          <>
            <rect x={0} y={0} width={w} height={h} fill="var(--pj-ground)" />
            <rect x={0} y={0} width={w} height={h} fill={`url(#${gridId})`} />
            <text x={w / 2} y={h / 2} textAnchor="middle" dominantBaseline="middle"
                  fill="var(--pj-faint)" fontSize={w / 26} fontWeight={600}>
              No site plan yet
            </text>
            <text x={w / 2} y={h / 2 + w / 20} textAnchor="middle" dominantBaseline="middle"
                  fill="var(--pj-faint)" fontSize={w / 40}>
              {w} × {h} px stand-in
            </text>
          </>
        )}

        {existing.map((b, i) => {
          const ex = b.poly.map((p) => p[0]);
          const ey = b.poly.map((p) => p[1]);
          const cx = (Math.min(...ex) + Math.max(...ex)) / 2;
          const cy = (Math.min(...ey) + Math.max(...ey)) / 2;
          return (
            <g key={i}>
              <polygon points={b.poly.map((p) => p.join(',')).join(' ')}
                       fill="var(--color-mass)" fillOpacity="0.4" stroke="var(--color-mass-edge)"
                       strokeWidth={hair * 1.5} />
              <text x={cx} y={cy} textAnchor="middle" dominantBaseline="middle"
                    fill="#fff" fontSize={w / 34} fontWeight={700}
                    stroke="var(--color-mass-edge)" strokeWidth={hair} paintOrder="stroke">
                {b.kind === 'tower' ? b.name : b.name.slice(0, 10)}
              </text>
            </g>
          );
        })}

        {box && (
          <>
            <rect x={box.x} y={box.y} width={box.w} height={box.h}
                  fill="var(--pj-act)" fillOpacity="0.28"
                  stroke="var(--pj-act)" strokeWidth={hair * 2} />
            {box.w > w / 8 && (
              <text x={box.x + box.w / 2} y={box.y + box.h / 2} textAnchor="middle"
                    dominantBaseline="middle" fill="#fff" fontSize={w / 40} fontWeight={700}
                    stroke="var(--pj-act)" strokeWidth={hair} paintOrder="stroke">
                {Math.round(box.w)} × {Math.round(box.h)}
              </text>
            )}
          </>
        )}

        {!value && !readOnly && (
          <text x={w / 2} y={h - h / 12} textAnchor="middle" dominantBaseline="middle"
                fill="var(--pj-act)" fontSize={w / 34} fontWeight={700}
                stroke="var(--pj-ground)" strokeWidth={hair * 2.5} paintOrder="stroke">
            Drag here to draw it
          </text>
        )}
      </svg>

      <div className="flex items-baseline justify-between gap-2">
        <span className="pj-micro">
          {value ? 'Drag again to redraw.' : idle ?? (existing.length ? 'Grey shapes are already placed.' : '')}
        </span>
        {value && !readOnly && (
          <button
            type="button"
            className="pj-btn pj-btn-quiet pj-btn-sm shrink-0"
            onClick={() => onChange(null)}
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}
