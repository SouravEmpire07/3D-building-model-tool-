import type { Pt } from './geometry';

/**
 * Orthographic camera from the "Compound to Unit" reference: a world point is
 * turned about the vertical axis by `yaw`, then viewed at `elev`
 * (π/2 = straight down, 0 = side elevation). `zoom` is screen px per metre;
 * (tx, ty) is the projected point placed at the viewport centre.
 */
export type Camera = { yaw: number; elev: number; zoom: number; tx: number; ty: number };
export type Viewport = { w: number; h: number };

export function project(cam: Camera, x: number, y: number, z: number): Pt {
  const cy = Math.cos(cam.yaw);
  const sy = Math.sin(cam.yaw);
  const rx = x * cy - y * sy;
  const ry = x * sy + y * cy;
  return [rx, ry * Math.sin(cam.elev) - z * Math.cos(cam.elev)];
}

export function toScreen(cam: Camera, p: Pt, vp: Viewport): Pt {
  return [(p[0] - cam.tx) * cam.zoom + vp.w / 2, (p[1] - cam.ty) * cam.zoom + vp.h / 2];
}
