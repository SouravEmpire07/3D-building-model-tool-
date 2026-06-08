'use client'

import { useMemo } from 'react'
import type { SitePlanPlot } from './PlotPolygon'

interface Props {
  plots: SitePlanPlot[]
  selectedPhases: string[]
  selectedSizes: string[]
  selectedFacings: string[]
  onPhaseChange: (phases: string[]) => void
  onSizeChange: (sizes: string[]) => void
  onFacingChange: (facings: string[]) => void
}

export default function FilterBar({
  plots,
  selectedPhases,
  selectedSizes,
  selectedFacings,
  onPhaseChange,
  onSizeChange,
  onFacingChange,
}: Props) {
  const phases = useMemo(() => {
    const seen = new Set<string>()
    plots.forEach((p) => { if (p.phase_name) seen.add(p.phase_name) })
    return Array.from(seen).sort()
  }, [plots])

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

  function togglePhase(phase: string) {
    onPhaseChange(
      selectedPhases.includes(phase)
        ? selectedPhases.filter((p) => p !== phase)
        : [...selectedPhases, phase]
    )
  }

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

  const hasFilters = selectedPhases.length > 0 || selectedSizes.length > 0 || selectedFacings.length > 0

  if (phases.length <= 1 && sizes.length === 0 && facings.length === 0) return null

  const chipStyle = (active: boolean) => ({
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
  } as React.CSSProperties)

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

      {/* Phase chips — only shown when there are 2+ phases */}
      {phases.length >= 2 && (
        <div className="flex flex-wrap gap-1.5">
          {phases.map((phase) => (
            <button
              key={phase}
              onClick={() => togglePhase(phase)}
              style={chipStyle(selectedPhases.includes(phase))}
            >
              {phase}
            </button>
          ))}
        </div>
      )}

      {phases.length >= 2 && (sizes.length > 0 || facings.length > 0) && (
        <span style={{ color: 'var(--n-300)', userSelect: 'none' }}>|</span>
      )}

      {sizes.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {sizes.map((size) => (
            <button
              key={size}
              onClick={() => toggleSize(size)}
              style={chipStyle(selectedSizes.includes(size))}
            >
              {size} ft
            </button>
          ))}
        </div>
      )}

      {sizes.length > 0 && facings.length > 0 && (
        <span style={{ color: 'var(--n-300)', userSelect: 'none' }}>|</span>
      )}

      {facings.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {facings.map((facing) => (
            <button
              key={facing}
              onClick={() => toggleFacing(facing)}
              style={chipStyle(selectedFacings.includes(facing))}
            >
              {facing}
            </button>
          ))}
        </div>
      )}

      {hasFilters && (
        <button
          onClick={() => { onPhaseChange([]); onSizeChange([]); onFacingChange([]) }}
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
