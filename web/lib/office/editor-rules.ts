import type { Pt } from './geometry';
import { lShape, rectangle, toPx } from './outline';

/**
 * Small editor decisions, pulled out of the workspace components so they can
 * be tested (Phase 3 review fixes). Pure.
 */

/** A replacement site plan must keep the current proportions within 1% (same rule as office_replace_site_image). */
export function sameProportions(oldW: number, oldH: number, newW: number, newH: number): boolean {
  if (!(oldW > 0 && oldH > 0 && newW > 0 && newH > 0)) return false;
  const a = oldW / oldH;
  return Math.abs(newW / newH - a) / a <= 0.01;
}

/**
 * What a Select-tool tap on the pad does to the selection. While an outline is
 * being edited, a tap on nothing (a near-miss, or inside the shape) keeps the
 * edit; only another tower's outline changes the selection.
 */
export function tapSelection(o: { editing: boolean; hit: string | null; selected: string | null }): string | null | 'keep' {
  if (o.editing && (o.hit === null || o.hit === o.selected)) return 'keep';
  return o.hit;
}

function sameRing(a: Pt[], b: Pt[]): boolean {
  return a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1]);
}

/**
 * The outline the floors of a range share: their own outline when every floor
 * has the same one, the base when none has its own, else null (mixed).
 */
export function sharedOutline(floors: { outline: unknown }[], base: Pt[]): Pt[] | null {
  if (floors.length === 0) return null;
  const rings = floors.map((f) => (Array.isArray(f.outline) && f.outline.length >= 3 ? (f.outline as Pt[]) : null));
  if (rings.every((r) => r === null)) return base;
  const first = rings[0];
  if (!first || rings.some((r) => !r || !sameRing(r, first))) return null;
  return first;
}

export type Preset = { shape: 'rect' | 'l'; w: number; d: number; armW: number; armD: number; angle: number };
export type PresetText = { shape: 'rect' | 'l'; w: string; d: string; armW: string; armD: string; angle: string };

/**
 * A Rectangle / L-shape preset placed on the pad at `atPx`, back in pad pixels. The site pad has one scale; a
 * floor plan stretched to its outline has a different scale across (mx) and down (my), so both are applied.
 */
export function presetRing(p: Preset, atPx: Pt, mx: number, my: number = mx): Pt[] {
  const at: Pt = [atPx[0] * mx, atPx[1] * my];
  const m = p.shape === 'rect' ? rectangle(p.w, p.d, p.angle, at) : lShape(p.w, p.d, p.armW, p.armD, p.angle, at);
  return toPx(m, mx, my);
}

const num = (s: string) => (s.trim() === '' ? NaN : Number(s));

/** Typed preset fields → numbers, or a sentence saying what to fix. */
export function parsePreset(t: PresetText): Preset | string {
  const p = { shape: t.shape, w: num(t.w), d: num(t.d), armW: num(t.armW), armD: num(t.armD), angle: num(t.angle) };
  if (!(p.w > 0 && p.d > 0)) return 'Type a width and depth greater than zero.';
  if (t.shape === 'l' && !(p.armW > 0 && p.armD > 0 && p.armW < p.w && p.armD < p.d)) {
    return "The L's arm and foot must be greater than zero and smaller than the width and depth.";
  }
  if (!Number.isFinite(p.angle)) return 'Type the angle in degrees (it may be negative).';
  return { ...p, armW: Number.isFinite(p.armW) ? p.armW : 0, armD: Number.isFinite(p.armD) ? p.armD : 0 };
}

/** The pad's pixel space only ever grows, so a save that shrinks the towers' extent does not reset the zoom. */
export function growSpace(prev: { w: number; h: number } | null, next: { w: number; h: number }) {
  return prev ? { w: Math.max(prev.w, next.w), h: Math.max(prev.h, next.h) } : next;
}

/**
 * Which tower the Units tab starts on when it is opened: the one already chosen
 * there, else the tower selected on the pad (you were just working on it), else
 * the only tower. Otherwise none, and the person chooses.
 */
export function unitsTowerOnOpen(current: string | null, selected: string | null, towerIds: string[]): string | null {
  if (current && towerIds.includes(current)) return current;
  if (selected && towerIds.includes(selected)) return selected;
  return towerIds.length === 1 ? towerIds[0] : null;
}
