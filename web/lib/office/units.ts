import { bbox, splitPolygonX, type Pt } from './geometry';

/**
 * Unit names and floor-plan helpers for the editor's Units tab (Phase 4). Pure.
 * Names follow the database's private.office_unit_name: CODE-FFNN, FF the level
 * as AT LEAST two digits (00 ground, 100 stays 100), basements B1, B2… B10.
 */

/** The floor part of a unit name: two digits at least, never cut (level 100 is "100", not "10"). */
function floorCode(level: number): string {
  return level < 0 ? `B${-level}` : String(level).padStart(2, '0');
}

export function unitName(code: string, level: number, nn: string): string {
  return `${code.toUpperCase()}-${floorCode(level)}${nn.toUpperCase()}`;
}

/**
 * The unit-number part (NN, 1–4 characters) of a unit name on a known floor. The floor part's length varies
 * (03, 100, B1, B10), so it is cut by the real prefix, not a fixed count of characters.
 */
export function unitNumberPart(name: string, code: string, level: number): string {
  const prefix = unitName(code, level, '');
  if (name.toUpperCase().startsWith(prefix)) return name.slice(prefix.length);
  const after = name.slice(name.indexOf('-') + 1);
  const ff = floorCode(level);
  return after.toUpperCase().startsWith(ff) ? after.slice(ff.length) : after;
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
