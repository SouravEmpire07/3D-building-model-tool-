'use client'

import { useMemo } from 'react'
import type { SitePlanPlot } from './PlotPolygon'

interface Props {
  plots: SitePlanPlot[]
  selectedSizes: string[]
  selectedFacings: string[]
  onSizeChange: (sizes: string[]) => void
  onFacingChange: (facings: string[]) => void
}

export default function FilterBar({
  plots,
  selectedSizes,
  selectedFacings,
  onSizeChange,
  onFacingChange,
}: Props) {
  const sizes = useMemo(() => {
    const seen = new Set<string>()
    plots.forEach((p) => {
      if (p.width_ft && p.depth_ft) seen.add(`${p.width_ft}x${p.depth_ft}`)
    })
    return Array.from(seen).sort((a, b) => {
      const [aw, ad] = a.split('x').map(Number)
      const [bw, bd] = b.split('x').map(Number)
      return aw * ad - bw * bd
    })
  }, [plots])

  const facings = useMemo(() => {
    const seen = new Set<string>()
    plots.forEach((p) => { if (p.facing) seen.add(p.facing) })
    return Array.from(seen).sort()
  }, [plots])

  function toggleSize(size: string) {
    onSizeChange(
      selectedSizes.includes(size)
        ? selectedSizes.filter((s) => s !== size)
        : [...selectedSizes, size]
    )
  }

  function toggleFacing(facing: string) {
    onFacingChange(
      selectedFacings.includes(facing)
        ? selectedFacings.filter((f) => f !== facing)
        : [...selectedFacings, facing]
    )
  }

  const hasFilters = selectedSizes.length > 0 || selectedFacings.length > 0

  if (sizes.length === 0 && facings.length === 0) return null

  return (
    <div
      className="flex flex-wrap items-center gap-2 px-4 py-2.5 min-h-[44px]"
      style={{ background: 'var(--paper)', borderBottom: '1px solid var(--n-100)' }}
    >
      <span
        className="shrink-0"
        style={{ fontSize: 11, fontFamily: 'var(--font-body)', fontWeight: 500, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--n-500)' }}
      >
        Filter
      </span>

      {sizes.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {sizes.map((size) => {
            const active = selectedSizes.includes(size)
            return (
              <button
                key={size}
                onClick={() => toggleSize(size)}
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  fontWeight: 500,
                  padding: '6px 13px',
                  borderRadius: 999,
                  border: `1px solid ${active ? 'var(--forest-green)' : 'var(--n-300)'}`,
                  background: active ? 'var(--forest-green)' : 'var(--surface)',
                  color: active ? '#fff' : 'var(--n-600)',
                  cursor: 'pointer',
                  transition: 'all .15s',
                }}
              >
                {size} ft
              </button>
            )
          })}
        </div>
      )}

      {sizes.length > 0 && facings.length > 0 && (
        <span style={{ color: 'var(--n-300)', userSelect: 'none' }}>|</span>
      )}

      {facings.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {facings.map((facing) => {
            const active = selectedFacings.includes(facing)
            return (
              <button
                key={facing}
                onClick={() => toggleFacing(facing)}
                style={{
                  fontFamily: 'var(--font-body)',
                  fontSize: 13,
                  fontWeight: 500,
                  padding: '6px 13px',
                  borderRadius: 999,
                  border: `1px solid ${active ? 'var(--forest-green)' : 'var(--n-300)'}`,
                  background: active ? 'var(--forest-green)' : 'var(--surface)',
                  color: active ? '#fff' : 'var(--n-600)',
                  cursor: 'pointer',
                  transition: 'all .15s',
                }}
              >
                {facing}
              </button>
            )
          })}
        </div>
      )}

      {hasFilters && (
        <button
          onClick={() => { onSizeChange([]); onFacingChange([]) }}
          className="ml-auto shrink-0"
          style={{ fontSize: 12, color: 'var(--n-500)', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline', transition: 'color .15s' }}
          onMouseEnter={(e) => { (e.target as HTMLElement).style.color = 'var(--ink)' }}
          onMouseLeave={(e) => { (e.target as HTMLElement).style.color = 'var(--n-500)' }}
        >
          Clear all
        </button>
      )}
    </div>
  )
}
