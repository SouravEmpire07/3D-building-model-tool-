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
  sold: '#7f1d1d',
  blocked: '#9ca3af',
  negotiation: '#f59e0b',
}
export const STATUS_LABEL: Record<string, string> = {
  available: 'Available',
  booked: 'Booked',
  sold: 'Sold',
  blocked: 'Blocked',
  negotiation: 'Negotiation',
}

// Canonical compass order so the Facing dropdown is always sorted sensibly.
export const FACING_ORDER = [
  'North', 'North-East', 'East', 'South-East',
  'South', 'South-West', 'West', 'North-West',
]

export type StatusCounts = {
  available: number
  booked: number
  sold: number
  blocked: number
  negotiation: number
  total: number
}

export function formatDimensionLabel(key: string): string {
  return `${key.replace('x', ' x ')} ft`
}

// Area (sqft) is grouped into fixed 250-sqft bands ANCHORED AT 0 so the ranges
// stay stable and aligned (0–250, 251–500, 501–750, …) regardless of which plots
// exist; only bands that actually contain plots are shown in the dropdown. A
// band's "key" is its 0-based index as a string ('0','1',…); 'all' = no filter.
export const AREA_STEP = 250

export function areaBucketKey(area: number | null | undefined): string | null {
  const n = Number(area)
  if (area == null || !Number.isFinite(n) || n <= 0) return null
  return String(Math.ceil(n / AREA_STEP) - 1)
}

export function formatAreaBucketLabel(key: string): string {
  const b = Number(key)
  const lower = b <= 0 ? 0 : b * AREA_STEP + 1
  const upper = (b + 1) * AREA_STEP
  return `${lower.toLocaleString('en-IN')}–${upper.toLocaleString('en-IN')} sqft`
}

export function sortAreaBuckets(keys: string[]): string[] {
  return [...keys].sort((a, b) => Number(a) - Number(b))
}

// Price (₹) uses a real range slider rather than buckets. The track runs from 0
// to a "nice" ceiling — the max plot price rounded up to a clean step — so the
// thumbs always land on round values. Labels use Indian short form (L/Cr); the
// full ₹ figure is too long for the pill/track (detail views keep full precision).
function nicePriceStep(maxPrice: number): number {
  if (maxPrice >= 1e7) return 5e5   // ≥ ₹1 Cr  → ₹5 L steps
  if (maxPrice >= 1e6) return 1e5   // ≥ ₹10 L  → ₹1 L steps
  if (maxPrice >= 1e5) return 1e4   // ≥ ₹1 L   → ₹10 K steps
  return 1e3                         // smaller  → ₹1 K steps
}

export function priceScale(rawMax: number): { ceil: number; step: number } {
  if (!Number.isFinite(rawMax) || rawMax <= 0) return { ceil: 0, step: 1 }
  const step = nicePriceStep(rawMax)
  return { ceil: Math.ceil(rawMax / step) * step, step }
}

export function formatPriceShort(n: number): string {
  if (!Number.isFinite(n)) return '—'
  if (n >= 1e7) return `₹${trimZeros((n / 1e7).toFixed(2))} Cr`
  if (n >= 1e5) return `₹${trimZeros((n / 1e5).toFixed(2))} L`
  if (n >= 1e3) return `₹${Math.round(n / 1e3)}K`
  return `₹${Math.round(n)}`
}

function trimZeros(s: string): string {
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s
}

export function sortFacings(facings: string[]): string[] {
  return [...facings].sort(
    (a, b) => FACING_ORDER.indexOf(a) - FACING_ORDER.indexOf(b)
  )
}

interface FilterBarProps {
  phases?: string[]
  sizes: string[]
  areas?: string[]
  facings: string[]
  activePhase?: string
  activeStatus: string
  activeSize: string
  activeArea?: string
  activeFacing: string
  // Price range slider: ceil/step come from the data (see priceScale); priceRange
  // is the live [min, max] selection. [0, Infinity] / max >= ceil means "no filter".
  priceCeil?: number
  priceStep?: number
  priceRange?: [number, number]
  onPhaseChange?: (v: string) => void
  onStatusChange: (v: string) => void
  onSizeChange: (v: string) => void
  onAreaChange?: (v: string) => void
  onFacingChange: (v: string) => void
  onPriceRangeChange?: (range: [number, number]) => void
  counts: StatusCounts
}

function FilterBar({
  phases = [],
  sizes,
  areas = [],
  facings,
  activePhase = 'all',
  activeStatus,
  activeSize,
  activeArea = 'all',
  activeFacing,
  priceCeil = 0,
  priceStep = 1,
  priceRange = [0, Infinity],
  onPhaseChange,
  onStatusChange,
  onSizeChange,
  onAreaChange,
  onFacingChange,
  onPriceRangeChange,
  counts,
}: FilterBarProps) {
  // Start collapsed on EVERY viewport so the plan/map lands unobstructed;
  // the Filters pill expands it on demand.
  const [collapsed, setCollapsed] = useState(true)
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
    ...(['available', 'booked', 'sold', 'blocked', 'negotiation'] as const).map((s) => ({
      value: s, label: STATUS_LABEL[s], color: STATUS_COLOR[s],
    })),
  ]
  const sizeOptions: DropdownOption[] = [
    { value: 'all', label: 'All sizes' },
    ...sizes.map((d) => ({ value: d, label: formatDimensionLabel(d) })),
  ]
  const areaOptions: DropdownOption[] = [
    { value: 'all', label: 'All areas' },
    ...sortAreaBuckets(areas).map((k) => ({ value: k, label: formatAreaBucketLabel(k) })),
  ]
  const phaseOptions: DropdownOption[] = [
    { value: 'all', label: 'All phases' },
    ...phases.map((p) => ({ value: p, label: p })),
  ]
  const facingOptions: DropdownOption[] = [
    { value: 'all', label: 'All facings' },
    ...sortFacings(facings).map((f) => ({ value: f, label: f })),
  ]

  const priceActive = priceCeil > 0 && (priceRange[0] > 0 || priceRange[1] < priceCeil)
  const anyActive = activePhase !== 'all' || activeStatus !== 'all' || activeSize !== 'all' || activeArea !== 'all' || activeFacing !== 'all' || priceActive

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
            {areas.length >= 1 && onAreaChange && (
              <Group label="Area" labelStyle={labelStyle}>
                <FilterDropdown label="Filter by area" options={areaOptions} value={activeArea} onChange={onAreaChange} />
              </Group>
            )}
            {priceCeil > 0 && onPriceRangeChange && (
              <Group label="Price" labelStyle={labelStyle}>
                <PriceRangeDropdown ceil={priceCeil} step={priceStep} value={priceRange} onChange={onPriceRangeChange} />
              </Group>
            )}
            {facings.length >= 1 && (
              <Group label="Facing" labelStyle={labelStyle}>
                <FilterDropdown label="Filter by facing" options={facingOptions} value={activeFacing} onChange={onFacingChange} />
              </Group>
            )}
            {anyActive && (
              <button
                onClick={() => { onPhaseChange?.('all'); onStatusChange('all'); onSizeChange('all'); onAreaChange?.('all'); onFacingChange('all'); onPriceRangeChange?.([0, Infinity]) }}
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
          {(['available', 'booked', 'sold', 'blocked', 'negotiation'] as const).map((s) => (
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

// Price filter: a pill trigger (matching FilterDropdown) that opens a popover
// housing a dual-thumb range slider. The pill shows the live selection ("₹20 L –
// ₹50 L") or "All prices" when the full 0…ceil range is selected.
function PriceRangeDropdown({
  ceil,
  step,
  value,
  onChange,
}: {
  ceil: number
  step: number
  value: [number, number]
  onChange: (v: [number, number]) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  const lo = Math.max(0, Math.min(value[0], ceil))
  const hi = !Number.isFinite(value[1]) ? ceil : Math.max(lo, Math.min(value[1], ceil))
  const active = value[0] > 0 || value[1] < ceil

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
        aria-label="Filter by price"
        onClick={() => setOpen((o) => !o)}
        style={{
          display: 'flex', alignItems: 'center', gap: 6,
          fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: 500,
          padding: '5px 10px', borderRadius: 99,
          border: '1px solid var(--n-200)', background: 'var(--surface)',
          color: 'var(--ink)', cursor: 'pointer', whiteSpace: 'nowrap',
        }}
      >
        {active ? `${formatPriceShort(lo)} – ${formatPriceShort(hi)}` : 'All prices'}
        <span style={{ color: 'var(--n-400)', fontSize: 10 }}>▾</span>
      </button>

      {open && (
        <div
          style={{
            position: 'absolute', top: 'calc(100% + 6px)', left: 0, zIndex: 50,
            width: 248, padding: '16px 14px 12px',
            background: 'var(--surface)', borderRadius: 8,
            border: '1px solid var(--n-100)', boxShadow: 'var(--shadow-lg)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 14 }}>
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 16, color: 'var(--ink)' }}>{formatPriceShort(lo)}</span>
            <span style={{ fontFamily: 'var(--font-body)', fontSize: 11, color: 'var(--n-400)' }}>to</span>
            <span style={{ fontFamily: 'var(--font-display)', fontSize: 16, color: 'var(--ink)' }}>{formatPriceShort(hi)}</span>
          </div>
          <PriceRangeSlider min={0} max={ceil} step={step} value={[lo, hi]} onChange={onChange} />
          <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 9, fontFamily: 'var(--font-body)', fontSize: 11, color: 'var(--n-400)' }}>
            <span>{formatPriceShort(0)}</span>
            <span>{formatPriceShort(ceil)}</span>
          </div>
        </div>
      )}
    </div>
  )
}

// Dual-thumb range slider built from two overlaid native range inputs (no
// component libraries per project rules). The inputs are transparent and
// pointer-transparent except for their thumbs, so both thumbs stay grabbable;
// the coloured track/fill are plain divs underneath. The min thumb is raised
// above the max thumb once it passes the midpoint so the pair never traps a
// thumb when they meet at either end.
function PriceRangeSlider({
  min,
  max,
  step,
  value,
  onChange,
}: {
  min: number
  max: number
  step: number
  value: [number, number]
  onChange: (v: [number, number]) => void
}) {
  const [lo, hi] = value
  const span = max - min || 1
  // Fractions 0..1; the native thumb centre travels over [8px, 100%-8px] (half
  // the 16px thumb inset at each end), so the track/fill are offset by 8px and
  // sized with calc() to line up exactly with the thumb centres.
  const loFrac = Math.min(1, Math.max(0, (lo - min) / span))
  const hiFrac = Math.min(1, Math.max(0, (hi - min) / span))
  const loOnTop = lo >= (min + max) / 2

  const inputBase: React.CSSProperties = {
    position: 'absolute', left: 0, right: 0, width: '100%', height: 16,
    margin: 0, background: 'transparent', pointerEvents: 'none',
    WebkitAppearance: 'none', appearance: 'none',
  }

  return (
    <div className="x-price-range" style={{ position: 'relative', height: 18, display: 'flex', alignItems: 'center' }}>
      <style>{`
        .x-price-range input[type=range]:focus { outline: none; }
        .x-price-range input[type=range]::-webkit-slider-runnable-track { height: 16px; background: transparent; border: none; }
        .x-price-range input[type=range]::-moz-range-track { height: 16px; background: transparent; border: none; }
        .x-price-range input[type=range]::-webkit-slider-thumb {
          -webkit-appearance: none; appearance: none; pointer-events: auto;
          height: 16px; width: 16px; border-radius: 50%;
          background: var(--forest-deep); border: 2px solid #fff;
          box-shadow: var(--shadow-md); cursor: pointer; margin-top: 0;
        }
        .x-price-range input[type=range]::-moz-range-thumb {
          pointer-events: auto; height: 16px; width: 16px; border-radius: 50%;
          background: var(--forest-deep); border: 2px solid #fff;
          box-shadow: var(--shadow-md); cursor: pointer;
        }
      `}</style>

      <div style={{ position: 'absolute', left: 8, right: 8, top: '50%', height: 4, transform: 'translateY(-50%)', borderRadius: 99, background: 'var(--n-200)' }} />
      <div
        style={{
          position: 'absolute', top: '50%', height: 4, transform: 'translateY(-50%)',
          borderRadius: 99, background: 'var(--forest-deep)',
          left: `calc(8px + ${loFrac} * (100% - 16px))`,
          width: `calc(${Math.max(0, hiFrac - loFrac)} * (100% - 16px))`,
        }}
      />

      <input
        type="range" min={min} max={max} step={step} value={lo}
        onChange={(e) => onChange([Math.min(Number(e.target.value), hi), hi])}
        aria-label="Minimum price"
        style={{ ...inputBase, zIndex: loOnTop ? 5 : 3 }}
      />
      <input
        type="range" min={min} max={max} step={step} value={hi}
        onChange={(e) => onChange([lo, Math.max(Number(e.target.value), lo)])}
        aria-label="Maximum price"
        style={{ ...inputBase, zIndex: 4 }}
      />
    </div>
  )
}

export default memo(FilterBar)
