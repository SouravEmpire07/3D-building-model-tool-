import type { Pt } from './geometry';

/**
 * Which walls of an extruded footprint face the camera, and in what order
 * buildings are painted. SVG has no depth buffer, so correctness rests on
 * these two rules (reference renderer): cull back-facing walls, then paint
 * buildings farthest-first.
 */

/** Outward normal of edge a→b of a CCW ring, dotted with the view direction. > 0 = facing. */
export function wallFacing(a: Pt, b: Pt, yaw: number): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  return dy * Math.sin(yaw) - dx * Math.cos(yaw);
}

/**
 * The walls to draw. `strong` walls face the camera squarely (> 0.55 after
 * normalising by edge length, so the threshold does not depend on size) and
 * get the lighter shade; oblique ones get the darker shade.
 */
export function visibleWalls(ring: Pt[], yaw: number): { a: Pt; b: Pt; strong: boolean }[] {
  const out: { a: Pt; b: Pt; strong: boolean }[] = [];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const f = wallFacing(a, b, yaw);
    if (f <= 0) continue;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    out.push({ a, b, strong: f / len > 0.55 });
  }
  return out;
}

/** Larger = nearer the camera. */
export function depth(p: Pt, yaw: number): number {
  return p[0] * Math.sin(yaw) + p[1] * Math.cos(yaw);
}

export function orderBackToFront<T>(items: T[], at: (t: T) => Pt, yaw: number): T[] {
  return items
    .map((item) => ({ item, d: depth(at(item), yaw) }))
    .sort((m, n) => m.d - n.d)
    .map((e) => e.item);
}
