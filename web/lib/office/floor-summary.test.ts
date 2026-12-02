import { describe, expect, it } from 'vitest';
import { cardPosition, floorSummary, rentFromLabel } from './floor-summary';
import type { SceneUnit } from './scene';
import { floorTally } from './status';

const unit = (over: Partial<SceneUnit>): SceneUnit => ({
  id: 'u', identifier: 'A-0101', status: 'available', poly: [], areaSqft: 1000, unitType: 'suite',
  seatCapacity: null, askingRent: null, askingRentBasis: null, askingDeposit: null, availableFrom: null, fitOut: null,
  ...over,
});
const floor = (units: SceneUnit[]) => ({ units, tally: floorTally(units.map((u) => u.status)) });

describe('floorSummary', () => {
  it('reports an empty floor', () => {
    expect(floorSummary(floor([]))).toEqual({
      total: 0, counts: [], totalSqft: 0, availableUnits: 0, availableSqft: 0, noticeUnits: 0, rentFrom: null,
    });
  });

  it('counts units by status in the fixed status order, leaving out empty ones', () => {
    const s = floorSummary(floor([
      unit({ status: 'occupied' }), unit({ status: 'available' }), unit({ status: 'occupied' }), unit({ status: 'notice' }),
    ]));
    expect(s.total).toBe(4);
    expect(s.counts).toEqual([
      { status: 'available', count: 1 }, { status: 'occupied', count: 2 }, { status: 'notice', count: 1 },
    ]);
    expect(s.noticeUnits).toBe(1);
  });

  it('adds up the whole area and the available area, rounded', () => {
    const s = floorSummary(floor([
      unit({ status: 'available', areaSqft: 1200.4 }), unit({ status: 'available', areaSqft: 800.4 }),
      unit({ status: 'occupied', areaSqft: 500 }),
    ]));
    expect(s.totalSqft).toBe(2501);
    expect(s.availableUnits).toBe(2);
    expect(s.availableSqft).toBe(2001);
  });

  it('gives the lowest asking rent among AVAILABLE units only', () => {
    const s = floorSummary(floor([
      unit({ status: 'occupied', askingRent: 40, askingRentBasis: 'per_sqft_month' }),
      unit({ status: 'available', askingRent: 95, askingRentBasis: 'per_sqft_month' }),
      unit({ status: 'available', askingRent: 80, askingRentBasis: 'per_sqft_month' }),
      unit({ status: 'available' }),
    ]));
    expect(s.rentFrom).toEqual({ amount: 80, basis: 'per_sqft_month' });
  });

  it('never compares a per-seat rent with a per-sq-ft rent: the basis most available units use wins', () => {
    const s = floorSummary(floor([
      unit({ status: 'available', askingRent: 9000, askingRentBasis: 'per_seat_month' }),
      unit({ status: 'available', askingRent: 8000, askingRentBasis: 'per_seat_month' }),
      unit({ status: 'available', askingRent: 70, askingRentBasis: 'per_sqft_month' }),
    ]));
    expect(s.rentFrom).toEqual({ amount: 8000, basis: 'per_seat_month' });
  });

  it('reads a rent with no basis as per sq ft, as the unit card does', () => {
    const s = floorSummary(floor([unit({ status: 'available', askingRent: 60, askingRentBasis: null })]));
    expect(s.rentFrom).toEqual({ amount: 60, basis: 'per_sqft_month' });
  });
});

describe('rentFromLabel', () => {
  it('formats in Indian digits with the basis', () => {
    expect(rentFromLabel({ amount: 125000, basis: 'per_seat_month' })).toBe('₹1,25,000/seat/month');
    expect(rentFromLabel({ amount: 80, basis: 'per_sqft_month' })).toBe('₹80/sq ft/month');
  });
});

describe('cardPosition', () => {
  const box = { w: 800, h: 600 };
  const card = { w: 200, h: 120 };

  it('sits below-right of the pointer when there is room', () => {
    expect(cardPosition({ x: 100, y: 100 }, card, box)).toEqual({ left: 116, top: 116 });
  });

  it('flips to the left of the pointer near the right edge', () => {
    expect(cardPosition({ x: 700, y: 100 }, card, box)).toEqual({ left: 484, top: 116 });
  });

  it('flips above the pointer near the bottom edge', () => {
    expect(cardPosition({ x: 100, y: 550 }, card, box)).toEqual({ left: 116, top: 414 });
  });

  it('never leaves the box, even when the card is larger than the room on both sides', () => {
    expect(cardPosition({ x: 10, y: 10 }, { w: 900, h: 700 }, box)).toEqual({ left: 8, top: 8 });
  });
});
