import type { FloorKind } from '@/types/db';

/**
 * Levels, labels and months — the small facts the Structure layer keeps
 * agreeing on.
 *
 * BASEMENT AND GROUND ARE LEVELS, NOT KINDS. `floors.kind` says what a floor
 * is FOR (residential / amenity / parking / refuge); `floors.level` says where
 * it is in the stack. Level 0 is the ground floor, negative levels are
 * basements. A basement car park is therefore level -1, kind `parking` — two
 * separate facts, and the reason there is no 'basement' kind to pick.
 */

/** Level 0 is G, -1 is B1, -2 is B2. Everything above is its own number. */
export function levelLabel(level: number): string {
  if (level === 0) return 'G';
  if (level < 0) return `B${Math.abs(level)}`;
  return String(level);
}

export const isBasement = (level: number) => level < 0;

/**
 * What a new range of levels is probably for. Below ground is parking far more
 * often than anything else, so a range that is entirely negative offers that —
 * the control still shows it, so it is a default, never a decision made behind
 * the owner's back.
 */
export function suggestedKind(from: number, to: number): FloorKind {
  return Math.max(from, to) < 0 ? 'parking' : 'residential';
}

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export const MONTH_NAMES = MONTHS;

/** 'YYYY-MM-01' → { year, month } (1-12), or null for anything unparseable. */
export function splitMonth(date: string | null | undefined): { year: number; month: number } | null {
  if (!date) return null;
  const m = /^(\d{4})-(\d{2})/.exec(date);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  if (!year || month < 1 || month > 12) return null;
  return { year, month };
}

/** { year, month } → the first of that month, which is what the column stores. */
export function joinMonth(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}-01`;
}

/** 'Dec 2027'. Empty string when there is no date — never 'Invalid Date'. */
export function monthLabel(date: string | null | undefined): string {
  const parts = splitMonth(date);
  return parts ? `${MONTHS[parts.month - 1]} ${parts.year}` : '';
}
