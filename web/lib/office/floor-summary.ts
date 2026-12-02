import type { OfficeRentBasis, OfficeStatus } from '@/types/office';
import type { SceneFloor } from './scene';
import { OFFICE_STATUSES } from './status';

/**
 * What the hover card says about a floor (hover details, Dec 2026). Pure, and
 * built only from the scene, which already carries public facts alone — so the
 * same card is safe on the public page and the staff page.
 */
export type RentFrom = { amount: number; basis: OfficeRentBasis };

export type FloorSummary = {
  total: number;
  /** Units per status, in the fixed status order, empty statuses left out. */
  counts: { status: OfficeStatus; count: number }[];
  totalSqft: number;
  availableUnits: number;
  availableSqft: number;
  noticeUnits: number;
  /** The lowest asking rent among available units, on the basis most of them use. */
  rentFrom: RentFrom | null;
};

export function floorSummary(floor: Pick<SceneFloor, 'units' | 'tally'>): FloorSummary {
  const t = floor.tally;
  let totalSqft = 0;
  let availableSqft = 0;
  // A per-seat rent and a per-sq-ft rent cannot be compared, so each basis keeps its own lowest.
  const rents = new Map<OfficeRentBasis, { n: number; min: number }>();
  for (const u of floor.units) {
    const area = Number(u.areaSqft) || 0;
    totalSqft += area;
    if (u.status !== 'available') continue;
    availableSqft += area;
    if (u.askingRent == null) continue;
    // No basis reads as per sq ft, exactly as the unit card prints it.
    const basis: OfficeRentBasis = u.askingRentBasis === 'per_seat_month' ? 'per_seat_month' : 'per_sqft_month';
    const r = rents.get(basis);
    if (r) { r.n += 1; r.min = Math.min(r.min, u.askingRent); } else rents.set(basis, { n: 1, min: u.askingRent });
  }
  let rentFrom: RentFrom | null = null;
  let most = 0;
  for (const [basis, r] of rents) {
    if (r.n > most) { most = r.n; rentFrom = { amount: r.min, basis }; }
  }
  return {
    total: t.total,
    counts: OFFICE_STATUSES.filter((s) => t[s] > 0).map((s) => ({ status: s, count: t[s] })),
    totalSqft: Math.round(totalSqft),
    availableUnits: t.available,
    availableSqft: Math.round(availableSqft),
    noticeUnits: t.notice,
    rentFrom,
  };
}

export function rentFromLabel(r: RentFrom): string {
  return `₹${r.amount.toLocaleString('en-IN')}/${r.basis === 'per_seat_month' ? 'seat' : 'sq ft'}/month`;
}

const GAP = 16;
const EDGE = 8;

/**
 * Where the hover card goes: below-right of the pointer, flipped to the other
 * side when it would leave the box, and never outside it. All in the box's own
 * pixels.
 */
export function cardPosition(
  pointer: { x: number; y: number }, card: { w: number; h: number }, box: { w: number; h: number },
): { left: number; top: number } {
  const place = (p: number, size: number, room: number) => {
    let at = p + GAP;
    if (at + size > room - EDGE) at = p - GAP - size;
    return Math.max(EDGE, Math.min(at, room - EDGE - size));
  };
  return { left: Math.max(EDGE, place(pointer.x, card.w, box.w)), top: Math.max(EDGE, place(pointer.y, card.h, box.h)) };
}
