import { centroid, type Pt } from '@/lib/office/geometry';
import { orderBackToFront, visibleWalls } from '@/lib/office/massing';
import { project, toScreen, type Camera, type Viewport } from '@/lib/office/projection';
import { slabsOf } from '@/lib/office/slabs';
import { OFFICE_STATUS_COLOR } from '@/lib/office/status';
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
  ground: '#f6efe4',
  groundEdge: '#ddd3c4',
  wall: '#9aa3b1',
  wall2: '#878f9c',
  edge: '#6e7787',
  ink: '#242424',
  select: '#38b6ff',
};

type Layer = 'ground' | 'mass' | 'unit' | 'tag';

let hatchSeq = 0;

export class SvgRenderer {
  private svg: SVGSVGElement;
  private groups: Record<Layer, SVGGElement>;
  private pools: Record<Layer, { els: SVGElement[]; i: number }>;
  private vp: Viewport = { w: 1, h: 1 };
  private hatchId: string;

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
      : view.kind === 'tower' ? hoverFloorId : null;

    if (massAlpha > 0.02 && scene.site.length >= 3) {
      const g = this.take('ground', 'path');
      this.attrs(g, {
        d: this.ring(cam, scene.site, 0), fill: C.ground, stroke: C.groundEdge, 'stroke-width': '1',
        opacity: (0.95 * massAlpha).toFixed(3),
      });
    }

    const ordered = orderBackToFront(scene.towers, (t) => centroid(t.ring), cam.yaw);
    for (const t of ordered) {
      if (planMix > 0.55 && focus && t.id !== focus) continue;
      const alpha = massAlpha * (focus && t.id !== focus ? 0.34 : 1);
      const isFocus = t.id === focus;
      if (alpha < 0.02 && !(isFocus && planMix > 0)) continue;

      // One block of walls per run of identical floors (a podium and the tower
      // above it are two), bottom to top, each followed by its own plates, so
      // an upper slab paints over the roof of the one below.
      const byId = new Map(t.floors.map((f, idx) => [f.id, { f, idx }]));
      for (const slab of slabsOf(t)) {
        if (alpha >= 0.02) {
          let strong = '';
          let weak = '';
          for (const w of visibleWalls(slab.ring, cam.yaw)) {
            const d = this.quad(cam, w.a, w.b, slab.z0, slab.z1);
            if (w.strong) strong += d; else weak += d;
          }
          if (strong) this.attrs(this.take('mass', 'path'), { d: strong, fill: C.wall, stroke: 'none', opacity: alpha.toFixed(3), 'data-tower': t.id, 'data-floor': '' });
          if (weak) this.attrs(this.take('mass', 'path'), { d: weak, fill: C.wall2, stroke: 'none', opacity: alpha.toFixed(3), 'data-tower': t.id, 'data-floor': '' });
        }

        for (const id of slab.floorIds) {
          const { f, idx } = byId.get(id)!;
          const isSel = f.id === selFloor && isFocus;
          const isTop = idx === t.floors.length - 1;
          let pa = alpha;
          if (planMix > 0 && isFocus && selFloor) pa = isSel ? Math.max(alpha, planMix) : alpha * (1 - planMix);
          if (pa < 0.02) continue;
          const fill = plateFill({ isSel, isTop, planMix, tint, tally: f.tally });
          this.attrs(this.take('mass', 'path'), {
            d: this.ring(cam, f.ring, f.z),
            fill,
            opacity: (isSel ? pa : pa * (isTop ? 1 : 0.96)).toFixed(3),
            stroke: isSel ? C.select : C.edge,
            'stroke-width': isSel ? '1.4' : '0.5',
            'stroke-opacity': isSel ? '1' : (0.5 * pa).toFixed(3),
            'data-tower': t.id,
            'data-floor': f.id,
            style: 'cursor:pointer',
          });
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

  // ── helpers ───────────────────────────────────────────────────────────────

  private el(tag: string, attrs: Record<string, string> = {}): SVGElement {
    const n = document.createElementNS(SVGNS, tag) as SVGElement;
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    return n;
  }

  private attrs(n: SVGElement, a: Record<string, string>): void {
    for (const [k, v] of Object.entries(a)) n.setAttribute(k, v);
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

  private quad(cam: Camera, a: Pt, b: Pt, z0: number, z1: number): string {
    return `M${this.pt(cam, a[0], a[1], z0)}L${this.pt(cam, b[0], b[1], z0)}L${this.pt(cam, b[0], b[1], z1)}L${this.pt(cam, a[0], a[1], z1)}Z`;
  }
}
