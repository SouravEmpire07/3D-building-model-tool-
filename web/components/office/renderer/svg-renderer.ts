import { centroid, type Pt } from '@/lib/office/geometry';
import {
  detailAlpha, facadeStyle, frameAlpha, glassAlpha, glassColor, mullionsAlong, roofBoxesBackToFront, SHADOW_K, shadowPolygons, SUN,
  wallColor, wallFill, wallLight, windowBand,
} from '@/lib/office/facade';
import { centreHidden, circlePoly, ROAD_WIDTH, treeAlpha, treePlacement, type InFront, type RoadKind, type Tree } from '@/lib/office/landscape';
import { orderBackToFront, visibleWalls } from '@/lib/office/massing';
import { groundBandWidth, project, toScreen, type Camera, type Viewport } from '@/lib/office/projection';
import type { Scene } from '@/lib/office/scene';
import { slabsOf } from '@/lib/office/slabs';
import { floorTint, OFFICE_STATUS_COLOR } from '@/lib/office/status';
import { plateFill } from './plate-fill';
import type { RenderInput } from './types';

/**
 * Imperative SVG renderer, ported from the "Compound to Unit" reference.
 *
 * Elements are created once and reused every frame from per-layer pools, so a
 * drag or a camera glide never rebuilds the DOM. Paint order is the depth
 * order: layer groups fix ground → massing → units → labels, and inside the
 * massing group ONE pool keeps DOM order equal to draw order, so a near
 * building's walls can never fall behind a far building's plates.
 */

const SVGNS = 'http://www.w3.org/2000/svg';

// Ivory brand + massing greys (globals.css) + locked status colours. No dark mode.
const C = {
  // Landscaping (design 2026-11-27): a pale, greyed lawn — never near the Available green #22c55e.
  lawn: '#e1e7d4',
  lawnEdge: '#cbd3bd',
  apron: '#ece8df',
  road: { main: '#aab0b5', street: '#b7bbbf', service: '#c5c8cb', path: '#dcd5c7' } as Record<RoadKind, string>,
  roadLine: '#f6f3ec',
  trunk: '#6d5b46',
  canopy: ['#71905e', '#86a171'],
  canopyEdge: '#56724b',
  canopyLight: '#a9c08f',
  edge: '#6e7787',
  ink: '#242424',
  select: '#38b6ff',
  roofEdge: '#5f6876',
  mullion: '#e9edf1',
  plantTop: '#e4e1da',
  shadow: '#2f3642',
};

/** The lawn's fill; the View in Map page masks its street map with it so map and lawn read as one surface. */
export const LAWN = C.lawn;

/** Every attribute a pooled path may carry, reset on each use so a reused element never keeps a stale pick target. */
const PATH_DEFAULTS: Record<string, string> = {
  fill: 'none', stroke: 'none', 'stroke-width': '0', 'stroke-opacity': '1', 'fill-opacity': '1', opacity: '1',
  'stroke-linecap': 'butt', 'stroke-linejoin': 'miter', 'stroke-dasharray': 'none',
  'data-tower': '', 'data-floor': '', style: '',
};

/** Paved apron around each building, metres. */
const APRON_M = 6;
/** Tree shadows, trunks and highlights only once a canopy is this wide on screen (px). */
const TREE_DETAIL_PX = 8;
/** Average canopy radius: one fade for all trees keeps them in a few paths. */
const CANOPY_R = 3.25;
/** Re-sort trees among the buildings after the camera turns this far (rad). */
const SLOT_YAW_STEP = 0.03;
const ROAD_ORDER: RoadKind[] = ['path', 'service', 'street', 'main'];

type Land = { scene: Scene; lines: [RoadKind, Pt[][]][]; treeShade: Pt[][] };

/** A road stroke width snapped to a few values: half-pixel steps up to 12 px, 4% steps above (never under 0.75 px). */
function roadWidthStep(px: number): number {
  if (px <= 12) return Math.max(0.75, Math.round(px * 2) / 2);
  const k = Math.log(1.04);
  return Math.exp(Math.round(Math.log(px) / k) * k);
}
/**
 * Trees grouped by the building they are painted before, plus, for trees with buildings in front of their canopy
 * centre, those buildings and their heights (to decide "out of sight" at the current tilt).
 */
type Slots = { scene: Scene; yaw: number; before: Map<string, Tree[]>; after: Tree[]; inFront: Map<Tree, InFront[]>; heights: number[] };


type Layer = 'ground' | 'mass' | 'unit' | 'tag';

let hatchSeq = 0;

export class SvgRenderer {
  private svg: SVGSVGElement;
  private groups: Record<Layer, SVGGElement>;
  private pools: Record<Layer, { els: SVGElement[]; i: number }>;
  private vp: Viewport = { w: 1, h: 1 };
  private hatchId: string;
  private land: Land | null = null;
  private slots: Slots | null = null;

  constructor(svg: SVGSVGElement) {
    this.svg = svg;
    this.hatchId = `ov-hatch-${++hatchSeq}`;
    const defs = this.el('defs');
    const pattern = this.el('pattern', {
      id: this.hatchId, width: '7', height: '7', patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)',
    });
    pattern.appendChild(this.el('rect', { width: '7', height: '7', fill: OFFICE_STATUS_COLOR.notice, 'fill-opacity': '0.28' }));
    pattern.appendChild(this.el('line', { x1: '0', y1: '0', x2: '0', y2: '7', stroke: OFFICE_STATUS_COLOR.notice, 'stroke-width': '2.6' }));
    defs.appendChild(pattern);
    svg.appendChild(defs);

    const g = (): SVGGElement => {
      const n = this.el('g') as SVGGElement;
      svg.appendChild(n);
      return n;
    };
    this.groups = { ground: g(), mass: g(), unit: g(), tag: g() };
    this.pools = { ground: { els: [], i: 0 }, mass: { els: [], i: 0 }, unit: { els: [], i: 0 }, tag: { els: [], i: 0 } };
  }

  resize(vp: Viewport): void {
    this.vp = { w: Math.max(1, vp.w), h: Math.max(1, vp.h) };
    this.svg.setAttribute('viewBox', `0 0 ${this.vp.w} ${this.vp.h}`);
  }

  render(input: RenderInput): void {
    const { scene, camera: cam, view, planMix, tint, hoverFloorId } = input;
    for (const k of Object.keys(this.pools) as Layer[]) this.pools[k].i = 0;

    const massAlpha = 1 - planMix;
    const focus = view.kind === 'compound' ? null : view.towerId;
    const selFloor = view.kind === 'floor' || view.kind === 'unit'
      ? view.floorId
      : hoverFloorId;

    // Ground, bottom to top: lawn, paved aprons, roads, centre lines, tree shadows (then building shadows below).
    // All built in world metres, so they foreshorten with the ground; never a click target.
    const trees = treeAlpha(2 * CANOPY_R * cam.zoom) * massAlpha;
    const ordered = orderBackToFront(scene.towers, (t) => centroid(t.ring), cam.yaw);
    // Trees stand among the buildings: each group is painted just before the building that hides it.
    const slots = trees > 0.02 && scene.trees.length ? this.slotsFor(scene, ordered, cam.yaw) : null;
    // With a tower in focus the other buildings are see-through (and the focused one fades on the way into a
    // floor), so a tree out of sight behind a building would show through it and read as standing on it: those
    // trees, and their shadows, are left out. Decided at the current tilt.
    let skip: Set<Tree> | null = null;
    if (focus && slots) {
      skip = new Set<Tree>();
      for (const [tree, inFront] of slots.inFront) if (centreHidden(tree, inFront, slots.heights, cam.elev)) skip.add(tree);
    }
    if (massAlpha > 0.02 && scene.site.length >= 3) {
      const ga = (0.95 * massAlpha).toFixed(3);
      this.paint('ground', {
        d: this.ring(cam, scene.site, 0), fill: C.lawn, stroke: C.lawnEdge, 'stroke-width': '1', opacity: ga, style: 'pointer-events:none',
      });
      const land = this.landFor(scene);
      // The ground foreshortens by sin(elev) front to back. For the soft apron halo the mean of the two extremes
      // is close enough; roads get their exact width per segment below.
      const flat = (1 + Math.sin(cam.elev)) / 2;
      // Paved aprons: each footprint filled and stroked with round joins — a soft paving halo, never exact.
      const rings = scene.towers.filter((t) => t.ring.length >= 3).map((t) => t.ring);
      if (rings.length) {
        this.paint('ground', {
          d: this.rings(cam, rings), fill: C.apron, stroke: C.apron, 'stroke-width': (2 * APRON_M * cam.zoom * flat).toFixed(2),
          'stroke-linejoin': 'round', opacity: ga, style: 'pointer-events:none',
        });
      }
      // Roads: round-capped strokes, each segment at its exact foreshortened width for its direction
      // (groundBandWidth) — a screen stroke otherwise has one width in every direction and draws roads running
      // across the view too wide. Segments are grouped by width (roadWidthStep: half-pixel steps while thin, 4%
      // steps when wide, so a class never needs more than ~a dozen paths). One projected point per road vertex.
      for (const [kind, lines] of land.lines) {
        const groups = new Map<number, string>();
        for (const line of lines) {
          const pts = line.map(([x, y]) => this.pt(cam, x, y, 0));
          let prev = -1;
          for (let i = 0; i + 1 < line.length; i++) {
            const w = roadWidthStep(groundBandWidth(cam, line[i], line[i + 1], ROAD_WIDTH[kind]));
            const d = groups.get(w) ?? '';
            groups.set(w, d + (w === prev ? '' : 'M' + pts[i]) + 'L' + pts[i + 1]);
            prev = w;
          }
        }
        for (const [w, d] of groups) {
          this.paint('ground', {
            d, stroke: C.road[kind], 'stroke-width': w.toFixed(2), 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
            opacity: ga, style: 'pointer-events:none',
          });
        }
      }
      // A dashed centre line on main roads, only once a main road is ~16 px wide on screen.
      const line = Math.max(0, Math.min(1, (ROAD_WIDTH.main * cam.zoom - 16) / 10)) * massAlpha;
      const mainLines = land.lines.find(([k]) => k === 'main')?.[1] ?? [];
      if (line > 0.02 && mainLines.length) {
        const d = this.polylines(cam, mainLines);
        this.paint('ground', {
          d, stroke: C.roadLine, 'stroke-width': Math.max(0.8, 0.22 * cam.zoom).toFixed(2), 'stroke-dasharray': `${(3 * cam.zoom).toFixed(1)} ${(5 * cam.zoom).toFixed(1)}`,
          'stroke-opacity': (0.9 * line).toFixed(3), style: 'pointer-events:none',
        });
      }
      if (trees > 0.02 && scene.trees.length && 2 * CANOPY_R * cam.zoom >= TREE_DETAIL_PX) {
        let d = '';
        scene.trees.forEach((t, i) => { if (!skip?.has(t) && this.treeOnScreen(cam, t)) d += this.ring(cam, land.treeShade[i], 0); });
        if (d) this.paint('ground', { d, fill: C.shadow, opacity: (0.13 * trees).toFixed(3), style: 'pointer-events:none' });
      }
    }

    // Soft ground shadows (design goal 4): one path per tower so its pieces fill once; never a click target.
    if (massAlpha > 0.02) {
      for (const t of scene.towers) {
        if (t.ring.length < 3 || t.height <= 0) continue;
        if (planMix > 0.55 && focus && t.id !== focus) continue;
        const d = shadowPolygons(t.ring, t.height).map((poly) => this.ring(cam, poly, 0)).join('');
        this.paint('ground', { d, fill: C.shadow, opacity: (0.16 * massAlpha).toFixed(3), style: 'pointer-events:none' });
      }
    }

    const treeA = trees * (focus ? 0.55 : 1);
    for (const t of ordered) {
      if (slots) this.paintTrees(cam, slots.before.get(t.id), treeA, skip);
      if (planMix > 0.55 && focus && t.id !== focus) continue;
      const alpha = massAlpha * (focus && t.id !== focus ? 0.34 : 1);
      const isFocus = t.id === focus;
      if (alpha < 0.02 && !(isFocus && planMix > 0)) continue;

      // Each floor is painted bottom to top as walls → windows → plate, so the floor above paints over
      // this floor's plate and the plate edges read as slab lines. Walls are lit by one fixed sun
      // (design goal 3); a highlighted or tinted floor carries its colour on its walls.
      const byId = new Map(t.floors.map((f, idx) => [f.id, { f, idx }]));
      const style = facadeStyle(t.id, t.name);
      const dimmed = !!focus && t.id !== focus;
      for (const slab of slabsOf(t)) {
        const walls = alpha >= 0.02
          ? visibleWalls(slab.ring, cam.yaw).map((w) => ({ a: w.a, b: w.b, light: Math.round(wallLight(w.a, w.b) * 10) / 10 }))
          : [];
        for (const id of slab.floorIds) {
          const { f, idx } = byId.get(id)!;
          // Floor ids are unique across towers, so a hovered floor lights up on any tower, focused or not.
          const isSel = f.id === selFloor;
          const isTop = idx === t.floors.length - 1;
          let pa = alpha;
          if (planMix > 0 && isFocus && selFloor) pa = isSel ? Math.max(alpha, planMix) : alpha * (1 - planMix);
          const wa = isSel ? alpha : pa;

          if (wa >= 0.02 && walls.length) {
            const base = isSel ? C.select : tint ? floorTint(f.tally) : null;
            const byFill = new Map<string, string>();
            for (const w of walls) {
              const fill = wallFill(w.light, base, style);
              byFill.set(fill, (byFill.get(fill) ?? '') + this.quad(cam, w.a, w.b, f.z0, f.z));
            }
            for (const [fill, d] of byFill) {
              this.paint('mass', { d, fill, opacity: wa.toFixed(3), 'data-tower': t.id, 'data-floor': f.id, style: 'cursor:pointer' });
            }
            // Glass band per floor; fades out when a floor is small on screen (design goal 6), and is never laid
            // over a coloured floor, which keeps its exact status / selection colour (design anti-goal).
            const floorPx = (f.z - f.z0) * cam.zoom * Math.cos(cam.elev);
            const glass = glassAlpha(floorPx, base !== null);
            if (glass * wa > 0.02) {
              const lobby = idx === 0;
              const { lo, hi } = windowBand(f.z0, f.z, { style, lobby });
              let d = '';
              let frames = '';
              const detail = frameAlpha(detailAlpha(floorPx), wa, dimmed);
              for (const w of walls) {
                const ix = (w.b[0] - w.a[0]) * 0.03;
                const iy = (w.b[1] - w.a[1]) * 0.03;
                const a: Pt = [w.a[0] + ix, w.a[1] + iy];
                const b: Pt = [w.b[0] - ix, w.b[1] - iy];
                d += this.quad(cam, a, b, lo, hi);
                if (detail > 0) {
                  for (const m of mullionsAlong(a, b)) frames += `M${this.pt(cam, m[0], m[1], lo)}L${this.pt(cam, m[0], m[1], hi)}`;
                }
              }
              this.paint('mass', { d, fill: glassColor(style), opacity: ((lobby ? 0.82 : 0.62) * glass * wa).toFixed(3), style: 'pointer-events:none' });
              // Vertical glass frames, only up close and only on buildings in view (building-detail D3/D4).
              if (frames) {
                this.paint('mass', { d: frames, stroke: C.mullion, 'stroke-width': '0.7', 'stroke-opacity': (0.75 * detail).toFixed(3), style: 'pointer-events:none' });
              }
            }
          }

          if (pa < 0.02) continue;
          const fill = plateFill({ isSel, isTop, planMix, tint, tally: f.tally });
          this.paint('mass', {
            d: this.ring(cam, f.ring, f.z),
            fill,
            opacity: (isSel ? pa : pa * (isTop ? 1 : 0.96)).toFixed(3),
            stroke: isSel ? C.select : isTop ? C.roofEdge : C.edge,
            'stroke-width': isSel ? '1.4' : isTop ? '1' : '0.5',
            'stroke-opacity': isSel ? '1' : ((isTop ? 0.9 : 0.5) * pa).toFixed(3),
            'data-tower': t.id,
            'data-floor': f.id,
            style: 'cursor:pointer',
          });

          // Rooftop plant rooms / water tanks on the top roof, only up close (building-detail D3/D4).
          if (isTop && !isSel) {
            const detail = frameAlpha(detailAlpha((f.z - f.z0) * cam.zoom * Math.cos(cam.elev)), pa, dimmed);
            if (detail > 0) {
              for (const box of roofBoxesBackToFront(f.ring, t.id, f.z, cam.yaw)) {
                const byFill = new Map<string, string>();
                for (const w of visibleWalls(box.ring, cam.yaw)) {
                  const fill = wallColor(Math.round(wallLight(w.a, w.b) * 10) / 10, 'stone');
                  byFill.set(fill, (byFill.get(fill) ?? '') + this.quad(cam, w.a, w.b, box.z0, box.z1));
                }
                for (const [fill, d] of byFill) this.paint('mass', { d, fill, opacity: detail.toFixed(3), style: 'pointer-events:none' });
                this.paint('mass', {
                  d: this.ring(cam, box.ring, box.z1), fill: C.plantTop, stroke: C.roofEdge, 'stroke-width': '0.6',
                  'stroke-opacity': (0.8 * detail).toFixed(3), opacity: detail.toFixed(3), style: 'pointer-events:none',
                });
              }
            }
          }
        }

        // A faint line down each visible corner, so a corner never vanishes where two walls get the same light.
        if (walls.length && alpha >= 0.02) {
          let d = '';
          for (const w of walls) {
            for (const p of [w.a, w.b]) d += `M${this.pt(cam, p[0], p[1], slab.z0)}L${this.pt(cam, p[0], p[1], slab.z1)}`;
          }
          this.paint('mass', { d, stroke: C.edge, 'stroke-width': '0.6', 'stroke-opacity': (0.45 * alpha).toFixed(3), style: 'pointer-events:none' });
        }
      }

      if (view.kind === 'compound' && massAlpha > 0.4) {
        const c = centroid(t.ring);
        const s = toScreen(cam, project(cam, c[0], c[1], t.height + 6), this.vp);
        const tag = this.take('tag', 'text');
        tag.textContent = t.name;
        this.attrs(tag, {
          x: s[0].toFixed(1), y: s[1].toFixed(1), 'text-anchor': 'middle', fill: C.ink,
          opacity: (0.85 * massAlpha).toFixed(2), 'font-size': '11', 'font-weight': '600', style: 'pointer-events:none',
        });
      }
    }

    if (slots) this.paintTrees(cam, slots.after, treeA, skip);

    if (planMix > 0.02 && (view.kind === 'floor' || view.kind === 'unit')) {
      const tower = scene.towers.find((t) => t.id === view.towerId);
      const floor = tower?.floors.find((f) => f.id === view.floorId);
      if (floor) {
        const selUnit = view.kind === 'unit' ? view.unitId : null;
        for (const u of floor.units) {
          const isSel = u.id === selUnit;
          const color = OFFICE_STATUS_COLOR[u.status];
          const notice = u.status === 'notice';
          this.attrs(this.take('unit', 'path'), {
            d: this.ring(cam, u.poly, floor.z),
            fill: notice ? `url(#${this.hatchId})` : color,
            'fill-opacity': (planMix * (notice ? 1 : isSel ? 0.5 : 0.34)).toFixed(3),
            stroke: isSel ? C.select : color,
            'stroke-width': isSel ? '2.2' : '1.1',
            'stroke-opacity': planMix.toFixed(3),
            'data-tower': view.towerId,
            'data-floor': floor.id,
            'data-unit': u.id,
            style: 'cursor:pointer',
          });
          if (planMix > 0.5) {
            const c = centroid(u.poly);
            const s = toScreen(cam, project(cam, c[0], c[1], floor.z), this.vp);
            const tag = this.take('tag', 'text');
            tag.textContent = u.identifier;
            this.attrs(tag, {
              x: s[0].toFixed(1), y: s[1].toFixed(1), 'text-anchor': 'middle', 'dominant-baseline': 'middle',
              fill: C.ink, opacity: (0.8 * planMix).toFixed(2),
              'font-size': String(Math.min(16, Math.max(9, cam.zoom * 0.5))), 'font-weight': '500',
              style: 'pointer-events:none',
            });
          }
        }
      }
    }

    for (const k of Object.keys(this.pools) as Layer[]) {
      const p = this.pools[k];
      for (let i = p.i; i < p.els.length; i++) p.els[i].style.display = 'none';
    }
  }

  // ── landscaping ───────────────────────────────────────────────────────────

  /** World-space ground shapes, built once per scene. */
  private landFor(scene: Scene): Land {
    if (this.land?.scene === scene) return this.land;
    const lines = ROAD_ORDER.map((kind) => [kind, scene.roads.filter((r) => r.kind === kind).map((r) => r.line)] as [RoadKind, Pt[][]]);
    const treeShade = scene.trees.map((t) => {
      const zc = t.h - t.r; // the canopy's centre casts the shadow
      return circlePoly(t.x - SUN[0] * zc * SHADOW_K, t.y - SUN[1] * zc * SHADOW_K, t.r, 8);
    });
    this.land = { scene, lines, treeShade };
    return this.land;
  }

  /** Trees grouped by the building they are painted before, recomputed only after a real turn. */
  private slotsFor(scene: Scene, ordered: { id: string; ring: Pt[]; height: number }[], yaw: number): Slots {
    if (this.slots && this.slots.scene === scene && Math.abs(this.slots.yaw - yaw) < SLOT_YAW_STEP) return this.slots;
    const { slots: slot, behind } = treePlacement(scene.trees, ordered, yaw);
    const before = new Map<string, Tree[]>();
    const after: Tree[] = [];
    const inFront = new Map<Tree, InFront[]>();
    behind.forEach((b, i) => { if (b.length) inFront.set(scene.trees[i], b); });
    slot.forEach((s, i) => {
      const tree = scene.trees[i];
      if (s >= ordered.length) { after.push(tree); return; }
      const id = ordered[s].id;
      const list = before.get(id);
      if (list) list.push(tree); else before.set(id, [tree]);
    });
    // Back to front inside each group too, so a near tree's canopy covers a far one's.
    const vx = Math.sin(yaw);
    const vy = Math.cos(yaw);
    const byDepth = (a: Tree, b: Tree) => (a.x * vx + a.y * vy) - (b.x * vx + b.y * vy);
    for (const list of before.values()) list.sort(byDepth);
    after.sort(byDepth);
    this.slots = { scene, yaw, before, after, inFront, heights: ordered.map((t) => t.height) };
    return this.slots;
  }

  private treeOnScreen(cam: Camera, t: Tree): boolean {
    const [x, y] = toScreen(cam, project(cam, t.x, t.y, 0), this.vp);
    const m = (t.r + t.h) * cam.zoom + 30;
    return x > -m && x < this.vp.w + m && y > -m && y < this.vp.h + m;
  }

  /**
   * One group of trees: trunks, canopies (two greens) and a sunlit highlight. A sphere seen
   * by an orthographic camera is a circle from every angle, so a canopy is a circle at its
   * centre's height. Trunks and highlights only once a canopy is ~8 px across; smaller trees are single dots
   * (a zero-length round-capped stroke, one short subpath each), so a large-screen overview stays cheap.
   */
  private paintTrees(cam: Camera, list: Tree[] | undefined, alpha: number, skip: Set<Tree> | null): void {
    if (!list || list.length === 0 || alpha <= 0.02) return;
    const z = cam.zoom;
    const near = 2 * CANOPY_R * z >= TREE_DETAIL_PX;
    if (!near) {
      const dots = ['', ''];
      const m = CANOPY_R * z + 2;
      for (const t of list) {
        if (skip?.has(t)) continue;
        const [x, y] = toScreen(cam, project(cam, t.x, t.y, t.h - t.r), this.vp);
        if (x < -m || x > this.vp.w + m || y < -m || y > this.vp.h + m) continue;
        dots[t.h > 8 ? 0 : 1] += `M${x.toFixed(1)} ${y.toFixed(1)}h0`;
      }
      dots.forEach((d, i) => {
        if (!d) return;
        this.paint('mass', {
          d, stroke: C.canopy[i], 'stroke-width': (2 * CANOPY_R * z).toFixed(2), 'stroke-linecap': 'round',
          'stroke-opacity': alpha.toFixed(3), style: 'pointer-events:none',
        });
      });
      return;
    }
    const circle = (cx: number, cy: number, r: number) =>
      `M${(cx - r).toFixed(1)} ${cy.toFixed(1)}a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(2 * r).toFixed(1)} 0a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${(-2 * r).toFixed(1)} 0Z`;
    let trunks = '';
    let light = '';
    const canopy = ['', ''];
    for (const t of list) {
      if (skip?.has(t) || !this.treeOnScreen(cam, t)) continue;
      const c = toScreen(cam, project(cam, t.x, t.y, t.h - t.r), this.vp);
      const r = t.r * z;
      if (near) {
        trunks += `M${this.pt(cam, t.x, t.y, 0)}L${c[0].toFixed(1)} ${c[1].toFixed(1)}`;
        light += circle(c[0] - 0.3 * r, c[1] - 0.32 * r, 0.5 * r);
      }
      canopy[t.h > 8 ? 0 : 1] += circle(c[0], c[1], r);
    }
    const a = alpha.toFixed(3);
    if (trunks) {
      this.paint('mass', {
        d: trunks, stroke: C.trunk, 'stroke-width': Math.max(1, 0.35 * z).toFixed(2), 'stroke-linecap': 'round',
        'stroke-opacity': a, style: 'pointer-events:none',
      });
    }
    canopy.forEach((d, i) => {
      if (!d) return;
      this.paint('mass', {
        d, fill: C.canopy[i], stroke: C.canopyEdge, 'stroke-width': '0.6', 'stroke-opacity': (0.45 * alpha).toFixed(3),
        opacity: a, style: 'pointer-events:none',
      });
    });
    if (light) this.paint('mass', { d: light, fill: C.canopyLight, opacity: (0.7 * alpha).toFixed(3), style: 'pointer-events:none' });
  }

  // ── helpers ───────────────────────────────────────────────────────────────

  private el(tag: string, attrs: Record<string, string> = {}): SVGElement {
    const n = document.createElementNS(SVGNS, tag) as SVGElement;
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  }

  private attrs(n: SVGElement, a: Record<string, string>): void {
    for (const [k, v] of Object.entries(a)) n.setAttribute(k, v);
  }

  /** A pooled path with every known attribute reset, then `a` applied. */
  private paint(layer: Layer, a: Record<string, string>): void {
    this.attrs(this.take(layer, 'path'), { ...PATH_DEFAULTS, ...a });
  }

  private take(layer: Layer, tag: 'path' | 'text'): SVGElement {
    const p = this.pools[layer];
    let n = p.els[p.i];
    if (!n || n.tagName !== tag) {
      n = this.el(tag);
      if (p.els[p.i]) {
        this.groups[layer].replaceChild(n, p.els[p.i]);
        p.els[p.i] = n;
      } else {
        this.groups[layer].appendChild(n);
        p.els.push(n);
      }
    }
    p.i++;
    n.style.display = '';
    return n;
  }

  private pt(cam: Camera, x: number, y: number, z: number): string {
    const s = toScreen(cam, project(cam, x, y, z), this.vp);
    return `${s[0].toFixed(1)} ${s[1].toFixed(1)}`;
  }

  private ring(cam: Camera, poly: Pt[], z: number): string {
    let d = '';
    poly.forEach(([x, y], i) => { d += (i ? 'L' : 'M') + this.pt(cam, x, y, z); });
    return d + 'Z';
  }

  private rings(cam: Camera, polys: Pt[][]): string {
    let d = '';
    for (const p of polys) d += this.ring(cam, p, 0);
    return d;
  }

  private polylines(cam: Camera, lines: Pt[][]): string {
    let d = '';
    for (const l of lines) l.forEach(([x, y], i) => { d += (i ? 'L' : 'M') + this.pt(cam, x, y, 0); });
    return d;
  }

  private quad(cam: Camera, a: Pt, b: Pt, z0: number, z1: number): string {
    return `M${this.pt(cam, a[0], a[1], z0)}L${this.pt(cam, b[0], b[1], z0)}L${this.pt(cam, b[0], b[1], z1)}L${this.pt(cam, a[0], a[1], z1)}Z`;
  }
}
