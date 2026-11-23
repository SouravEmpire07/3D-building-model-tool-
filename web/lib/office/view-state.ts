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
