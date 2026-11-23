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
