import { floorTint, type Tally } from '@/lib/office/status';

export const PLATE = '#c3c9d2';
export const ROOF = '#d6dbe2';
export const SELECT = '#38b6ff';
/** Under a flattened plan: unit fills are translucent, so the base must be neutral or every status colour shifts. */
export const PLAN_BASE = '#fbf8f3';

/** Fill of one floor plate. */
export function plateFill(o: { isSel: boolean; isTop: boolean; planMix: number; tint: boolean; tally: Tally }): string {
  if (o.isSel) return o.planMix > 0.02 ? PLAN_BASE : SELECT;
  const base = o.isTop ? ROOF : PLATE;
  return o.tint ? floorTint(o.tally) ?? base : base;
}
