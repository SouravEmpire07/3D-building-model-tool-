/**
 * Plane geometry for the office model. Pure: no React, no DOM, no Supabase.
 *
 * Coordinates are [x, y] with y pointing DOWN, the same axes as site-plan
 * pixels (and metres after scaling), so nothing here ever flips an axis.
 */

export type Pt = [number, number];

/** Shoelace sum / 2. Positive for the winding the reference calls CCW. */
export function signedArea(p: Pt[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s / 2;
}

export function polygonArea(p: Pt[]): number {
  return Math.abs(signedArea(p));
}

/**
 * The reference renderer's rule: a ring is "CCW" when Σ (bx−ax)(by+ay) < 0.
 * Wall culling assumes this winding, so every footprint goes through
 * `ensureCCW` before it is drawn.
 */
export function isCCW(p: Pt[]): boolean {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    s += (b[0] - a[0]) * (b[1] + a[1]);
  }
  return s < 0;
}

export function ensureCCW(p: Pt[]): Pt[] {
  return isCCW(p) ? p : [...p].reverse();
}

/** Area centroid; the vertex mean when the polygon has no area. */
export function centroid(p: Pt[]): Pt {
  const a = signedArea(p);
  if (Math.abs(a) < 1e-12) {
    const n = p.length || 1;
    return [p.reduce((s, q) => s + q[0], 0) / n, p.reduce((s, q) => s + q[1], 0) / n];
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[i];
    const r = p[(i + 1) % p.length];
    const k = q[0] * r[1] - r[0] * q[1];
    cx += (q[0] + r[0]) * k;
    cy += (q[1] + r[1]) * k;
  }
  return [cx / (6 * a), cy / (6 * a)];
}

export function bbox(p: Pt[]): { x0: number; y0: number; x1: number; y1: number } {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of p) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
}

export function scalePoly(p: Pt[], k: number): Pt[] {
  return p.map(([x, y]) => [x * k, y * k]);
}

export function translatePoly(p: Pt[], dx: number, dy: number): Pt[] {
  return p.map(([x, y]) => [x + dx, y + dy]);
}

/** Sutherland–Hodgman against one vertical half-plane: keep x ≥ c (keepRight) or x ≤ c. */
function clipX(p: Pt[], c: number, keepRight: boolean): Pt[] {
  const inside = (q: Pt) => (keepRight ? q[0] >= c : q[0] <= c);
  const out: Pt[] = [];
  for (let i = 0; i < p.length; i++) {
    const cur = p[i];
    const prev = p[(i + p.length - 1) % p.length];
    const curIn = inside(cur);
    const prevIn = inside(prev);
    if (curIn !== prevIn) {
      const t = (c - prev[0]) / (cur[0] - prev[0]);
      out.push([c, prev[1] + t * (cur[1] - prev[1])]);
    }
    if (curIn) out.push(cur);
  }
  return out;
}

/**
 * Cuts a polygon into vertical strips at x = x0 + f·width for each fraction f
 * (0 < f < 1, ascending), left to right. Used to split a floor into wings or
 * parts. Pieces with no area are dropped.
 */
export function splitPolygonX(p: Pt[], fractions: number[]): Pt[][] {
  const { x0, x1 } = bbox(p);
  const w = x1 - x0;
  const cuts = [...fractions].sort((a, b) => a - b).map((f) => x0 + f * w);
  const edges = [x0, ...cuts, x1];
  const pieces: Pt[][] = [];
  for (let i = 0; i < edges.length - 1; i++) {
    const piece = clipX(clipX(p, edges[i], true), edges[i + 1], false);
    if (piece.length >= 3 && polygonArea(piece) > 1e-9) pieces.push(piece);
  }
  return pieces;
}
