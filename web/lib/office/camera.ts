import { project, type Camera, type Viewport } from './projection';

/**
 * Elevation per view, from the reference: the floor and unit views look almost straight down. The overview
 * (~33°) and tower view (~36°) are low so buildings feel tall (owner, 30 Nov 2026: "a little lower"; was 40° / 43°).
 * ELEV_MIN (~26°) is how far a drag can tilt down; the tree rules in landscape.ts derive their reach from it.
 */
export const ELEV = { compound: 0.58, tower: 0.63, floor: 1.495, unit: 1.535 } as const;
export const ELEV_MIN = 0.45;
export const ELEV_MAX = 1.553;
export const ZOOM_MIN = 0.05;
export const ZOOM_MAX = 170;

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Yaw is unbounded (a drag can turn the camera any number of times), so
 * "go to 0" means the equivalent of 0 nearest to where the camera is, or a
 * camera at 350° would unwind the long way round.
 */
export function nearestAngle(target: number, from: number): number {
  const tau = Math.PI * 2;
  const d = ((((target - from + Math.PI) % tau) + tau) % tau) - Math.PI;
  return from + d;
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

/** Zoom and target that fit these world points into `pad` of the viewport at the given angles. */
export function fitCamera(
  points: [number, number, number][],
  elev: number,
  yaw: number,
  vp: Viewport,
  pad: number,
): { zoom: number; tx: number; ty: number } {
  const probe: Camera = { yaw, elev, zoom: 1, tx: 0, ty: 0 };
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y, z] of points) {
    const [px, py] = project(probe, x, y, z);
    if (px < x0) x0 = px;
    if (px > x1) x1 = px;
    if (py < y0) y0 = py;
    if (py > y1) y1 = py;
  }
  const bw = Math.max(1e-6, x1 - x0);
  const bh = Math.max(1e-6, y1 - y0);
  const zoom = clamp(Math.min((vp.w * pad) / bw, (vp.h * pad) / bh), ZOOM_MIN, ZOOM_MAX);
  return { zoom, tx: (x0 + x1) / 2, ty: (y0 + y1) / 2 };
}

export function lerpCamera(a: Camera, b: Camera, t: number): Camera {
  return {
    yaw: a.yaw + (b.yaw - a.yaw) * t,
    elev: a.elev + (b.elev - a.elev) * t,
    zoom: a.zoom + (b.zoom - a.zoom) * t,
    tx: a.tx + (b.tx - a.tx) * t,
    ty: a.ty + (b.ty - a.ty) * t,
  };
}
