import { polygonArea, type Pt } from './geometry';

/**
 * Outline maths for the editor's drawing pad (pure, tested).
 *
 * Presets work in METRES and are converted to site pixels with `toPx` before
 * saving (site px × site_m_per_px = metres). Axes as everywhere in the office
 * code: x right, y DOWN, so a positive angle turns clockwise on screen.
 */

const EPS = 1e-9;

/** Rotates every point by `angleDeg` about `about` (clockwise on screen, y down). */
export function rotatePoly(p: Pt[], angleDeg: number, about: Pt): Pt[] {
  const a = (angleDeg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  return p.map(([x, y]) => {
    const dx = x - about[0];
    const dy = y - about[1];
    return [about[0] + dx * c - dy * s, about[1] + dx * s + dy * c] as Pt;
  });
}

function place(local: Pt[], w: number, d: number, angleDeg: number, at: Pt): Pt[] {
  const centred = local.map(([x, y]) => [x - w / 2, y - d / 2] as Pt);
  return rotatePoly(centred, angleDeg, [0, 0]).map(([x, y]) => [x + at[0], y + at[1]] as Pt);
}

/** A w × d rectangle in metres, centred on `at`, turned by `angleDeg`. */
export function rectangle(w: number, d: number, angleDeg: number, at: Pt): Pt[] {
  return place([[0, 0], [w, 0], [w, d], [0, d]], w, d, angleDeg, at);
}

/**
 * An L in metres inside a w × d box: an arm `armW` wide running the full depth
 * on the left, and a foot `armD` deep running the full width along the bottom
 * (before rotation). Centred on the box centre.
 */
export function lShape(w: number, d: number, armW: number, armD: number, angleDeg: number, at: Pt): Pt[] {
  const aw = Math.min(Math.max(armW, 0), w);
  const ad = Math.min(Math.max(armD, 0), d);
  return place([[0, 0], [aw, 0], [aw, d - ad], [w, d - ad], [w, d], [0, d]], w, d, angleDeg, at);
}

/** Metres → pixels; a stretched floor plan has a different scale across (mx) and down (my). */
export function toPx(p: Pt[], mx: number, my: number = mx): Pt[] {
  return p.map(([x, y]) => [x / mx, y / my] as Pt);
}

export function toMetres(p: Pt[], mPerPx: number): Pt[] {
  return p.map(([x, y]) => [x * mPerPx, y * mPerPx] as Pt);
}

function cross(o: Pt, a: Pt, b: Pt): number {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

/** Strict crossing of segments ab and cd (touching at an end does not count). */
function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return ((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS))
    && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS));
}

/** True when any two non-adjacent edges of the closed ring cross. */
export function selfIntersects(p: Pt[]): boolean {
  const n = p.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (segmentsCross(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n])) return true;
    }
  }
  return false;
}

/** Why an outline cannot be saved, or null when it can. */
export function outlineProblem(p: Pt[]): string | null {
  if (p.length < 3) return 'Draw at least three corners.';
  // Server actions are callable endpoints: a corner must be two finite numbers, or NaN would slip through every
  // geometric test below and reach the database as null.
  const plain = (q: unknown) => Array.isArray(q) && q.length === 2 && q.every((v) => typeof v === 'number' && Number.isFinite(v));
  if (!p.every(plain)) return 'Every corner needs two numbers.';
  if (selfIntersects(p)) return 'The outline crosses itself.';
  if (polygonArea(p) < EPS) return 'The outline has no area.';
  return null;
}

/** Metres per site pixel from two clicked points and the real distance between them. */
export function scaleFromTwoPoints(a: Pt, b: Pt, metres: number): number {
  const px = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (px < EPS) throw new Error('The two points are the same.');
  if (!(metres > 0)) throw new Error('Type a distance greater than zero.');
  return metres / px;
}

/** Inserts `at` as a new corner on edge `edgeIndex` (from corner i to i+1). */
export function insertCorner(p: Pt[], edgeIndex: number, at: Pt): Pt[] {
  return [...p.slice(0, edgeIndex + 1), at, ...p.slice(edgeIndex + 1)];
}

/** Removes corner i; an outline never drops below three corners. */
export function removeCorner(p: Pt[], i: number): Pt[] {
  if (p.length <= 3) return p;
  return p.filter((_, k) => k !== i);
}

function distToSegment(q: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 < EPS ? 0 : Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / len2));
  return Math.hypot(q[0] - (a[0] + t * dx), q[1] - (a[1] + t * dy));
}

/** The edge nearest to `at` (edge i runs from corner i to corner i+1, wrapping). */
export function nearestEdge(p: Pt[], at: Pt): { index: number; dist: number } {
  let best = { index: 0, dist: Infinity };
  for (let i = 0; i < p.length; i++) {
    const dist = distToSegment(at, p[i], p[(i + 1) % p.length]);
    if (dist < best.dist) best = { index: i, dist };
  }
  return best;
}
