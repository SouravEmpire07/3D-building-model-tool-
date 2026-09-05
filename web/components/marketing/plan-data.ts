/**
 * The fictional plotted layout drawn across the BookSFT marketing page.
 * One source of geometry for the dark ambient hero and the light interactive
 * demo, so the page reads as a single continuous survey drawing.
 *
 * ViewBox is 1000 × 640. Numbering starts at 31 so plot 42 — the one the copy
 * quotes ("Is 42 still open?") — sits in the middle band, in plain view.
 */

export type PlanStatus = 'available' | 'booked' | 'sold' | 'negotiation'

export interface Parcel {
  n: number
  x: number
  y: number
  w: number
  h: number
  status: PlanStatus
}

// Wide-format sheet: 10 plot columns per band, so the drawing renders short
// relative to its width (the owner wants full width without a tall map).
export const PLAN_W = 1220
export const PLAN_H = 640

/** Locked status colours (same as the product). */
export const STATUS_COLOR: Record<PlanStatus, string> = {
  available: '#22c55e',
  booked: '#ef4444',
  sold: '#7f1d1d',
  negotiation: '#f59e0b',
}

export const STATUS_LABEL: Record<PlanStatus, string> = {
  available: 'Available',
  booked: 'Booked',
  sold: 'Sold',
  negotiation: 'Negotiation',
}

function band(startN: number, y: number, h: number, xs: number[], widths: number[], statuses: PlanStatus[]): Parcel[] {
  return xs.map((x, i) => ({ n: startN + i, x, y, w: widths[i], h, status: statuses[i] }))
}

// Band heights: north 64+118=182 (road), middle pair 232–346–460 back-to-back,
// south 512+110=622 inside the 640 frame.

// Three residential bands separated by 9m roads, a park on the south-east.
// Widths vary the way real layouts do (30×40s with the odd 40×60 corner site).
const COLS = [64, 174, 284, 394, 504, 614, 724, 834, 944, 1054]
const W10 = [102, 102, 102, 102, 102, 102, 102, 102, 102, 102]

export const PARCELS: Parcel[] = [
  // North band — plots 31–40
  ...band(
    31, 64, 118,
    COLS, W10,
    ['sold', 'available', 'available', 'booked', 'available', 'sold', 'available', 'available', 'booked', 'available'],
  ),
  // Middle band, north-facing — plots 41–50 (42 lives here)
  ...band(
    41, 232, 114,
    COLS, W10,
    ['available', 'available', 'sold', 'available', 'negotiation', 'available', 'booked', 'available', 'available', 'sold'],
  ),
  // Middle band, south-facing (back-to-back, shared rear boundary) — plots 51–60
  ...band(
    51, 346, 114,
    COLS, W10,
    ['available', 'booked', 'available', 'negotiation', 'sold', 'available', 'available', 'available', 'sold', 'available'],
  ),
  // South band — plots 61–68, park takes the east end
  ...band(
    61, 512, 110,
    COLS.slice(0, 8), W10.slice(0, 8),
    ['available', 'booked', 'available', 'available', 'sold', 'available', 'available', 'available'],
  ),
]

/** The park parcel (drawn separately — hatched, never for sale). */
export const PARK = { x: 944, y: 512, w: 212, h: 110 }

/** Horizontal roads between the bands (y, height). */
export const ROADS = [
  { y: 182, h: 50 },
  { y: 460, h: 52 },
]

/**
 * Deterministic plot facts for the demo cards and detail popup — believable
 * 30×40-class sites. Not random: the same plot always says the same thing.
 */
export function plotMeta(n: number): {
  dims: string
  facing: string
  price: string
  areaSqft: number
  rate: number
  corner: boolean
} {
  const dims = n % 7 === 0 ? '30 × 50' : n % 5 === 0 ? '40 × 60' : '30 × 40'
  const facing = ['East', 'North', 'West', 'South'][n % 4]
  const areaSqft = dims === '30 × 40' ? 1200 : dims === '30 × 50' ? 1500 : 2400
  const rate = 2350 + (n % 6) * 90 // ₹/sqft
  const lakhs = (areaSqft * rate) / 100000
  const corner = n % 10 === 1 || n % 10 === 0
  return { dims, facing, price: `₹${lakhs.toFixed(1)} L`, areaSqft, rate, corner }
}

/** The ambient status flips the hero cycles through, in order. */
export const HERO_FLIPS: Array<{ n: number; to: PlanStatus }> = [
  { n: 42, to: 'booked' },
  { n: 51, to: 'negotiation' },
  { n: 36, to: 'sold' },
  { n: 42, to: 'available' },
  { n: 58, to: 'booked' },
  { n: 51, to: 'sold' },
  { n: 45, to: 'booked' },
  { n: 36, to: 'available' },
  { n: 58, to: 'available' },
  { n: 45, to: 'available' },
]
