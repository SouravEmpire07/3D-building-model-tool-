import type { OfficeLease, OfficeStatus } from '@/types/office';

/**
 * Lease-based status suggestions (design E1, E10). Status stays set by people;
 * this only suggests, and marks a "mismatch" the editor flags. Pure.
 */

export type Advice = { suggest: OfficeStatus; reason: string; mismatch: boolean } | null;

type LeaseFacts = Pick<OfficeLease, 'start_date' | 'end_date' | 'seats' | 'notice_given_on'>;

/** Same rule as the database seat check: no start date counts as started. */
export function isCurrentLease(l: Pick<OfficeLease, 'start_date' | 'end_date'>, today: string): boolean {
  return (!l.start_date || l.start_date <= today) && (!l.end_date || l.end_date >= today);
}

export function statusAdvice(
  status: OfficeStatus,
  seatCapacity: number | null,
  leases: LeaseFacts[],
  today: string,
): Advice {
  const current = leases.filter((l) => isCurrentLease(l, today));
  const future = leases.filter((l) => !!l.start_date && l.start_date > today && (!l.end_date || l.end_date >= l.start_date));

  if (current.length > 0) {
    if (current.some((l) => l.notice_given_on) && status !== 'notice') {
      return { suggest: 'notice', reason: 'A current lease has given notice.', mismatch: true };
    }
    // A lease with no seat count is taken to cover the whole unit.
    const full = seatCapacity === null
      || current.some((l) => l.seats === null)
      || current.reduce((s, l) => s + (l.seats ?? 0), 0) >= seatCapacity;
    if (full && (status === 'available' || status === 'reserved')) {
      return { suggest: 'occupied', reason: 'Current leases take every seat.', mismatch: true };
    }
    return null;
  }

  if (future.length > 0 && status === 'available') {
    return { suggest: 'reserved', reason: 'A signed lease starts later.', mismatch: false };
  }
  if (future.length === 0 && (status === 'occupied' || status === 'notice')) {
    return { suggest: 'available', reason: 'No current lease.', mismatch: true };
  }
  return null;
}
