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
    <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 bg-white border-b border-neutral-200 min-h-[44px]">
      <span className="text-[10px] font-semibold text-neutral-400 uppercase tracking-widest shrink-0">
        Filter
      </span>

      {sizes.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {sizes.map((size) => (
            <button
              key={size}
              onClick={() => toggleSize(size)}
              className={`px-2.5 py-1 text-xs rounded-full border transition-colors ${
                selectedSizes.includes(size)
                  ? 'bg-neutral-900 text-white border-neutral-900'
                  : 'bg-white text-neutral-600 border-neutral-300 hover:border-neutral-500'
              }`}
            >
              {size} ft
            </button>
          ))}
        </div>
      )}

      {sizes.length > 0 && facings.length > 0 && (
        <span className="text-neutral-300 select-none">|</span>
      )}

      {facings.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {facings.map((facing) => (
            <button
              key={facing}
              onClick={() => toggleFacing(facing)}
              className={`px-2.5 py-1 text-xs rounded-full border transition-colors ${
                selectedFacings.includes(facing)
                  ? 'bg-neutral-900 text-white border-neutral-900'
                  : 'bg-white text-neutral-600 border-neutral-300 hover:border-neutral-500'
              }`}
            >
              {facing}
            </button>
          ))}
        </div>
      )}

      {hasFilters && (
        <button
          onClick={() => { onSizeChange([]); onFacingChange([]) }}
          className="ml-auto text-xs text-neutral-400 hover:text-neutral-700 underline transition-colors shrink-0"
        >
          Clear all
        </button>
      )}
    </div>
  )
}
