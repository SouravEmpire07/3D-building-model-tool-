import { bbox, splitPolygonX, type Pt } from './geometry';

/**
 * Unit names and floor-plan helpers for the editor's Units tab (Phase 4). Pure.
 * Names follow the database's private.office_unit_name: CODE-FFNN, FF the level
 * as two digits (00 ground), basements B1, B2…
 */

export function unitName(code: string, level: number, nn: string): string {
  const ff = level < 0 ? `B${-level}` : String(level).padStart(2, '0');
  return `${code.toUpperCase()}-${ff}${nn.toUpperCase()}`;
}

/** The smallest free two-digit unit number on that floor. */
export function nextUnitNumber(taken: string[], code: string, level: number): string {
  const prefix = unitName(code, level, '');
  const used = new Set(taken.filter((t) => t.toUpperCase().startsWith(prefix)).map((t) => t.slice(prefix.length)));
  for (let i = 1; i < 100; i++) {
    const nn = String(i).padStart(2, '0');
    if (!used.has(nn)) return nn;
  }
  return '99';
}

/** A floor's outline in site pixels → that floor's plan pixels (the plan covers the outline's bbox). */
export function outlineToPlan(ringSitePx: Pt[], planW: number, planH: number): Pt[] {
  const b = bbox(ringSitePx);
  const sx = planW / Math.max(1e-9, b.x1 - b.x0);
  const sy = planH / Math.max(1e-9, b.y1 - b.y0);
  return ringSitePx.map(([x, y]) => [(x - b.x0) * sx, (y - b.y0) * sy] as Pt);
}

const swap = (p: Pt[]): Pt[] => p.map(([x, y]) => [y, x] as Pt);

/** n equal-width parts across the longer side of the ring's bounding box. */
export function splitFloor(planRing: Pt[], n: number): Pt[][] {
  const count = Math.max(1, Math.floor(n));
  const fractions = Array.from({ length: count - 1 }, (_, i) => (i + 1) / count);
  const b = bbox(planRing);
  if (b.x1 - b.x0 >= b.y1 - b.y0) return splitPolygonX(planRing, fractions);
  return splitPolygonX(swap(planRing), fractions).map(swap);
}
