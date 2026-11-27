import { bbox, centroid, ensureCCW, type Pt } from './geometry';
import { orderBackToFront } from './massing';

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

/** A building's facade style (building-detail design D1/D2): picked automatically, stable per building. */
export type FacadeStyle = 'blue' | 'green' | 'stone';

type Rgb = [number, number, number];
const PALETTE: Record<FacadeStyle, { shaded: Rgb; lit: Rgb; glass: string }> = {
  blue: { shaded: [0x7d, 0x87, 0x96], lit: [0xd7, 0xdc, 0xe3], glass: '#3d5875' },
  green: { shaded: [0x74, 0x86, 0x80], lit: [0xd2, 0xdd, 0xd6], glass: '#3e6660' },
  stone: { shaded: [0x9a, 0x8f, 0x7c], lit: [0xf0, 0xe8, 0xd8], glass: '#3a3f47' },
};
const hex2 = (n: number) => Math.round(n).toString(16).padStart(2, '0');

/** FNV-1a: a small stable hash, so a building keeps its style and roof plant on every visit. */
function stableHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** Hotels and the convention centre are stone; other buildings ≈ 50% blue, 30% green, 20% stone (D2). */
export function facadeStyle(id: string, name: string): FacadeStyle {
  if (/hotel|hilton|inn|convention/i.test(name)) return 'stone';
  const b = stableHash(id) % 10;
  return b < 5 ? 'blue' : b < 8 ? 'green' : 'stone';
}

/** Facade tone between a shaded and a sunlit wall, in the building's style (default blue). */
export function wallColor(light: number, style: FacadeStyle = 'blue'): string {
  const t = Math.max(0, Math.min(1, light));
  const { shaded, lit } = PALETTE[style];
  return `#${shaded.map((s, i) => hex2(s + (lit[i] - s) * t)).join('')}`;
}

/** The glass tint of a style. */
export function glassColor(style: FacadeStyle): string {
  return PALETTE[style].glass;
}

/**
 * The glass band inside one floor (z0 = slab, z1 = next slab): sill to just under the slab. Stone has narrower
 * strip windows; the ground-floor lobby is glazed almost floor to ceiling (D3).
 */
export function windowBand(z0: number, z1: number, opts: { style?: FacadeStyle; lobby?: boolean } = {}): { lo: number; hi: number } {
  const h = z1 - z0;
  if (opts.lobby) return { lo: z0 + h * 0.06, hi: z0 + h * 0.92 };
  if (opts.style === 'stone') return { lo: z0 + h * 0.4, hi: z0 + h * 0.76 };
  return { lo: z0 + h * 0.28, hi: z0 + h * 0.86 };
}

/** Points along wall a→b where vertical glass frames go: evenly spaced about `spacing` m apart, ends excluded. */
export function mullionsAlong(a: Pt, b: Pt, spacing = 3): Pt[] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const segments = Math.round(len / spacing);
  const out: Pt[] = [];
  for (let k = 1; k < segments; k++) {
    const t = k / segments;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

/** Fine detail (frames, roof plant) fades in later than the window bands: hidden below 12 px a floor, full from 15. */
export function detailAlpha(floorPx: number): number {
  return Math.max(0, Math.min(1, (floorPx - 12) / 3));
}

function pointInRing(p: Pt, ring: Pt[]): boolean {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/**
 * Two or three small plant rooms / water tanks on a roof (D3): boxes 2–4 m tall standing on `top`, each fully inside
 * the roof outline and apart from each other, placed from a stable hash of the building id. A roof too small or
 * thin for a box gets fewer or none.
 */
export function roofBoxes(ring: Pt[], id: string, top: number): { ring: Pt[]; z0: number; z1: number }[] {
  if (ring.length < 3) return [];
  const { x0, y0, x1, y1 } = bbox(ring);
  const w = x1 - x0;
  const h = y1 - y0;
  const size = Math.max(2, Math.min(8, Math.min(w, h) * 0.18));
  const [cx, cy] = centroid(ring);
  const h0 = stableHash(id);
  const want = 2 + (h0 % 2);
  const spots: Pt[] = [
    [cx - 0.2 * w, cy - 0.15 * h], [cx + 0.18 * w, cy + 0.12 * h], [cx, cy],
    [cx + 0.2 * w, cy - 0.2 * h], [cx - 0.18 * w, cy + 0.2 * h],
  ];
  const out: { ring: Pt[]; z0: number; z1: number }[] = [];
  for (let k = 0; k < spots.length && out.length < want; k++) {
    const [sx, sy] = spots[(k + h0) % spots.length];
    const hw = size / 2;
    const hd = (size * 0.7) / 2;
    const box: Pt[] = ensureCCW([[sx - hw, sy - hd], [sx + hw, sy - hd], [sx + hw, sy + hd], [sx - hw, sy + hd]]);
    if (!box.every((p) => pointInRing(p, ring))) continue;
    const clash = out.some((o) => {
      const ob = bbox(o.ring);
      return sx - hw < ob.x1 && sx + hw > ob.x0 && sy - hd < ob.y1 && sy + hd > ob.y0;
    });
    if (clash) continue;
    out.push({ ring: box, z0: top, z1: top + 2 + (stableHash(`${id}:${k}`) % 3) });
  }
  return out;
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
export function wallFill(light: number, base: string | null, style: FacadeStyle = 'blue'): string {
  return base ?? wallColor(light, style);
}

/** Glass band strength: none over a coloured floor (it would muddy the status colour), else the level of detail. */
export function glassAlpha(floorPx: number, coloured: boolean): number {
  return coloured ? 0 : windowAlpha(floorPx);
}

/**
 * Strength of the glass frames and roof plant on one building: none on a dimmed building behind the one in view
 * (they cannot be seen at 0.34 opacity and would cost thousands of path pieces a frame), none when too faint.
 */
export function frameAlpha(detail: number, wallAlpha: number, dimmed: boolean): number {
  if (dimmed) return 0;
  const a = detail * wallAlpha;
  return a > 0.02 ? a : 0;
}

/** The roof boxes in paint order for this camera: farthest first, so a nearer box is never painted over. */
export function roofBoxesBackToFront(ring: Pt[], id: string, top: number, yaw: number): { ring: Pt[]; z0: number; z1: number }[] {
  return orderBackToFront(roofBoxes(ring, id, top), (b) => centroid(b.ring), yaw);
}
