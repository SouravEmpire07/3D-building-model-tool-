'use client'

import { useEffect, useRef, useState } from 'react'
import type maplibregl from 'maplibre-gl'
import { createBrowserClient } from '@/lib/supabase/client'
import { pixelToLatLng } from '@/lib/geo-coords'

const STATUS_COLOR: Record<string, string> = {
  available: '#22c55e',
  booked:    '#ef4444',
  blocked:   '#9ca3af',
}

const STATUS_LABEL: Record<string, string> = {
  available: 'Available',
  booked:    'Booked',
  blocked:   'Blocked',
}

// Normalise a plot's dimensions to an orientation-agnostic label so that
// 30×40 and 40×30 collapse into the same filter group ("30x40").
function dimensionKey(w: number | null, d: number | null): string | null {
  if (!w || !d) return null
  const [a, b] = [w, d].sort((x, y) => x - y)
  return `${a}x${b}`
}

export type PlotClickPayload = {
  id: string
  identifier: string
  status: string
  phaseName: string | null
  areaSqft: number | null
  totalPrice: number | null
  widthFt: number | null
  depthFt: number | null
}

interface Props {
  map: maplibregl.Map
  projectId: string
  onPlotClick?: (plot: PlotClickPayload) => void
}

export default function SitePlanLayer({ map, projectId, onPlotClick }: Props) {
  const [phases, setPhases] = useState<string[]>([])
  const [dimensions, setDimensions] = useState<string[]>([])
  const [activePhase, setActivePhase] = useState('all')
  const [activeDimension, setActiveDimension] = useState('all')
  const [activeStatus, setActiveStatus] = useState('all')
  const [ready, setReady] = useState(false)
  const allFeaturesRef = useRef<GeoJSON.Feature[]>([])
  const cleanupRef = useRef<(() => void) | null>(null)
  // Keep callback ref fresh so the async-defined event handler always calls the latest prop
  const onPlotClickRef = useRef(onPlotClick)
  useEffect(() => { onPlotClickRef.current = onPlotClick }, [onPlotClick])

  // Load site plan data + build layers
  useEffect(() => {
    let cancelled = false

    async function load() {
      const supabase = createBrowserClient()

      const [{ data: project }, { data: plots }, { data: decorators }] = await Promise.all([
        supabase
          .from('projects')
          .select('site_plan_image_url, geo_bounds, site_plan_width, site_plan_height')
          .eq('id', projectId)
          .single(),
        supabase
          .from('plots')
          .select('id, plot_identifier, status, phase_name, polygon_coordinates, area_sqft, total_price, width_ft, depth_ft')
          .eq('project_id', projectId)
          .not('polygon_coordinates', 'is', null),
        supabase
          .from('map_decorators')
          .select('id, image_url, geo_bounds, opacity, display_order')
          .eq('project_id', projectId)
          .order('display_order', { ascending: true }),
      ])

      if (cancelled) return

      const geoBounds = Array.isArray(project?.geo_bounds) ? (project.geo_bounds as number[][]) : null
      const imageUrl  = project?.site_plan_image_url ?? null
      const imgW      = project?.site_plan_width  ?? 1
      const imgH      = project?.site_plan_height ?? 1

      if (!geoBounds || geoBounds.length < 4) return

      // ── Decorator overlays (garden, trees, etc.) ───────────────────
      // Added FIRST so they stack beneath the site plan image; the plot
      // polygons are added afterwards and always sit on top of everything.
      const decoratorLayerIds: string[] = []
      const decoratorSourceIds: string[] = []
      for (const deco of decorators ?? []) {
        const db = Array.isArray(deco.geo_bounds) ? (deco.geo_bounds as number[][]) : null
        if (!db || db.length < 4 || !deco.image_url) continue
        const srcId = `decorator-img-${deco.id}`
        const layerId = `decorator-raster-${deco.id}`
        if (map.getSource(srcId)) continue
        const [dnw, dne, dse, dsw] = db
        map.addSource(srcId, {
          type: 'image',
          url: deco.image_url,
          coordinates: [
            [dnw[0], dnw[1]],
            [dne[0], dne[1]],
            [dse[0], dse[1]],
            [dsw[0], dsw[1]],
          ],
        })
        map.addLayer({
          id: layerId,
          type: 'raster',
          source: srcId,
          paint: {
            'raster-opacity': typeof deco.opacity === 'number' ? deco.opacity : 1,
            'raster-fade-duration': 0,
          },
        })
        decoratorSourceIds.push(srcId)
        decoratorLayerIds.push(layerId)
      }

      // ── Image overlay ──────────────────────────────────────────────
      if (imageUrl && !map.getSource('site-plan-image')) {
        const [nw, ne, se, sw] = geoBounds
        map.addSource('site-plan-image', {
          type: 'image',
          url: imageUrl,
          coordinates: [
            [nw[0], nw[1]],
            [ne[0], ne[1]],
            [se[0], se[1]],
            [sw[0], sw[1]],
          ],
        })
        map.addLayer({
          id: 'site-plan-raster',
          type: 'raster',
          source: 'site-plan-image',
          paint: { 'raster-opacity': 0.82 },
        })
      }

      // ── Build GeoJSON features ─────────────────────────────────────
      const features: GeoJSON.Feature[] = []
      const phaseSet = new Set<string>()
      const dimensionSet = new Set<string>()

      for (const plot of plots ?? []) {
        const coords = plot.polygon_coordinates as number[][] | null
        if (!Array.isArray(coords) || coords.length < 3) continue
        if (plot.phase_name) phaseSet.add(plot.phase_name)

        const widthFt = (plot as { width_ft?: number | null }).width_ft ?? null
        const depthFt = (plot as { depth_ft?: number | null }).depth_ft ?? null
        const dimension = dimensionKey(widthFt, depthFt)
        if (dimension) dimensionSet.add(dimension)

        const ring: [number, number][] = coords.map(([px, py]) =>
          pixelToLatLng(px, py, imgW, imgH, geoBounds)
        )
        // close ring
        if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) {
          ring.push(ring[0])
        }

        features.push({
          type: 'Feature',
          id: plot.id,
          properties: {
            id: plot.id,
            plot_identifier: plot.plot_identifier,
            status: plot.status,
            phase_name: plot.phase_name ?? null,
            area_sqft: (plot as { area_sqft?: number | null }).area_sqft ?? null,
            total_price: (plot as { total_price?: number | null }).total_price ?? null,
            width_ft: widthFt,
            depth_ft: depthFt,
            dimension,
          },
          geometry: { type: 'Polygon', coordinates: [ring] },
        })
      }

      allFeaturesRef.current = features
      if (cancelled) return

      // ── Plot polygon layers ────────────────────────────────────────
      if (!map.getSource('plot-polygons')) {
        map.addSource('plot-polygons', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features },
          promoteId: 'id',
        })

        map.addLayer({
          id: 'plot-fill',
          type: 'fill',
          source: 'plot-polygons',
          paint: {
            'fill-color': [
              'match', ['get', 'status'],
              'available', STATUS_COLOR.available,
              'booked',    STATUS_COLOR.booked,
              STATUS_COLOR.blocked,
            ],
            'fill-opacity': [
              'case', ['boolean', ['feature-state', 'hover'], false], 0.55, 0.3,
            ],
            // Kill the default 300ms paint transition so hover feedback is instant
            'fill-opacity-transition': { duration: 0, delay: 0 },
          },
        })

        map.addLayer({
          id: 'plot-outline',
          type: 'line',
          source: 'plot-polygons',
          paint: {
            'line-color': [
              'match', ['get', 'status'],
              'available', STATUS_COLOR.available,
              'booked',    STATUS_COLOR.booked,
              STATUS_COLOR.blocked,
            ],
            'line-width': 1.5,
            'line-opacity': 0.9,
          },
        })
      }

      // ── Hover ──────────────────────────────────────────────────────
      let hoveredId: string | null = null

      // Use mousemove (not mouseenter) so hover tracks instantly when the cursor
      // crosses directly from one polygon to an adjacent one without leaving the layer.
      const onEnter = (e: maplibregl.MapMouseEvent & { features?: maplibregl.MapGeoJSONFeature[] }) => {
        map.getCanvas().style.cursor = 'pointer'
        const f = e.features?.[0]
        const id = f?.properties?.id as string | undefined
        if (id && id !== hoveredId) {
          if (hoveredId) map.setFeatureState({ source: 'plot-polygons', id: hoveredId }, { hover: false })
          hoveredId = id
          map.setFeatureState({ source: 'plot-polygons', id }, { hover: true })
        }
      }
      const onLeave = () => {
        map.getCanvas().style.cursor = ''
        if (hoveredId) {
          map.setFeatureState({ source: 'plot-polygons', id: hoveredId }, { hover: false })
          hoveredId = null
        }
      }
      const onClick = (e: maplibregl.MapMouseEvent & { features?: maplibregl.MapGeoJSONFeature[] }) => {
        const f = e.features?.[0]
        if (f?.properties?.id) {
          onPlotClickRef.current?.({
            id: f.properties.id as string,
            identifier: f.properties.plot_identifier as string,
            status: f.properties.status as string,
            phaseName: f.properties.phase_name as string | null,
            areaSqft: f.properties.area_sqft as number | null,
            totalPrice: f.properties.total_price as number | null,
            widthFt: f.properties.width_ft as number | null,
            depthFt: f.properties.depth_ft as number | null,
          })
        }
      }

      map.on('mousemove',  'plot-fill', onEnter)
      map.on('mouseleave', 'plot-fill', onLeave)
      map.on('click',      'plot-fill', onClick)

      cleanupRef.current = () => {
        map.off('mousemove',  'plot-fill', onEnter)
        map.off('mouseleave', 'plot-fill', onLeave)
        map.off('click',      'plot-fill', onClick)
        try {
          if (map.getLayer('plot-outline'))      map.removeLayer('plot-outline')
          if (map.getLayer('plot-fill'))         map.removeLayer('plot-fill')
          if (map.getLayer('site-plan-raster'))  map.removeLayer('site-plan-raster')
          if (map.getSource('plot-polygons'))    map.removeSource('plot-polygons')
          if (map.getSource('site-plan-image'))  map.removeSource('site-plan-image')
          for (const id of decoratorLayerIds)  if (map.getLayer(id))  map.removeLayer(id)
          for (const id of decoratorSourceIds) if (map.getSource(id)) map.removeSource(id)
        } catch { /* map may already be removed */ }
        map.getCanvas().style.cursor = ''
      }

      setPhases(Array.from(phaseSet).sort())
      // Sort dimension groups by smaller side, then larger side (numeric)
      setDimensions(
        Array.from(dimensionSet).sort((a, b) => {
          const [a1, a2] = a.split('x').map(Number)
          const [b1, b2] = b.split('x').map(Number)
          return a1 - b1 || a2 - b2
        })
      )
      setReady(true)
    }

    load()
    return () => {
      cancelled = true
      cleanupRef.current?.()
      cleanupRef.current = null
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, projectId])

  // Combined filter — update GeoJSON data when any active filter changes
  useEffect(() => {
    if (!ready) return
    const src = map.getSource('plot-polygons') as maplibregl.GeoJSONSource | undefined
    if (!src) return
    const filtered = allFeaturesRef.current.filter((f) => {
      const p = f.properties ?? {}
      if (activePhase !== 'all' && p.phase_name !== activePhase) return false
      if (activeDimension !== 'all' && p.dimension !== activeDimension) return false
      if (activeStatus !== 'all' && p.status !== activeStatus) return false
      return true
    })
    src.setData({ type: 'FeatureCollection', features: filtered })
  }, [activePhase, activeDimension, activeStatus, ready, map])

  // Only render toolbar when there is at least one dimension worth filtering by
  // (or multiple phases). Status is always offered alongside.
  if (!ready || (phases.length < 2 && dimensions.length < 2)) return null

  const labelStyle: React.CSSProperties = {
    fontFamily: 'var(--font-body)', fontSize: 11, fontWeight: 500,
    letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--n-400)',
    flexShrink: 0,
  }

  const dimensionOptions: DropdownOption[] = [
    { value: 'all', label: 'All sizes' },
    ...dimensions.map((d) => ({ value: d, label: `${d.replace('x', '×')} ft` })),
  ]
  const statusOptions: DropdownOption[] = [
    { value: 'all', label: 'All' },
    ...(['available', 'booked', 'blocked'] as const).map((s) => ({
      value: s, label: STATUS_LABEL[s], color: STATUS_COLOR[s],
    })),
  ]

  return (
    <div
      style={{
        position: 'absolute', top: 0, left: 0, right: 0, zIndex: 10,
        pointerEvents: 'auto',
        display: 'flex', alignItems: 'center', gap: 10,
        padding: '8px 16px',
        background: 'rgba(246,243,237,0.94)',
        backdropFilter: 'blur(8px)',
        borderBottom: '1px solid var(--n-100)',
        flexWrap: 'wrap', rowGap: 8,
      }}
    >
      {phases.length >= 2 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <span style={labelStyle}>Phase</span>
          {['all', ...phases].map((phase) => {
            const active = activePhase === phase
            return (
              <button
                key={phase}
                onClick={() => setActivePhase(phase)}
                style={{
                  fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: active ? 500 : 400,
                  letterSpacing: '0.05em', textTransform: 'capitalize',
                  padding: '4px 12px', border: 'none', borderRadius: 99,
                  background: active ? 'var(--ink)' : 'transparent',
                  color: active ? 'var(--paper)' : 'var(--n-500)',
                  cursor: 'pointer', transition: 'background .15s, color .15s',
                  flexShrink: 0,
                }}
              >
                {phase === 'all' ? 'All' : phase}
              </button>
            )
          })}
        </div>
      )}

      {dimensions.length >= 2 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <span style={labelStyle}>Dimension</span>
          <FilterDropdown
            label="Filter by site dimension"
            options={dimensionOptions}
            value={activeDimension}
            onChange={setActiveDimension}
          />
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
        <span style={labelStyle}>Status</span>
        <FilterDropdown
          label="Filter by status"
          options={statusOptions}
          value={activeStatus}
          onChange={setActiveStatus}
        />
      </div>
    </div>
  )
}

type DropdownOption = { value: string; label: string; color?: string }

// Custom select styled to the site's pill/popover aesthetic — native <select>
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
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={label}
        style={{
          display: 'flex', alignItems: 'center', gap: 7,
          fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: 500,
          padding: '5px 10px', borderRadius: 99, cursor: 'pointer',
          border: `1px solid ${open ? 'var(--forest-green)' : 'var(--n-200)'}`,
          background: 'var(--surface)', color: 'var(--ink)',
          transition: 'border-color .15s',
        }}
      >
        {selected.color && (
          <span style={{ width: 8, height: 8, borderRadius: '50%', background: selected.color, flexShrink: 0 }} />
        )}
        {selected.label}
        <svg
          width="11" height="11" viewBox="0 0 24 24" fill="none"
          stroke="var(--n-400)" strokeWidth={3}
          style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .15s' }}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
        </svg>
      </button>

      {open && (
        <div
          role="listbox"
          style={{
            position: 'absolute', top: 'calc(100% + 6px)', left: 0, zIndex: 20,
            minWidth: '100%', whiteSpace: 'nowrap',
            background: 'var(--surface)', border: '1px solid var(--n-100)',
            borderRadius: 8, boxShadow: 'var(--shadow-lg)', padding: 4,
          }}
        >
          {options.map((o) => {
            const active = o.value === value
            return (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => { onChange(o.value); setOpen(false) }}
                onMouseEnter={(e) => { if (!active) (e.currentTarget as HTMLElement).style.background = 'var(--n-50)' }}
                onMouseLeave={(e) => { if (!active) (e.currentTarget as HTMLElement).style.background = 'transparent' }}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, width: '100%',
                  textAlign: 'left', fontFamily: 'var(--font-body)', fontSize: 12,
                  fontWeight: active ? 500 : 400,
                  padding: '7px 10px', borderRadius: 6, border: 'none', cursor: 'pointer',
                  background: active ? 'color-mix(in srgb, var(--forest-green) 12%, #fff)' : 'transparent',
                  color: active ? 'var(--forest-deep)' : 'var(--n-600)',
                  transition: 'background .12s',
                }}
              >
                {o.color && (
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: o.color, flexShrink: 0 }} />
                )}
                <span style={{ flex: 1 }}>{o.label}</span>
                {active && (
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
