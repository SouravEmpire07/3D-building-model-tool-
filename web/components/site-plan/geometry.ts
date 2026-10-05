import type { Polygon } from '@/types/db';
import type { PlanTransform } from './types';

/**
 * Pure geometry for the plan viewer.
 *
 * Coordinates are image pixels, origin TOP-LEFT, y increasing DOWNWARD —
 * exactly as stored in unit_shapes.polygon. v1 flipped y here (it stored a
 * Leaflet latitude); v2 does not flip anywhere. Do not reintroduce it.
 */

/**
 * CSS perspective distance of the tilt. The viewport's `perspective` style and
 * planMatrix() MUST agree, or the hit-test fallback unprojects through a
 * different camera than the one the browser renders with.
 */
export const PERSPECTIVE = 1400;

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** Validate a stored polygon and clamp it into a w×h box. No axis flip. */
export function cleanPolygon(raw: unknown, w: number, h: number): Polygon | null {
  if (!Array.isArray(raw) || raw.length < 3) return null;
  const out: Polygon = [];
  for (const c of raw) {
    if (!Array.isArray(c) || c.length < 2) return null;
    const x = Number(c[0]);
    const y = Number(c[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    out.push([clamp(x, 0, w), clamp(y, 0, h)]);
  }
  return out;
}

/** Map a polygon from its authoring box into another box (e.g. stored dims → natural dims). */
export function scalePolygon(poly: Polygon, sx: number, sy: number): Polygon {
  if (sx === 1 && sy === 1) return poly;
  return poly.map(([x, y]) => [x * sx, y * sy] as [number, number]);
}

/**
 * SVG path for a polygon with rounded corners. Each vertex becomes a quadratic
 * curve tucked in by `radius` along both adjacent edges (clamped to half the
 * shorter edge so small shapes don't self-overlap).
 */
export function roundedPolygonPath(pts: Polygon, radius: number): string {
  const n = pts.length;
  if (n < 3) return '';
  let d = '';
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];
    const v1x = prev[0] - curr[0];
    const v1y = prev[1] - curr[1];
    const v2x = next[0] - curr[0];
    const v2y = next[1] - curr[1];
    const len1 = Math.hypot(v1x, v1y) || 1;
    const len2 = Math.hypot(v2x, v2y) || 1;
    const r = Math.min(radius, len1 / 2, len2 / 2);
    const p1x = curr[0] + (v1x / len1) * r;
    const p1y = curr[1] + (v1y / len1) * r;
    const p2x = curr[0] + (v2x / len2) * r;
    const p2y = curr[1] + (v2y / len2) * r;
    d += `${i === 0 ? 'M' : 'L'} ${p1x.toFixed(2)} ${p1y.toFixed(2)} Q ${curr[0].toFixed(2)} ${curr[1].toFixed(2)} ${p2x.toFixed(2)} ${p2y.toFixed(2)} `;
  }
  return d + 'Z';
}

/** Area-weighted centroid (vertex average for degenerate rings). Anchors labels. */
export function polygonCentroid(pts: Polygon): [number, number] {
  const n = pts.length;
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % n];
    const cross = x1 * y2 - x2 * y1;
    area += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  }
  if (Math.abs(area) < 1e-6) {
    let sx = 0;
    let sy = 0;
    for (const [x, y] of pts) { sx += x; sy += y; }
    return [sx / n, sy / n];
  }
  const f = 1 / (3 * area);
  return [cx * f, cy * f];
}

/** Even-odd ray cast. */
export function pointInPolygon(px: number, py: number, poly: Polygon): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

// ── 4×4 matrices (row-major, flat length-16) for the hit-test fallback ──────
// Replicates the CSS transform chain so a screen point can be unprojected back
// to image space. Points are column vectors; R = M·P.

export type Mat = number[];

function matMul(a: Mat, b: Mat): Mat {
  const r = new Array<number>(16).fill(0);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[i * 4 + k] * b[k * 4 + j];
      r[i * 4 + j] = s;
    }
  }
  return r;
}

const mTranslate = (x: number, y: number, z: number): Mat =>
  [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z, 0, 0, 0, 1];
const mScale = (x: number, y: number, z: number): Mat =>
  [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
const mRotX = (a: number): Mat => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0, 0, 0, 0, 1];
};
const mRotZ = (a: number): Mat => {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
};
const mPersp = (d: number): Mat =>
  [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -1 / d, 1];

/**
 * Forward transform, image-space (x, y, 0) → viewport-local pixels, matching
 * the viewer's nested divs: perspective(viewport) · translate(t.x, t.y) ·
 * scale(t.scale) · [rotateX(pitch) · rotateZ(bearing) about the image centre].
 */
export function planMatrix(t: PlanTransform, imageW: number, imageH: number, vw: number, vh: number): Mat {
  const rad = Math.PI / 180;
  const cx = imageW / 2;
  const cy = imageH / 2;
  const vox = vw / 2; // perspective-origin: 50% 50%
  const voy = vh / 2;
  const persp = matMul(matMul(mTranslate(vox, voy, 0), mPersp(PERSPECTIVE)), mTranslate(-vox, -voy, 0));
  let M = matMul(persp, mTranslate(t.x, t.y, 0));
  M = matMul(M, mScale(t.scale, t.scale, 1));
  M = matMul(M, mTranslate(cx, cy, 0));
  M = matMul(M, mRotX(t.pitch * rad));
  M = matMul(M, mRotZ(t.bearing * rad));
  M = matMul(M, mTranslate(-cx, -cy, 0));
  return M;
}

/** Solve the perspective-projected M·(x, y, 0, 1) == (vx, vy) for image-space (x, y). */
export function unprojectPoint(M: Mat, vx: number, vy: number): { x: number; y: number } | null {
  const A = M[0] - vx * M[12];
  const B = M[1] - vx * M[13];
  const C = vx * M[15] - M[3];
  const D = M[4] - vy * M[12];
  const E = M[5] - vy * M[13];
  const F = vy * M[15] - M[7];
  const det = A * E - B * D;
  if (Math.abs(det) < 1e-9) return null;
  return { x: (C * E - B * F) / det, y: (A * F - C * D) / det };
}
