'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { centroid, type Pt } from '@/lib/office/geometry';
import { insertCorner, removeCorner } from '@/lib/office/outline';
import { fitView, panBy, toScreen, toSite, zoomAt, type PadView } from '@/lib/office/pad';
import type { EditorEvent, EditorState } from '@/lib/office/editor-state';

/**
 * The editor's flat drawing pad, in SITE PIXELS (origin top-left, y down, no
 * flips). It draws the plan image or a metric grid, every tower outline, the
 * outline being edited with draggable corners, the trace draft and the scale
 * points. It owns only its view (pan/zoom) and pointer gestures; what a click
 * means is decided by `state` (lib/office/editor-state.ts) and the workspace.
 *
 * Picking uses document.elementFromPoint and data attributes (data-outline,
 * data-edge, data-corner), as in the office viewer; text never takes pointer
 * events. Phase 4 reuses this pad on floor plans.
 */

export type PadOutline = {
  id: string; name: string; ring: Pt[]; selected: boolean; ghost?: boolean;
  /** Fill colour (units use their status colour); towers default to the massing grey. */
  fill?: string;
};

type Props = {
  width: number;
  height: number;
  imageUrl: string | null;
  mPerPx: number;
  /** Metres per pixel DOWN the pad when it differs from across (a floor plan stretched to its outline). */
  mPerPxY?: number;
  outlines: PadOutline[];
  editing: Pt[] | null;
  state: EditorState;
  readOnly: boolean;
  hint?: string;
  onEvent(e: EditorEvent): void;
  onSelect(id: string | null): void;
  onEditingChange(p: Pt[]): void;
  /** A click with the rectangle or L-shape tool: where to place the preset. */
  onPlace(at: Pt): void;
  /** A drag with the Move-all tool, in site pixels. */
  onMoveBy(dx: number, dy: number): void;
};

const SELECT = '#38b6ff';
const TAP_PX = 4;
const NEAR_FIRST_PX = 10;

type Drag = { kind: 'pan' | 'corner' | 'move'; x: number; y: number; moved: number; corner: number; id: number };

export default function ShapePad(p: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  const [view, setView] = useState<PadView | null>(null);
  const [corner, setCorner] = useState<number | null>(null);
  const drag = useRef<Drag | null>(null);
  const live = useRef(p);
  live.current = p;

  const [vw, vh] = size;
  const fit = useMemo(() => (vw && vh ? fitView(p.width, p.height, vw, vh) : null), [p.width, p.height, vw, vh]);
  const limits = useMemo(() => ({ min: (fit?.scale ?? 1) / 4, max: (fit?.scale ?? 1) * 40 }), [fit]);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize([Math.round(e.contentRect.width), Math.round(e.contentRect.height)]));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Refit whenever the site's pixel space changes (a new image, a new grid).
  useEffect(() => { if (fit) setView(fit); }, [fit]);
  useEffect(() => { setCorner(null); }, [p.editing === null]);

  // Wheel zoom needs a non-passive listener to stop the page scrolling.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      setView((v) => {
        if (!v) return v;
        const at = toSite(v, r.width, r.height, e.clientX - r.left, e.clientY - r.top);
        return zoomAt(v, Math.pow(1.0016, -e.deltaY), at, limitsRef.current);
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  const limitsRef = useRef(limits);
  limitsRef.current = limits;

  if (!view || !vw || !vh) return <div ref={wrap} className="oe-pad" />;

  const v = view;
  const site = (cx: number, cy: number): Pt => {
    const r = wrap.current!.getBoundingClientRect();
    return toSite(v, vw, vh, cx - r.left, cy - r.top);
  };
  const scr = (q: Pt) => toScreen(v, vw, vh, q);

  function down(e: React.PointerEvent) {
    if (e.button !== 0) return;
    wrap.current?.focus();
    const t = e.target as Element;
    const c = t.closest('[data-corner]');
    let kind: Drag['kind'] = 'pan';
    let idx = -1;
    if (c && p.editing && !p.readOnly) { kind = 'corner'; idx = Number(c.getAttribute('data-corner')); }
    else if (p.state.tool === 'moveAll' && !p.readOnly) kind = 'move';
    drag.current = { kind, x: e.clientX, y: e.clientY, moved: 0, corner: idx, id: e.pointerId };
    try { wrap.current?.setPointerCapture(e.pointerId); } catch { /* capture unsupported */ }
  }

  function move(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    d.moved += Math.abs(dx) + Math.abs(dy);
    d.x = e.clientX;
    d.y = e.clientY;
    if (d.moved < TAP_PX) return;
    if (d.kind === 'pan') setView((cur) => (cur ? panBy(cur, dx, dy) : cur));
    else if (d.kind === 'move') live.current.onMoveBy(dx / v.scale, dy / v.scale);
    else if (d.kind === 'corner' && live.current.editing) {
      const next = live.current.editing.slice();
      next[d.corner] = site(e.clientX, e.clientY);
      live.current.onEditingChange(next);
    }
  }

  function up(e: React.PointerEvent) {
    const d = drag.current;
    drag.current = null;
    try { wrap.current?.releasePointerCapture(e.pointerId); } catch { /* already released */ }
    if (!d || d.moved >= TAP_PX) return;
    const at = site(e.clientX, e.clientY);
    if (d.kind === 'corner') { setCorner(d.corner); return; }
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    const tool = p.state.tool;
    if (tool === 'trace' || tool === 'scale') {
      const first = p.state.draft[0];
      const nearFirst = tool === 'trace' && !!first
        && Math.hypot(scr(first)[0] - scr(at)[0], scr(first)[1] - scr(at)[1]) < NEAR_FIRST_PX;
      p.onEvent({ type: 'click', at, nearFirst });
      return;
    }
    if (p.readOnly) { p.onSelect(hit?.closest('[data-outline]')?.getAttribute('data-outline') ?? null); return; }
    if (tool === 'rectangle' || tool === 'lshape') { p.onPlace(at); return; }
    if (tool === 'select') {
      const edge = hit?.closest('[data-edge]');
      if (edge && p.editing) {
        p.onEditingChange(insertCorner(p.editing, Number(edge.getAttribute('data-edge')), at));
        return;
      }
      setCorner(null);
      p.onSelect(hit?.closest('[data-outline]')?.getAttribute('data-outline') ?? null);
    }
  }

  function key(e: React.KeyboardEvent) {
    if (e.key === 'Escape') { setCorner(null); p.onEvent({ type: 'escape' }); return; }
    if (e.key === 'Enter') { p.onEvent({ type: 'enter' }); return; }
    if (e.key === 'Backspace' || e.key === 'Delete') {
      if ((p.state.tool === 'trace' || p.state.tool === 'scale') && e.key === 'Backspace') {
        e.preventDefault();
        p.onEvent({ type: 'backspace' });
      } else if (corner !== null && p.editing && !p.readOnly) {
        e.preventDefault();
        p.onEditingChange(removeCorner(p.editing, corner));
        setCorner(null);
      }
    }
  }

  const m = `matrix(${v.scale},0,0,${v.scale},${vw / 2 - v.cx * v.scale},${vh / 2 - v.cy * v.scale})`;
  const pts = (ring: Pt[]) => ring.map(([x, y]) => `${x},${y}`).join(' ');
  const grid = gridLines(p.width, p.height, p.mPerPx, p.mPerPxY ?? p.mPerPx);

  return (
    <div
      ref={wrap}
      className="oe-pad"
      tabIndex={0}
      role="application"
      aria-label="Drawing pad"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => { drag.current = null; }}
      onKeyDown={key}
      style={{ cursor: p.state.tool === 'select' ? 'default' : p.state.tool === 'moveAll' ? 'move' : 'crosshair' }}
    >
      <svg width={vw} height={vh}>
        <g transform={m}>
          <rect x={0} y={0} width={p.width} height={p.height} fill="#fffaf5" stroke="#ddd3c4" vectorEffect="non-scaling-stroke" />
          {p.imageUrl ? (
            <image href={p.imageUrl} x={0} y={0} width={p.width} height={p.height} preserveAspectRatio="none" />
          ) : (
            <g stroke="#ddd3c4" vectorEffect="non-scaling-stroke">
              {grid.map((l, i) => (
                <line key={i} x1={l[0]} y1={l[1]} x2={l[2]} y2={l[3]} strokeWidth={l[4] ? 1.2 : 0.5} vectorEffect="non-scaling-stroke" />
              ))}
            </g>
          )}
          {p.outlines.map((o) => (
            <polygon
              key={o.id}
              points={pts(o.ring)}
              data-outline={o.ghost ? undefined : o.id}
              fill={o.ghost ? 'none' : o.selected ? SELECT : o.fill ?? '#9aa3b1'}
              fillOpacity={o.ghost ? 0 : o.selected ? 0.22 : 0.45}
              stroke={o.selected ? SELECT : '#6e7787'}
              strokeWidth={o.selected ? 2 : 1}
              strokeDasharray={o.ghost ? '6 4' : undefined}
              vectorEffect="non-scaling-stroke"
              style={{ pointerEvents: o.ghost ? 'none' : 'auto', cursor: 'pointer' }}
            />
          ))}
          {p.editing && (
            <>
              <polygon points={pts(p.editing)} fill={SELECT} fillOpacity={0.12} stroke={SELECT} strokeWidth={2} vectorEffect="non-scaling-stroke" style={{ pointerEvents: 'none' }} />
              {!p.readOnly && p.editing.map((a, i) => {
                const b = p.editing![(i + 1) % p.editing!.length];
                return (
                  <line key={i} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} data-edge={i}
                    stroke="transparent" strokeWidth={12} vectorEffect="non-scaling-stroke" style={{ cursor: 'copy' }} />
                );
              })}
            </>
          )}
          {p.state.draft.length > 0 && (
            <polyline points={pts(p.state.draft)} fill="none" stroke={SELECT} strokeWidth={2} strokeDasharray="5 3" vectorEffect="non-scaling-stroke" />
          )}
          {p.state.scalePoints.length === 2 && (
            <line x1={p.state.scalePoints[0][0]} y1={p.state.scalePoints[0][1]} x2={p.state.scalePoints[1][0]} y2={p.state.scalePoints[1][1]}
              stroke="#098169" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          )}
        </g>
        {p.outlines.filter((o) => !o.ghost && o.name).map((o) => {
          const c = scr(centroid(o.ring));
          return (
            <text key={o.id} x={c[0]} y={c[1]} textAnchor="middle" dominantBaseline="middle" fontSize={11} fontWeight={600} fill="#242424">
              {o.name}
            </text>
          );
        })}
        {[...p.state.draft, ...p.state.scalePoints].map((q, i) => {
          const s = scr(q);
          return <circle key={`d${i}`} cx={s[0]} cy={s[1]} r={4} fill="#fff" stroke={SELECT} strokeWidth={2} style={{ pointerEvents: 'none' }} />;
        })}
        {p.editing && !p.readOnly && p.editing.map((q, i) => {
          const s = scr(q);
          return (
            <circle key={`c${i}`} cx={s[0]} cy={s[1]} r={6} data-corner={i}
              fill={corner === i ? SELECT : '#fff'} stroke={SELECT} strokeWidth={2} style={{ cursor: 'grab' }} />
          );
        })}
      </svg>
      {p.hint && <p className="oe-pad-hint">{p.hint}</p>}
    </div>
  );
}

/** Grid lines every 10 m (strong every 50 m), at most 400, as [x1,y1,x2,y2,strong]; x and y may differ in scale. */
function gridLines(w: number, h: number, mx: number, my: number): [number, number, number, number, boolean][] {
  const sx = 10 / mx;
  const sy = 10 / my;
  if (!(sx > 0) || !(sy > 0) || w / sx + h / sy > 400) return [];
  const out: [number, number, number, number, boolean][] = [];
  for (let i = 1; i * sx < w; i++) out.push([i * sx, 0, i * sx, h, i % 5 === 0]);
  for (let i = 1; i * sy < h; i++) out.push([0, i * sy, w, i * sy, i % 5 === 0]);
  return out;
}
