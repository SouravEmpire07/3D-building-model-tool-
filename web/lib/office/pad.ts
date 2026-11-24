import type { Pt } from './geometry';

/**
 * View maths for the editor's flat drawing pad (pure, tested).
 *
 * The pad shows site pixels (origin top-left, y down) with no rotation:
 * `cx, cy` is the site point at the pad's centre and `scale` is screen pixels
 * per site pixel. Screen coordinates are relative to the pad's top-left.
 */
export type PadView = { cx: number; cy: number; scale: number };

const MARGIN = 1.05;

/** The whole w × h site in a vw × vh pad, with a 5% margin. */
export function fitView(w: number, h: number, vw: number, vh: number): PadView {
  const scale = Math.min(vw / (Math.max(w, 1) * MARGIN), vh / (Math.max(h, 1) * MARGIN));
  return { cx: w / 2, cy: h / 2, scale };
}

export function toScreen(v: PadView, vw: number, vh: number, p: Pt): Pt {
  return [(p[0] - v.cx) * v.scale + vw / 2, (p[1] - v.cy) * v.scale + vh / 2];
}

export function toSite(v: PadView, vw: number, vh: number, sx: number, sy: number): Pt {
  return [(sx - vw / 2) / v.scale + v.cx, (sy - vh / 2) / v.scale + v.cy];
}

/** Zooms by `factor` keeping the site point `at` where it is on screen. */
export function zoomAt(v: PadView, factor: number, at: Pt, limits: { min: number; max: number }): PadView {
  const scale = Math.min(limits.max, Math.max(limits.min, v.scale * factor));
  const k = v.scale / scale;
  return { cx: at[0] - (at[0] - v.cx) * k, cy: at[1] - (at[1] - v.cy) * k, scale };
}

/** Moves the view so the drawing follows a drag of (dx, dy) screen pixels. */
export function panBy(v: PadView, dx: number, dy: number): PadView {
  return { cx: v.cx - dx / v.scale, cy: v.cy - dy / v.scale, scale: v.scale };
}
