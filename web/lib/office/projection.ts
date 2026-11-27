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

/**
 * The camera zoomed to `zoom` about screen point (sx, sy): the projected point
 * under the pointer stays under it, as in online maps (wheel at the cursor,
 * pinch at the finger midpoint). Pass an already clamped zoom, so a zoom that
 * cannot change moves nothing.
 */
export function zoomAt(cam: Camera, vp: Viewport, sx: number, sy: number, zoom: number): Camera {
  if (zoom === cam.zoom) return cam;
  const dx = sx - vp.w / 2;
  const dy = sy - vp.h / 2;
  const px = dx / cam.zoom + cam.tx;
  const py = dy / cam.zoom + cam.ty;
  return { ...cam, zoom, tx: px - dx / zoom, ty: py - dy / zoom };
}

/**
 * The ground point (z = 0) shown at the screen centre. Orbiting must turn the
 * view about this point: after zooming toward a corner building the camera is
 * far from the site origin, and orbiting the origin would swing that building
 * off screen.
 */
export function groundUnderCentre(cam: Camera): Pt {
  const rx = cam.tx;
  const ry = cam.ty / (Math.sin(cam.elev) || 1e-9);
  const cy = Math.cos(cam.yaw);
  const sy = Math.sin(cam.yaw);
  return [rx * cy + ry * sy, -rx * sy + ry * cy];
}

/** `cam` with tx/ty moved so the ground point `pivot` stays at the screen centre. */
export function followPivot(cam: Camera, pivot: Pt): Camera {
  const p = project(cam, pivot[0], pivot[1], 0);
  return { ...cam, tx: p[0], ty: p[1] };
}
