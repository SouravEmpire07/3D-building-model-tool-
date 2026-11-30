import { bbox, type Pt } from './geometry';

/**
 * Ground detail for the office 3D view (design 2026-11-27, landscaping):
 * roads, a fallback perimeter road, trees and the order trees are painted in
 * among the buildings. Pure and deterministic — no `Math.random`, so a site
 * looks the same on every visit. Everything is in scene metres.
 */

export type RoadKind = 'main' | 'street' | 'service' | 'path';
export type Road = { kind: RoadKind; line: Pt[] };
export type Tree = { x: number; y: number; r: number; h: number };

/** Drawn width in metres. */
export const ROAD_WIDTH: Record<RoadKind, number> = { main: 9, street: 7, service: 5, path: 2 };
export const TREE_CAP = 1200;

const KINDS = new Set<string>(['main', 'street', 'service', 'path']);
const MAX_ROADS = 5000;
const MAX_POINTS = 2000;

/**
 * Reads `office_projects.site_roads` (`{ source, roads: [{ k, p }] }`, site
 * pixels) into metres. The column is free-form JSON, so nothing is trusted: a
 * malformed road is skipped and a malformed whole gives no roads — the view
 * must still load.
 */
export function parseRoads(raw: unknown, k: number): { roads: Road[]; source: 'osm' | null } {
  const none = { roads: [] as Road[], source: null };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return none;
  const o = raw as { source?: unknown; roads?: unknown };
  if (!Array.isArray(o.roads)) return none;
  const roads: Road[] = [];
  for (const r of o.roads.slice(0, MAX_ROADS)) {
    if (!r || typeof r !== 'object') continue;
    const { k: kind, p } = r as { k?: unknown; p?: unknown };
    if (typeof kind !== 'string' || !KINDS.has(kind) || !Array.isArray(p)) continue;
    const line: Pt[] = [];
    let ok = true;
    for (const q of p.slice(0, MAX_POINTS)) {
      if (!Array.isArray(q) || typeof q[0] !== 'number' || typeof q[1] !== 'number' || !Number.isFinite(q[0]) || !Number.isFinite(q[1])) {
        ok = false;
        break;
      }
      const pt: Pt = [q[0] * k, q[1] * k];
      const last = line[line.length - 1];
      if (!last || last[0] !== pt[0] || last[1] !== pt[1]) line.push(pt);
    }
    if (ok && line.length >= 2) roads.push({ kind: kind as RoadKind, line });
  }
  return { roads, source: o.source === 'osm' ? 'osm' : null };
}

const PERIMETER_INSET = 9;
const PERIMETER_MIN_SIDE = 60;

/** One road just inside the site boundary, for a project with no road data. Null when there is no room. */
export function perimeterRoad(site: Pt[]): Road | null {
  if (site.length < 3) return null;
  const { x0, y0, x1, y1 } = bbox(site);
  if (x1 - x0 < PERIMETER_MIN_SIDE || y1 - y0 < PERIMETER_MIN_SIDE) return null;
  const g = PERIMETER_INSET;
  return { kind: 'street', line: [[x0 + g, y0 + g], [x1 - g, y0 + g], [x1 - g, y1 - g], [x0 + g, y1 - g], [x0 + g, y0 + g]] };
}

// ── trees ───────────────────────────────────────────────────────────────────

const ROW_SPACING = 14;       // along a road
const ROW_SETBACK = 3;        // from the road edge to the trunk
const ROAD_CLEAR = 1.5;       // trunk to road edge
const BUILDING_CLEAR = 6;     // trunk to a building outline
const TREE_GAP = 7;           // trunk to trunk
const SITE_EDGE = 2;          // trunk to the site boundary
const SCATTER_CELL = 24;
const SCATTER_CHANCE = 0.55;
const CELL = 16;              // spatial index cell; must be ≥ the largest clearance

/** FNV-1a → [0, 1): stable across visits and machines. */
function hash01(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 4294967296;
}

function distToSegment(px: number, py: number, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / len2)) : 0;
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}

function pointInRing(px: number, py: number, ring: Pt[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

type Seg = { a: Pt; b: Pt; clear: number };

/** Uniform grid over segments, so a clearance test looks at a handful of them, not thousands. */
class SegIndex {
  private cells = new Map<number, Seg[]>();
  private key(ix: number, iy: number): number { return ix * 73856093 + iy * 19349663; }
  add(s: Seg): void {
    const pad = s.clear;
    const x0 = Math.floor((Math.min(s.a[0], s.b[0]) - pad) / CELL);
    const x1 = Math.floor((Math.max(s.a[0], s.b[0]) + pad) / CELL);
    const y0 = Math.floor((Math.min(s.a[1], s.b[1]) - pad) / CELL);
    const y1 = Math.floor((Math.max(s.a[1], s.b[1]) + pad) / CELL);
    for (let ix = x0; ix <= x1; ix++) {
      for (let iy = y0; iy <= y1; iy++) {
        const k = this.key(ix, iy);
        const list = this.cells.get(k);
        if (list) list.push(s); else this.cells.set(k, [s]);
      }
    }
  }
  /** True when (x, y) is nearer than a segment's clearance to it. */
  tooClose(x: number, y: number): boolean {
    const list = this.cells.get(this.key(Math.floor(x / CELL), Math.floor(y / CELL)));
    if (!list) return false;
    for (const s of list) if (distToSegment(x, y, s.a, s.b) < s.clear) return true;
    return false;
  }
}

/**
 * Trees for a site: rows along both sides of every road (not footpaths), then
 * loose scatter on what is left. A trunk is never inside a building, within
 * 6 m of its outline, on a road, or within 7 m of another trunk. A site that
 * would get more than `TREE_CAP` is thinned evenly.
 */
export function plantTrees(site: Pt[], rings: Pt[][], roads: Road[], seed: string): Tree[] {
  if (site.length < 3) return [];
  const sb = bbox(site);

  const blocked = new SegIndex();
  for (const road of roads) {
    const clear = ROAD_WIDTH[road.kind] / 2 + ROAD_CLEAR;
    for (let i = 0; i + 1 < road.line.length; i++) blocked.add({ a: road.line[i], b: road.line[i + 1], clear });
  }
  const boxes = rings.map((ring) => ({ ring, box: bbox(ring) }));
  for (const { ring } of boxes) {
    for (let i = 0; i < ring.length; i++) blocked.add({ a: ring[i], b: ring[(i + 1) % ring.length], clear: BUILDING_CLEAR });
  }

  const planted = new Map<number, Tree[]>();
  const pkey = (x: number, y: number) => Math.floor(x / TREE_GAP) * 73856093 + Math.floor(y / TREE_GAP) * 19349663;
  const crowded = (x: number, y: number): boolean => {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const list = planted.get(pkey(x + dx * TREE_GAP, y + dy * TREE_GAP));
        if (list) for (const t of list) if (Math.hypot(t.x - x, t.y - y) < TREE_GAP) return true;
      }
    }
    return false;
  };

  const out: (Tree & { rank: number })[] = [];
  const tryPlant = (x: number, y: number): void => {
    if (x < sb.x0 + SITE_EDGE || x > sb.x1 - SITE_EDGE || y < sb.y0 + SITE_EDGE || y > sb.y1 - SITE_EDGE) return;
    if (!pointInRing(x, y, site)) return;
    if (blocked.tooClose(x, y) || crowded(x, y)) return;
    for (const { ring, box } of boxes) {
      if (x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1 && pointInRing(x, y, ring)) return;
    }
    const id = `${seed}:${Math.round(x * 10)}:${Math.round(y * 10)}`;
    const t = {
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      r: Math.round((2.5 + 1.5 * hash01(id + 'r')) * 10) / 10,
      h: Math.round((6 + 4 * hash01(id + 'h')) * 10) / 10,
      rank: hash01(id),
    };
    out.push(t);
    const k = pkey(x, y);
    const list = planted.get(k);
    if (list) list.push(t); else planted.set(k, [t]);
  };

  // Rows: a station every ROW_SPACING metres along each road, one tree on each side.
  for (const road of roads) {
    if (road.kind === 'path') continue;
    const off = ROAD_WIDTH[road.kind] / 2 + ROW_SETBACK;
    let carry = ROW_SPACING / 2;
    for (let i = 0; i + 1 < road.line.length; i++) {
      const a = road.line[i];
      const b = road.line[i + 1];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 1e-6) continue;
      const ux = (b[0] - a[0]) / len;
      const uy = (b[1] - a[1]) / len;
      let d = carry;
      for (; d <= len; d += ROW_SPACING) {
        const x = a[0] + ux * d;
        const y = a[1] + uy * d;
        tryPlant(x - uy * off, y + ux * off);
        tryPlant(x + uy * off, y - ux * off);
      }
      carry = d - len;
    }
  }

  // Scatter: at most one tree per cell, jittered, on a share of the cells.
  for (let ix = Math.floor(sb.x0 / SCATTER_CELL); ix * SCATTER_CELL < sb.x1; ix++) {
    for (let iy = Math.floor(sb.y0 / SCATTER_CELL); iy * SCATTER_CELL < sb.y1; iy++) {
      const id = `${seed}:cell:${ix}:${iy}`;
      if (hash01(id) > SCATTER_CHANCE) continue;
      tryPlant((ix + hash01(id + 'x')) * SCATTER_CELL, (iy + hash01(id + 'y')) * SCATTER_CELL);
    }
  }

  const kept = out.length > TREE_CAP ? [...out].sort((m, n) => m.rank - n.rank).slice(0, TREE_CAP) : out;
  return kept.map(({ x, y, r, h }) => ({ x, y, r, h }));
}

/** Trees vanish when their canopy is only a few pixels across. */
export function treeAlpha(canopyPx: number): number {
  return canopyPx <= 3 ? 0 : canopyPx >= 5 ? 1 : (canopyPx - 3) / 2;
}

// ── depth order ─────────────────────────────────────────────────────────────

const BEHIND_REACH = 20;   // a tree's canopy can cover a building this close behind it

/** Distance along the ray p + t·(vx, vy), t > 0, to its first crossing of the ring; Infinity when it misses. */
function rayToRing(px: number, py: number, vx: number, vy: number, ring: Pt[]): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const den = vx * ey - vy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((a[0] - px) * ey - (a[1] - py) * ex) / den;
    const u = ((a[0] - px) * vy - (a[1] - py) * vx) / den;
    if (t > 1e-9 && u >= 0 && u <= 1 && t < best) best = t;
  }
  return best;
}

/**
 * Where each tree is painted among the buildings. `towers` is the buildings'
 * back-to-front paint order; slot `i` means "just before tower `i`", and
 * `towers.length` means after them all.
 *
 * SVG has no depth buffer, so a tree must be painted before any building that
 * stands between it and the camera, and after a building close behind it. Both
 * are decided by what a ray from the trunk actually meets — toward the camera
 * and away from it — so a tree in the notch of an L-shaped building is right
 * from every side. With no building near, plain depth order decides.
 */
export function treeSlots(trees: Tree[], towers: { ring: Pt[]; height: number }[], yaw: number): number[] {
  const vx = Math.sin(yaw);
  const vy = Math.cos(yaw);
  const info = towers.map((t) => {
    const b = bbox(t.ring);
    let cx = 0;
    let cy = 0;
    for (const [x, y] of t.ring) { cx += x; cy += y; }
    const n = t.ring.length || 1;
    // A building hides the ground behind it for roughly its own height (camera never lower than ~35°).
    const front = t.height * 1.4 + 12;
    return { ring: t.ring, b, front, depth: (cx / n) * vx + (cy / n) * vy };
  });

  return trees.map((tree) => {
    const d = tree.x * vx + tree.y * vy;
    let slot = 0;
    while (slot < info.length && info[slot].depth < d) slot++;
    let lo = 0;
    let hi = info.length;
    for (let i = 0; i < info.length; i++) {
      const t = info[i];
      const reach = Math.max(t.front, BEHIND_REACH);
      if (tree.x < t.b.x0 - reach || tree.x > t.b.x1 + reach || tree.y < t.b.y0 - reach || tree.y > t.b.y1 + reach) continue;
      if (rayToRing(tree.x, tree.y, vx, vy, t.ring) < t.front) {
        if (i < hi) hi = i;                         // the building stands in front: paint the tree first
      } else if (rayToRing(tree.x, tree.y, -vx, -vy, t.ring) < BEHIND_REACH) {
        if (i + 1 > lo) lo = i + 1;                 // the building is just behind: paint the tree after it
      }
    }
    if (lo > hi) return hi;                         // being hidden wins over covering
    return Math.min(Math.max(slot, lo), hi);
  });
}

// ── shapes for drawing ──────────────────────────────────────────────────────

const CAP_SIDES = 10;
const JOINT_TURN = 0.14;   // rad (~8°): a gentler bend leaves no visible gap between strips

/** A regular polygon around (cx, cy) with its corners on radius r, wound like `roadPolygons` pieces. */
export function circlePoly(cx: number, cy: number, r: number, n: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    out.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
  }
  return out;
}

/**
 * A road (or any band along a line) as ground-plane polygons `width` wide: one
 * strip per segment, a round cap at each end and a round joint at each real
 * bend. Built in world metres, so the band foreshortens with the ground under
 * the low camera — a screen-space stroke would keep one width in every
 * direction and draw roads running away from the camera too wide. Every piece
 * has the same winding, so drawn as ONE path with SVG's nonzero fill the
 * overlaps fill once instead of cancelling into holes.
 */
export function roadPolygons(line: Pt[], width: number): Pt[][] {
  const pts: Pt[] = [];
  for (const p of line) {
    const last = pts[pts.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-9) pts.push(p);
  }
  if (pts.length < 2) return [];
  const h = width / 2;
  // Corners outside the radius, so the cap's flat sides still reach half the width.
  const capR = h / Math.cos(Math.PI / CAP_SIDES);
  const out: Pt[][] = [];
  let prev: Pt | null = null;
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const u: Pt = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const nx = -u[1] * h;
    const ny = u[0] * h;
    out.push([[a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]]);
    if (prev) {
      const turn = Math.acos(Math.max(-1, Math.min(1, prev[0] * u[0] + prev[1] * u[1])));
      if (turn > JOINT_TURN) out.push(circlePoly(a[0], a[1], capR, CAP_SIDES));
    }
    prev = u;
  }
  out.push(circlePoly(pts[0][0], pts[0][1], capR, CAP_SIDES));
  const end = pts[pts.length - 1];
  out.push(circlePoly(end[0], end[1], capR, CAP_SIDES));
  return out;
}
