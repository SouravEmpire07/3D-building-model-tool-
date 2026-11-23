import { STATUS_COLOR, type UnitStatus } from '@/types/db';
import type { OfficeStatus } from '@/types/office';

/**
 * Office status vocabulary. Stored separately from residential status
 * (decision 5) but drawn in the locked residential palette — no new hue.
 */
export const OFFICE_STATUSES: OfficeStatus[] = ['available', 'reserved', 'occupied', 'notice', 'blocked'];

export const OFFICE_STATUS_LABEL: Record<OfficeStatus, string> = {
  available: 'Available',
  reserved: 'Reserved',
  occupied: 'Occupied',
  notice: 'Notice given',
  blocked: 'Blocked / fit-out',
};

/**
 * Mirrors the database trigger `private.office_units_sync_unit_status`, which
 * keeps the old `units.status` honest for screens that only read that column.
 */
export const OFFICE_TO_UNIT_STATUS: Record<OfficeStatus, UnitStatus> = {
  available: 'available',
  reserved: 'negotiation',
  occupied: 'booked',
  notice: 'booked',
  blocked: 'blocked',
};

/** Each office status takes the colour of the residential status it maps to. */
export const OFFICE_STATUS_COLOR: Record<OfficeStatus, string> = {
  available: STATUS_COLOR[OFFICE_TO_UNIT_STATUS.available],
  reserved: STATUS_COLOR[OFFICE_TO_UNIT_STATUS.reserved],
  occupied: STATUS_COLOR[OFFICE_TO_UNIT_STATUS.occupied],
  notice: STATUS_COLOR[OFFICE_TO_UNIT_STATUS.notice],
  blocked: STATUS_COLOR[OFFICE_TO_UNIT_STATUS.blocked],
};

/** "Notice given" is occupied red with diagonal hatching (decision 11). */
export const OFFICE_STATUS_HATCHED: Record<OfficeStatus, boolean> = {
  available: false,
  reserved: false,
  occupied: false,
  notice: true,
  blocked: false,
};

/** How many units on a floor are in each status. */
export type Tally = Record<OfficeStatus, number> & { total: number };

export function floorTally(statuses: OfficeStatus[]): Tally {
  const t: Tally = { available: 0, reserved: 0, occupied: 0, notice: 0, blocked: 0, total: 0 };
  for (const s of statuses) {
    t[s] += 1;
    t.total += 1;
  }
  return t;
}

/**
 * The "tint by availability" colour of a floor plate: green when at least a
 * third is available, amber when some is, occupied red when none is, and
 * blocked grey when the whole floor is out of use (fit-out, refurbishment).
 */
export function floorTint(t: Tally): string | null {
  if (t.total === 0) return null;
  if (t.blocked === t.total) return OFFICE_STATUS_COLOR.blocked;
  if (t.available === 0) return OFFICE_STATUS_COLOR.occupied;
  if (t.available / t.total < 0.34) return OFFICE_STATUS_COLOR.reserved;
  return OFFICE_STATUS_COLOR.available;
}
