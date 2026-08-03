// Shared helpers for plot ownership (landlords) — INTERNAL admin metadata,
// never rendered on public pages.

// Default colours cycled for newly created landlords — deliberately distinct
// from the locked plot-status palette so ownership fills never read as
// availability (#22c55e / #ef4444 / #7f1d1d / #9ca3af / #f59e0b).
export const LANDLORD_COLORS = [
  '#6366f1', '#0ea5e9', '#14b8a6', '#a855f7', '#ec4899',
  '#f97316', '#84cc16', '#06b6d4', '#8b5cf6', '#d946ef',
]

export function nextLandlordColor(existing: { color: string }[]): string {
  const used = new Set(existing.map((l) => l.color.toLowerCase()))
  return (
    LANDLORD_COLORS.find((c) => !used.has(c)) ??
    LANDLORD_COLORS[existing.length % LANDLORD_COLORS.length]
  )
}

// Fill colour for plots with no assigned landlord.
export const UNASSIGNED_FILL = '#94a3b8'
