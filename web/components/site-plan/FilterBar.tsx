'use client'

import { useEffect, useRef, useState, memo } from 'react'

// Shared, controlled filter bar used by BOTH the map's site-plan overlay
// (components/map/SitePlanLayer.tsx) and the dedicated site-plan view
// (components/site-plan/SitePlanViewer.tsx). Status / Size / Facing are all
// rendered as themed dropdowns; a legend shows live status counts. The whole
// cluster collapses to a compact "Filters" pill (minimised, never fully hidden).

export const STATUS_COLOR: Record<string, string> = {
  available: '#22c55e',
  booked: '#ef4444',
  blocked: '#9ca3af',
}
export const STATUS_LABEL: Record<string, string> = {
  available: 'Available',
  booked: 'Booked',
  blocked: 'Blocked',
}

// Canonical compass order so the Facing dropdown is always sorted sensibly.
export const FACING_ORDER = [
  'North', 'North-East', 'East', 'South-East',
  'South', 'South-West', 'West', 'North-West',
]

export type StatusCounts = {
  available: number
  booked: number
  blocked: number
  total: number
}

export function formatDimensionLabel(key: string): string {
  return `${key.replace('x', ' x ')} ft`
}

export function sortFacings(facings: string[]): string[] {
  return [...facings].sort(
    (a, b) => FACING_ORDER.indexOf(a) - FACING_ORDER.indexOf(b)
  )
}

interface FilterBarProps {
  phases?: string[]
  sizes: string[]
  facings: string[]
  activePhase?: string
  activeStatus: string
  activeSize: string
  activeFacing: string
  onPhaseChange?: (v: string) => void
  onStatusChange: (v: string) => void
  onSizeChange: (v: string) => void
  onFacingChange: (v: string) => void
  counts: StatusCounts
}

function FilterBar({
  phases = [],
  sizes,
  facings,
  activePhase = 'all',
  activeStatus,
  activeSize,
  activeFacing,
  onPhaseChange,
  onStatusChange,
  onSizeChange,
  onFacingChange,
  counts,
}: FilterBarProps) {
  // Start collapsed on mobile so the map/site plan isn't covered on entry; the
  // Filters button opens it. Desktop keeps filters expanded.
  const [collapsed, setCollapsed] = useState(() => typeof window !== 'undefined' && window.innerWidth < 768)
  const [isMobile, setIsMobile] = useState(false)

  useEffect(() => {
    setIsMobile(window.innerWidth < 768)
    const handleResize = () => setIsMobile(window.innerWidth < 768)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  const labelStyle: React.CSSProperties = {
    fontFamily: 'var(--font-body)', fontSize: 11, fontWeight: 500,
    letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--n-400)',
    flexShrink: 0,
  }

  const statusOptions: DropdownOption[] = [
    { value: 'all', label: 'All' },
    ...(['available', 'booked', 'blocked'] as const).map((s) => ({
      value: s, label: STATUS_LABEL[s], color: STATUS_COLOR[s],
    })),
  ]
  const sizeOptions: DropdownOption[] = [
    { value: 'all', label: 'All sizes' },
    ...sizes.map((d) => ({ value: d, label: formatDimensionLabel(d) })),
  ]
  const phaseOptions: DropdownOption[] = [
    { value: 'all', label: 'All phases' },
    ...phases.map((p) => ({ value: p, label: p })),
  ]
  const facingOptions: DropdownOption[] = [
    { value: 'all', label: 'All facings' },
    ...sortFacings(facings).map((f) => ({ value: f, label: f })),
  ]

  const anyActive = activePhase !== 'all' || activeStatus !== 'all' || activeSize !== 'all' || activeFacing !== 'all'

  return (
    <div
      style={{
        position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10,
        pointerEvents: 'none',
        display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between',
        gap: isMobile ? 8 : '8px 10px',
        padding: isMobile ? '8px 12px' : '10px 14px',
        flexWrap: isMobile ? 'wrap' : 'nowrap',
      }}
    >
      {/* Controls cluster */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          pointerEvents: 'auto',
          display: 'flex',
          alignItems: isMobile ? 'stretch' : 'center',
          gap: isMobile ? 8 : '8px 10px',
          padding: collapsed ? (isMobile ? '6px 8px' : '6px 8px') : (isMobile ? '8px 10px' : '8px 12px'),
          background: 'rgba(246,243,237,0.94)',
          backdropFilter: 'blur(8px)',
          border: '1px solid var(--n-100)',
          borderRadius: 10,
          boxShadow: 'var(--shadow-md)',
          flexWrap: 'wrap',
          flexDirection: isMobile && !collapsed ? 'column' : 'row',
          width: isMobile && !collapsed ? '100%' : 'auto',
        }}
      >
        <button
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Show filters' : 'Hide filters'}
          style={{
            display: 'flex', alignItems: 'center', gap: 6,
            background: 'none', border: 'none', padding: '2px 4px', cursor: 'pointer',
            fontFamily: 'var(--font-body)', fontSize: 11, fontWeight: 600,
            letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--ink)',
            flexShrink: 0,
          }}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 5h18l-7 8v6l-4 2v-8z" />
          </svg>
          Filters
          {collapsed && anyActive && (
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--indian-red)' }} />
          )}
        </button>

        {!collapsed && (
          <>
            <Divider />
            {phases.length >= 1 && onPhaseChange && (
              <Group label="Phase" labelStyle={labelStyle}>
                <FilterDropdown label="Filter by phase" options={phaseOptions} value={activePhase} onChange={onPhaseChange} />
              </Group>
            )}
            <Group label="Status" labelStyle={labelStyle}>
              <FilterDropdown label="Filter by status" options={statusOptions} value={activeStatus} onChange={onStatusChange} />
            </Group>
            {sizes.length >= 1 && (
              <Group label="Size" labelStyle={labelStyle}>
                <FilterDropdown label="Filter by size" options={sizeOptions} value={activeSize} onChange={onSizeChange} />
              </Group>
            )}
            {facings.length >= 1 && (
              <Group label="Facing" labelStyle={labelStyle}>
                <FilterDropdown label="Filter by facing" options={facingOptions} value={activeFacing} onChange={onFacingChange} />
              </Group>
            )}
            {anyActive && (
              <button
                onClick={() => { onPhaseChange?.('all'); onStatusChange('all'); onSizeChange('all'); onFacingChange('all') }}
                style={{
                  background: 'none', border: 'none', cursor: 'pointer', padding: '2px 4px',
                  fontFamily: 'var(--font-body)', fontSize: 11, color: 'var(--n-500)',
                  textDecoration: 'underline', flexShrink: 0,
                }}
              >
                Reset
              </button>
            )}
          </>
        )}
      </div>

      {/* Legend */}
      {!isMobile && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          style={{
            pointerEvents: 'auto',
            display: 'flex',
            alignItems: 'center',
            gap: '6px 12px',
            padding: '8px 12px',
            background: 'rgba(246,243,237,0.94)',
            backdropFilter: 'blur(8px)',
            border: '1px solid var(--n-100)',
            borderRadius: 10,
            boxShadow: 'var(--shadow-md)',
            flexWrap: 'wrap',
          }}
        >
          {(['available', 'booked', 'blocked'] as const).map((s) => (
            <span key={s} style={{ display: 'flex', alignItems: 'center', gap: 5, fontFamily: 'var(--font-body)', fontSize: 12, color: 'var(--n-600)' }}>
              <span style={{ width: 9, height: 9, borderRadius: '50%', background: STATUS_COLOR[s] }} />
              {STATUS_LABEL[s]}
              <b style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)' }}>{counts[s]}</b>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

function Divider() {
  return <span style={{ width: 1, alignSelf: 'stretch', background: 'var(--n-200)', flexShrink: 0 }} />
}

function Group({ label, labelStyle, children }: { label: string; labelStyle: React.CSSProperties; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
      <span style={labelStyle}>{label}</span>
      {children}
    </div>
  )
}

type DropdownOption = { value: string; label: string; color?: string }

// Custom select styled to the site's pill/popover aesthetic; native <select>
// option lists can't be themed, so we roll our own lightweight dropdown.
function FilterDropdown({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: DropdownOption[]
  value: string
  onChange: (v: string) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const selected = options.find((o) => o.value === value) ?? options[0]

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={ref} style={{ position: 'relative', flexShrink: 0 }}>
      <button
        aria-label={label}
        onClick={() => setOpen((o) => !o)}
        style={{
          display: 'flex', alignItems: 'center', gap: 6,
          fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: 500,
          padding: '5px 10px', borderRadius: 99,
          border: '1px solid var(--n-200)', background: 'var(--surface)',
          color: 'var(--ink)', cursor: 'pointer', whiteSpace: 'nowrap',
        }}
      >
        {selected.color && (
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: selected.color }} />
        )}
        {selected.label}
        <span style={{ color: 'var(--n-400)', fontSize: 10 }}>▾</span>
      </button>

      {open && (
        <div
          style={{
            position: 'absolute', top: 'calc(100% + 6px)', left: 0, zIndex: 50,
            minWidth: 150, padding: 4,
            background: 'var(--surface)', borderRadius: 8,
            border: '1px solid var(--n-100)', boxShadow: 'var(--shadow-lg)',
          }}
        >
          {options.map((o) => {
            const active = o.value === value
            return (
              <button
                key={o.value}
                onClick={() => { onChange(o.value); setOpen(false) }}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, width: '100%',
                  fontFamily: 'var(--font-body)', fontSize: 12, textAlign: 'left',
                  padding: '7px 9px', borderRadius: 5, border: 'none', cursor: 'pointer',
                  background: active ? 'var(--n-100)' : 'transparent',
                  color: 'var(--ink)', fontWeight: active ? 600 : 400,
                }}
                onMouseEnter={(e) => { if (!active) (e.currentTarget as HTMLElement).style.background = 'var(--n-50)' }}
                onMouseLeave={(e) => { if (!active) (e.currentTarget as HTMLElement).style.background = 'transparent' }}
              >
                {o.color && <span style={{ width: 8, height: 8, borderRadius: '50%', background: o.color }} />}
                {o.label}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default memo(FilterBar)
