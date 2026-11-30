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

/** The camera after dragging the picture by (dx, dy) screen px: what was under the pointer stays under it. */
export function panBy(cam: Camera, dx: number, dy: number): Camera {
  return { ...cam, tx: cam.tx - dx / cam.zoom, ty: cam.ty - dy / cam.zoom };
}

/** The ground point (z = 0) under screen point (sx, sy). */
export function groundAt(cam: Camera, vp: Viewport, sx: number, sy: number): Pt {
  return groundUnderCentre(panBy(cam, vp.w / 2 - sx, vp.h / 2 - sy));
}

/**
 * The camera turned to `yaw` / `elev` about the ground point under screen
 * point (sx, sy), which stays where it is (a two-finger twist turns the model
 * about the fingers, not about the screen centre).
 */
export function orbitAt(cam: Camera, vp: Viewport, sx: number, sy: number, yaw: number, elev: number): Camera {
  const pivot = groundAt(cam, vp, sx, sy);
  return panBy(followPivot({ ...cam, yaw, elev }, pivot), sx - vp.w / 2, sy - vp.h / 2);
}

export type GroundBox = { x0: number; y0: number; x1: number; y1: number };

/**
 * Limits a user move so the model cannot be dragged out of sight: the ground
 * point at the screen centre stays inside `box` (the site). A camera that
 * already starts outside (a tall tower at the site edge puts it there) may come
 * back but not go further, so applying the limit never makes the view jump.
 */
export function keepInside(next: Camera, from: Camera, box: GroundBox): Camera {
  const [fx, fy] = groundUnderCentre(from);
  const [x, y] = groundUnderCentre(next);
  const cx = Math.min(Math.max(x, Math.min(box.x0, fx)), Math.max(box.x1, fx));
  const cy = Math.min(Math.max(y, Math.min(box.y0, fy)), Math.max(box.y1, fy));
  if (cx === x && cy === y) return next;
  return followPivot(next, [cx, cy]);
}

/** The area the view centre may move over: the site outline's bounding box plus a tenth of its longer side. */
export function siteBox(site: Pt[]): GroundBox | null {
  if (site.length === 0) return null;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of site) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  const m = Math.max(x1 - x0, y1 - y0) * 0.1;
  return { x0: x0 - m, y0: y0 - m, x1: x1 + m, y1: y1 + m };
}

/**
 * On-screen width (px) of a band `width` metres wide lying on the ground along a→b, such as a road. The ground is
 * foreshortened by sin(elev) front to back, so the width depends on the band's direction: full width running away
 * from the camera, width × sin(elev) running across the view. A stroke of this width draws the band exactly.
 */
export function groundBandWidth(cam: Camera, a: Pt, b: Pt, width: number): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const rx = dx * Math.cos(cam.yaw) - dy * Math.sin(cam.yaw);
  const ry = dx * Math.sin(cam.yaw) + dy * Math.cos(cam.yaw);
  const len = Math.hypot(rx, ry);
  if (len === 0) return width * cam.zoom;
  const c = rx / len;
  const s = ry / len;
  const se = Math.sin(cam.elev);
  return (width * cam.zoom * se) / Math.sqrt(c * c + se * se * s * s);
}
