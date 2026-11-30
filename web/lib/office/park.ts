import { ensureCCW, type Pt } from './geometry';
import type { Scene } from './scene';

/**
 * The park outline for the View in Map page (design 2026-12-01 §4, owner's option 1): inside it our SVG draws the
 * park exactly as Open 3D view does (lawn, roads, trees, towers) and covers the street map; outside, the map shows.
 * Default outline: the convex hull of every tower outline, grown by a margin with rounded corners. Everything here
 * is plain geometry on rings in the `ensureCCW` orientation (positive signed area).
 */

const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/** Andrew's monotone chain; collinear points dropped. Fewer than three distinct points come back as they are. */
export function convexHull(points: Pt[]): Pt[] {
  const pts = [...new Map(points.map((p) => [`${p[0]},${p[1]}`, p] as const)).values()]
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const lower: Pt[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Pt[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  return ensureCCW([...lower.slice(0, -1), ...upper.slice(0, -1)]);
}

/** Outward unit normal of edge a→b on a positive-area ring. */
function outward(a: Pt, b: Pt): Pt {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  return [dy / len, -dx / len];
}

/**
 * A convex ring grown outward by `margin`, corners rounded (about 8 steps per right angle). The corner arcs are
 * drawn just OUTSIDE the true circle — every chord touches it — so no part of the result comes closer than `margin`
 * to the original ring (and none is more than `margin / cos(π/32)`, 0.5 % further).
 */
export function growConvex(poly: Pt[], margin: number): Pt[] {
  const ring = ensureCCW(poly);
  const n = ring.length;
  if (n < 3 || !(margin > 0)) return ring;
  const at = (v: Pt, a: number, r: number): Pt => [v[0] + r * Math.cos(a), v[1] + r * Math.sin(a)];
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const prev = ring[(i + n - 1) % n];
    const v = ring[i];
    const next = ring[(i + 1) % n];
    const n0 = outward(prev, v);
    const n1 = outward(v, next);
    const a0 = Math.atan2(n0[1], n0[0]);
    let a1 = Math.atan2(n1[1], n1[0]);
    // A positive-area ring turns left, and its outward normal turns with it: sweep a0 → a1 forwards.
    while (a1 < a0) a1 += 2 * Math.PI;
    out.push(at(v, a0, margin));
    if (a1 - a0 > 1e-12) {
      const steps = Math.max(1, Math.ceil((a1 - a0) / (Math.PI / 16)));
      const step = (a1 - a0) / steps;
      // Where consecutive tangents meet: mid-angles, radius margin / cos(step / 2).
      for (let s = 0; s < steps; s++) out.push(at(v, a0 + (s + 0.5) * step, margin / Math.cos(step / 2)));
      out.push(at(v, a1, margin));
    }
  }
  return ensureCCW(out);
}

/** Inside or on a positive-area convex ring. */
export function insideConvex(poly: Pt[], p: Pt): boolean {
  if (poly.length < 3) return false;
  for (let i = 0; i < poly.length; i++) {
    if (cross(poly[i], poly[(i + 1) % poly.length], p) < -1e-9) return false;
  }
  return true;
}

/** A polyline cut to a positive-area convex ring (Cyrus–Beck per segment); consecutive inside pieces are joined. */
export function clipLineToConvex(line: Pt[], poly: Pt[]): Pt[][] {
  if (poly.length < 3) return [];
  const pieces: Pt[][] = [];
  let current: Pt[] | null = null;
  for (let i = 0; i + 1 < line.length; i++) {
    const p0 = line[i];
    const p1 = line[i + 1];
    const d: Pt = [p1[0] - p0[0], p1[1] - p0[1]];
    let tIn = 0;
    let tOut = 1;
    let keep = true;
    for (let j = 0; j < poly.length && keep; j++) {
      const a = poly[j];
      const nrm = outward(a, poly[(j + 1) % poly.length]);
      const num = nrm[0] * (p0[0] - a[0]) + nrm[1] * (p0[1] - a[1]);
      const den = nrm[0] * d[0] + nrm[1] * d[1];
      if (Math.abs(den) < 1e-12) {
        if (num > 1e-9) keep = false;
        continue;
      }
      const t = -num / den;
      if (den < 0) tIn = Math.max(tIn, t);
      else tOut = Math.min(tOut, t);
      if (tIn > tOut) keep = false;
    }
    if (!keep) {
      current = null;
      continue;
    }
    const s: Pt = [p0[0] + tIn * d[0], p0[1] + tIn * d[1]];
    const e: Pt = [p0[0] + tOut * d[0], p0[1] + tOut * d[1]];
    const last = current?.[current.length - 1];
    if (current && last && Math.hypot(last[0] - s[0], last[1] - s[1]) < 1e-9) {
      current.push(e);
    } else {
      current = [s, e];
      pieces.push(current);
    }
    if (tOut < 1) current = null;
  }
  return pieces.filter((p) => p.length >= 2);
}

/** The park outline: the hull of every tower outline grown by `marginM`; empty without towers. */
export function parkBoundary(towers: { ring: Pt[] }[], marginM = 30): Pt[] {
  const hull = convexHull(towers.flatMap((t) => t.ring));
  return hull.length < 3 ? [] : growConvex(hull, marginM);
}

/** The scene drawn only inside the park: the outline becomes the site, roads are cut to it, trees outside go. */
export function clipToPark(scene: Scene, boundary: Pt[]): Scene {
  if (boundary.length < 3) return { ...scene, site: [], roads: [], trees: [] };
  return {
    ...scene,
    site: boundary,
    roads: scene.roads.flatMap((r) => clipLineToConvex(r.line, boundary).map((line) => ({ kind: r.kind, line }))),
    trees: scene.trees.filter((t) => insideConvex(boundary, [t.x, t.y])),
  };
}
