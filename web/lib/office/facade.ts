import type { Pt } from './geometry';

/**
 * Facade maths for the office 3D view (design 2026-11-27-office-3d-realism):
 * one fixed sun lights the walls, glass bands sit inside each floor, and each
 * tower casts a soft ground shadow. Heights are never scaled (R1).
 */

/** Unit vector toward the sun in world xy (design R3: from the south-west). */
export const SUN: Pt = (() => {
  const v: Pt = [-0.6, 0.8];
  const l = Math.hypot(v[0], v[1]);
  return [v[0] / l, v[1] / l];
})();

/** Shadow length per metre of height. */
export const SHADOW_K = 0.55;

/**
 * 0..1 light on the wall along CCW edge a→b: half ambient plus half sun on its
 * outward normal (dy, -dx). Facing the sun = 1, facing away = 0, side-on = 0.5 —
 * never clamped flat, so two walls meeting at a corner keep different tones
 * from every side of the orbit.
 */
export function wallLight(a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  return Math.max(0, Math.min(1, 0.5 + 0.5 * ((dy * SUN[0] - dx * SUN[1]) / len)));
}

const SHADED: [number, number, number] = [0x7d, 0x87, 0x96];
const LIT: [number, number, number] = [0xd7, 0xdc, 0xe3];
const hex2 = (n: number) => Math.round(n).toString(16).padStart(2, '0');

/** Facade tone between a shaded and a sunlit wall. */
export function wallColor(light: number): string {
  const t = Math.max(0, Math.min(1, light));
  return `#${SHADED.map((s, i) => hex2(s + (LIT[i] - s) * t)).join('')}`;
}

/** The glass band inside one floor (z0 = slab, z1 = next slab): sill to just under the slab. */
export function windowBand(z0: number, z1: number): { lo: number; hi: number } {
  const h = z1 - z0;
  return { lo: z0 + h * 0.28, hi: z0 + h * 0.86 };
}

/** Window bands fade in as a floor grows on screen: hidden below 6 px, full from 9 px (R4). */
export function windowAlpha(floorPx: number): number {
  return Math.max(0, Math.min(1, (floorPx - 6) / 3));
}

/**
 * A tower's ground shadow as polygons to fill as ONE path (so overlaps fill
 * once): the footprint, the footprint pushed away from the sun by height ×
 * SHADOW_K, and the quad swept by each edge between the two.
 */
const signedArea = (p: Pt[]) =>
  p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y; }, 0);
/** Same winding for every piece: SVG's nonzero fill would otherwise cancel opposite overlaps into holes. */
const ccw = (p: Pt[]): Pt[] => (signedArea(p) < 0 ? [...p].reverse() : p);

export function shadowPolygons(ring: Pt[], height: number): Pt[][] {
  const ox = -SUN[0] * height * SHADOW_K;
  const oy = -SUN[1] * height * SHADOW_K;
  const moved = ring.map(([x, y]) => [x + ox, y + oy] as Pt);
  const quads = ring.map((a, i) => {
    const b = ring[(i + 1) % ring.length];
    return [a, b, moved[(i + 1) % ring.length], moved[i]];
  });
  return [ring, moved, ...quads].map(ccw);
}

/**
 * A wall's fill: the sunlit facade tone, or — for a tinted or highlighted floor —
 * the locked status / selection colour exactly (design anti-goal: lighting never
 * alters status colours or the azure selection).
 */
export function wallFill(light: number, base: string | null): string {
  return base ?? wallColor(light);
}

/** Glass band strength: none over a coloured floor (it would muddy the status colour), else the level of detail. */
export function glassAlpha(floorPx: number, coloured: boolean): number {
  return coloured ? 0 : windowAlpha(floorPx);
}
