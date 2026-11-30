import type { Scene } from './scene';

/**
 * Where the viewer is in the compound → tower → floor → unit drill-down.
 * Pure transitions, so Escape, the breadcrumb and clicks all agree.
 */
export type View =
  | { kind: 'compound' }
  | { kind: 'tower'; towerId: string }
  | { kind: 'floor'; towerId: string; floorId: string }
  | { kind: 'unit'; towerId: string; floorId: string; unitId: string };

export const COMPOUND: View = { kind: 'compound' };

/** One level up; the compound is the top and stays put. */
export function back(v: View): View {
  switch (v.kind) {
    case 'unit': return { kind: 'floor', towerId: v.towerId, floorId: v.floorId };
    case 'floor': return { kind: 'tower', towerId: v.towerId };
    case 'tower': return COMPOUND;
    default: return v;
  }
}

export function selectTower(_v: View, towerId: string): View {
  return { kind: 'tower', towerId };
}

export function selectFloor(_v: View, towerId: string, floorId: string): View {
  return { kind: 'floor', towerId, floorId };
}

/** A unit can only be picked on a flattened floor plan. */
export function selectUnit(v: View, unitId: string): View {
  if (v.kind !== 'floor' && v.kind !== 'unit') return v;
  return { kind: 'unit', towerId: v.towerId, floorId: v.floorId, unitId };
}

export function crumbs(v: View, scene: Scene): { label: string; target: View; current: boolean }[] {
  const out: { label: string; target: View; current: boolean }[] = [
    { label: scene.name, target: COMPOUND, current: v.kind === 'compound' },
  ];
  if (v.kind === 'compound') return out;

  const tower = scene.towers.find((t) => t.id === v.towerId);
  out.push({ label: tower?.name ?? 'Tower', target: { kind: 'tower', towerId: v.towerId }, current: v.kind === 'tower' });
  if (v.kind === 'tower') return out;

  const floor = tower?.floors.find((f) => f.id === v.floorId);
  out.push({
    label: `Floor ${floor?.label ?? ''}`.trim(),
    target: { kind: 'floor', towerId: v.towerId, floorId: v.floorId },
    current: v.kind === 'floor',
  });
  if (v.kind === 'floor') return out;

  const unit = floor?.units.find((u) => u.id === v.unitId);
  out.push({ label: unit?.identifier ?? 'Unit', target: v, current: true });
  return out;
}

/**
 * The view that shows one unit's card — for a `?unit=` deep link (Phase 5).
 * Searches the built scene, so a unit with no shape or on a basement level
 * (neither is in the scene) gives null and the viewer opens at the compound.
 */
export function viewForUnit(scene: Scene, unitId: string): View | null {
  if (!unitId) return null;
  for (const t of scene.towers) {
    for (const f of t.floors) {
      if (f.units.some((u) => u.id === unitId)) return { kind: 'unit', towerId: t.id, floorId: f.id, unitId };
    }
  }
  return null;
}

/**
 * The view framed on one tower — for a `?tower=` link (View in Map, design 2026-12-01). A tower that is not in the
 * built scene (deleted, or from another project) gives null and the viewer opens at the compound.
 */
export function viewForTower(scene: Scene, towerId: string): View | null {
  if (!towerId || !scene.towers.some((t) => t.id === towerId)) return null;
  return { kind: 'tower', towerId };
}

/**
 * Escape steps the viewer back — except while someone is filling in the
 * card's enquiry form: in a field, or on one of the form's buttons, Escape
 * must not close the card and lose what they typed.
 */
export function escapeKeepsCard(
  target: { tagName?: string; closest?: (selector: string) => unknown } | null,
): boolean {
  if (!target) return false;
  if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT') return true;
  return !!target.closest?.('form');
}
