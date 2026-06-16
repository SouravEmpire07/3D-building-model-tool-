import React from 'react'

// Shared plot-spec presentation so the map BottomSheet and the site-plan
// PlotPopup render plot details identically (one source of visual truth).

export function formatPrice(price: number) {
  if (price >= 10000000) return `₹${(price / 10000000).toFixed(1)} Cr`
  if (price >= 100000) return `₹${(price / 100000).toFixed(1)} L`
  return `₹${price.toLocaleString('en-IN')}`
}

export interface Spec {
  label: string
  value: string
  /** Span both columns (e.g. a full-width price row). */
  wide?: boolean
}

export function SpecCard({ label, value, wide }: Spec) {
  return (
    <div
      style={{
        background: 'var(--n-50)',
        borderRadius: 10,
        padding: '11px 13px',
        gridColumn: wide ? '1 / -1' : undefined,
        minWidth: 0,
      }}
    >
      <div
        style={{
          fontFamily: 'var(--font-body)', fontSize: 10.5, fontWeight: 600,
          letterSpacing: '0.09em', textTransform: 'uppercase', color: 'var(--n-500)',
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontFamily: 'var(--font-display)', fontWeight: 700,
          fontSize: 'clamp(17px, 4.6vw, 21px)', lineHeight: 1.05, marginTop: 4,
          color: 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        }}
      >
        {value}
      </div>
    </div>
  )
}

/** A 2-column grid of spec cards. Pass only the specs that exist. */
export function PlotSpecGrid({ specs }: { specs: Spec[] }) {
  if (specs.length === 0) return null
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
      {specs.map((s) => (
        <SpecCard key={s.label} {...s} />
      ))}
    </div>
  )
}
