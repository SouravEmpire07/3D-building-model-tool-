import { ELEV_MIN } from './camera';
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
/** Total points read from `site_roads` (Manyata has ~1,100): the column is editable JSON, so its size is bounded here. */
export const MAX_ROAD_POINTS = 20000;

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
  let total = 0;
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
    if (!ok || line.length < 2) continue;
    if (total + line.length > MAX_ROAD_POINTS) break;
    total += line.length;
    roads.push({ kind: kind as RoadKind, line });
  }
  return { roads, source: o.source === 'osm' ? 'osm' : null };
}

type Box = { x0: number; y0: number; x1: number; y1: number };

/** Liang–Barsky: the part of segment a→b inside the box, or null. */
function clipSegment(a: Pt, b: Pt, box: Box): [Pt, Pt] | null {
  let t0 = 0;
  let t1 = 1;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  for (const [p, q] of [[-dx, a[0] - box.x0], [dx, box.x1 - a[0]], [-dy, a[1] - box.y0], [dy, box.y1 - a[1]]]) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) {
      if (t > t1) return null;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return null;
      if (t < t1) t1 = t;
    }
  }
  return [[a[0] + t0 * dx, a[1] + t0 * dy], [a[0] + t1 * dx, a[1] + t1 * dy]];
}

/**
 * Stored roads cut to the site rectangle (design: "stored roads are clipped to the site"). A road may leave
 * and come back, giving several pieces. Bounding the roads here also bounds every later cost (tree rows,
 * clearance index, drawing) by the site's size, whatever the stored coordinates are.
 */
export function clipRoads(roads: Road[], box: Box): Road[] {
  const inside = (p: Pt) => p[0] >= box.x0 && p[0] <= box.x1 && p[1] >= box.y0 && p[1] <= box.y1;
  const out: Road[] = [];
  for (const road of roads) {
    if (road.line.every(inside)) {
      out.push(road);
      continue;
    }
    let cur: Pt[] = [];
    const flush = () => {
      if (cur.length > 1) out.push({ kind: road.kind, line: cur });
      cur = [];
    };
    for (let i = 0; i + 1 < road.line.length; i++) {
      const c = clipSegment(road.line[i], road.line[i + 1], box);
      if (!c) {
        flush();
        continue;
      }
      const last = cur[cur.length - 1];
      if (!last || Math.hypot(last[0] - c[0][0], last[1] - c[0][1]) > 1e-9) {
        flush();
        cur = [c[0]];
      }
      if (Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) > 1e-9) cur.push(c[1]);
    }
    flush();
  }
  return out;
}

const PERIMETER_INSET = 9;
const PERIMETER_MIN_SIDE = 60;

/**
 * One road just inside the site boundary, for a project with no road data. Null when there is no room, and
 * null when it would run under or beside a building (closer than half its width plus the 6 m apron) or lie
 * inside one: a generated road must never cross a building.
 */
export function perimeterRoad(site: Pt[], rings: Pt[][] = []): Road | null {
  if (site.length < 3) return null;
  const { x0, y0, x1, y1 } = bbox(site);
  if (x1 - x0 < PERIMETER_MIN_SIDE || y1 - y0 < PERIMETER_MIN_SIDE) return null;
  const g = PERIMETER_INSET;
  const line: Pt[] = [[x0 + g, y0 + g], [x1 - g, y0 + g], [x1 - g, y1 - g], [x0 + g, y1 - g], [x0 + g, y0 + g]];
  const clear = ROAD_WIDTH.street / 2 + BUILDING_CLEAR;
  for (const ring of rings) {
    if (ring.length < 3) continue;
    if (pointInRing(line[0][0], line[0][1], ring)) return null;
    for (let i = 0; i + 1 < line.length; i++) {
      for (let j = 0; j < ring.length; j++) {
        if (segmentDistance(line[i], line[i + 1], ring[j], ring[(j + 1) % ring.length]) < clear) return null;
      }
    }
  }
  return { kind: 'street', line };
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

const cross3 = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/** Shortest distance between segments a→b and c→d (0 when they cross). */
function segmentDistance(a: Pt, b: Pt, c: Pt, d: Pt): number {
  const d1 = cross3(c, d, a);
  const d2 = cross3(c, d, b);
  const d3 = cross3(a, b, c);
  const d4 = cross3(a, b, d);
  if ((d1 > 0) !== (d2 > 0) && (d3 > 0) !== (d4 > 0)) return 0;
  return Math.min(
    distToSegment(a[0], a[1], c, d), distToSegment(b[0], b[1], c, d),
    distToSegment(c[0], c[1], a, b), distToSegment(d[0], d[1], a, b),
  );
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

/**
 * Trees vanish when their canopy is only a few pixels across: they fade in from 7 px to 10 px. At the overview
 * (even on a 1440p screen, ~6.5 px) they are hidden, which keeps the overview as fast as before landscaping.
 */
export function treeAlpha(canopyPx: number): number {
  return canopyPx <= 7 ? 0 : canopyPx >= 10 ? 1 : (canopyPx - 7) / 3;
}

// ── depth order ─────────────────────────────────────────────────────────────

/** Ground distance a height can hide (or cover) along the view at the lowest camera tilt: height × cot(ELEV_MIN). */
const LOW_VIEW = 1 / Math.tan(ELEV_MIN);
/** A canopy can cover a building this close behind its trunk: the tallest tree (10 m) seen at the lowest tilt, plus the widest canopy (4 m). */
const BEHIND_REACH = 10 * LOW_VIEW + 4 + 1;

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
 * from every side. The rays start at the trunk AND at both sides of the canopy
 * (± its radius across the view): beside the end of a long building the trunk's
 * own ray can just miss while the canopy still overlaps the building on screen.
 * With no building near, plain depth order decides.
 */
export function treeSlots(trees: Tree[], towers: { ring: Pt[]; height: number }[], yaw: number): number[] {
  return treePlacement(trees, towers, yaw).slots;
}

/** A building in front of a tree's canopy centre: its index in `towers`, and the ground distance to it along the view. */
export type InFront = { tower: number; dist: number };

/**
 * `treeSlots`, plus for each tree the buildings that stand in front of the CENTRE of its canopy, with their distance
 * along the view (`centreHidden` turns that into "out of sight" for the current camera tilt). The viewer leaves
 * those hidden trees out while it shows buildings see-through (the tower view and the glide into a floor): seen
 * through a faded building, a tree behind it reads as a tree standing on the building. A tree only clipped at its
 * canopy edge is not listed, so nothing pops out.
 */
export function treePlacement(
  trees: Tree[], towers: { ring: Pt[]; height: number }[], yaw: number,
): { slots: number[]; behind: InFront[][] } {
  const vx = Math.sin(yaw);
  const vy = Math.cos(yaw);
  // Across the view, in the ground plane (perpendicular to the view direction).
  const ax = Math.cos(yaw);
  const ay = -Math.sin(yaw);
  const info = towers.map((t) => {
    const b = bbox(t.ring);
    let cx = 0;
    let cy = 0;
    for (const [x, y] of t.ring) { cx += x; cy += y; }
    const n = t.ring.length || 1;
    // A building hides the ground behind it up to its height × cot(tilt); reach for the lowest tilt the camera allows.
    const front = t.height * LOW_VIEW + 12;
    return { ring: t.ring, b, front, depth: (cx / n) * vx + (cy / n) * vy };
  });

  const slots: number[] = [];
  const behind: InFront[][] = [];
  for (const tree of trees) {
    const d = tree.x * vx + tree.y * vy;
    let slot = 0;
    while (slot < info.length && info[slot].depth < d) slot++;
    let lo = 0;
    let hi = info.length;
    const origins: Pt[] = [
      [tree.x, tree.y],
      [tree.x + ax * tree.r, tree.y + ay * tree.r],
      [tree.x - ax * tree.r, tree.y - ay * tree.r],
    ];
    const meets = (dx: number, dy: number, ring: Pt[], within: number) =>
      origins.some(([ox, oy]) => rayToRing(ox, oy, dx, dy, ring) < within);
    const inFront: InFront[] = [];
    for (let i = 0; i < info.length; i++) {
      const t = info[i];
      const reach = Math.max(t.front, BEHIND_REACH) + tree.r;
      if (tree.x < t.b.x0 - reach || tree.x > t.b.x1 + reach || tree.y < t.b.y0 - reach || tree.y > t.b.y1 + reach) continue;
      if (meets(vx, vy, t.ring, t.front)) {
        if (i < hi) hi = i;                         // the building stands in front: paint the tree first
        const dist = rayToRing(tree.x, tree.y, vx, vy, t.ring);
        if (dist < t.front) inFront.push({ tower: i, dist });
      } else if (meets(-vx, -vy, t.ring, BEHIND_REACH)) {
        if (i + 1 > lo) lo = i + 1;                 // the building is just behind: paint the tree after it
      }
    }
    // Being hidden wins over covering.
    slots.push(lo > hi ? hi : Math.min(Math.max(slot, lo), hi));
    behind.push(inFront);
  }
  return { slots, behind };
}

/**
 * Whether a tree's canopy centre is out of sight behind one of the buildings in front of it, for a camera tilted at
 * `elev`: the sight line from the centre toward the camera rises tan(elev) per metre, so it is blocked when it
 * reaches the building below the roof. `heights` are the buildings' heights by tower index.
 */
export function centreHidden(tree: Tree, inFront: InFront[], heights: number[], elev: number): boolean {
  const zc = tree.h - tree.r;
  const rise = Math.tan(elev);
  return inFront.some((e) => zc + e.dist * rise < heights[e.tower]);
}

// ── shapes for drawing ──────────────────────────────────────────────────────

/** A regular polygon around (cx, cy) with its corners on radius r (tree shadows), always wound the same way. */
export function circlePoly(cx: number, cy: number, r: number, n: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    out.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
  }
  return out;
}
