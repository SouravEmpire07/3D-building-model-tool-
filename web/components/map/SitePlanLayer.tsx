'use client'

import { useEffect, useRef, useState } from 'react'
import type maplibregl from 'maplibre-gl'
import { createBrowserClient } from '@/lib/supabase/client'
import { pixelToLatLng } from '@/lib/geo-coords'
import FilterBar, { STATUS_COLOR, sortFacings, areaBucketKey, sortAreaBuckets, priceScale, type StatusCounts } from '@/components/site-plan/FilterBar'
import type { SiteDimension } from '@/components/site-plan/types'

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
  facing: string | null
  siteDimension: SiteDimension | null
}

interface Props {
  map: maplibregl.Map
  projectId: string
  onPlotClick?: (plot: PlotClickPayload) => void
}

export default function SitePlanLayer({ map, projectId, onPlotClick }: Props) {
  const [dimensions, setDimensions] = useState<string[]>([])
  const [facings, setFacings] = useState<string[]>([])
  const [areaBuckets, setAreaBuckets] = useState<string[]>([])
  const [activeDimension, setActiveDimension] = useState('all')
  const [activeFacing, setActiveFacing] = useState('all')
  const [activeStatus, setActiveStatus] = useState('all')
  const [activeArea, setActiveArea] = useState('all')
  const [priceCeil, setPriceCeil] = useState(0)
  const [priceStep, setPriceStep] = useState(1)
  const [priceRange, setPriceRange] = useState<[number, number]>([0, Infinity])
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
          .select('site_plan_image_url, map_overlay_image_url, geo_bounds, site_plan_width, site_plan_height')
          .eq('id', projectId)
          .single(),
        supabase
          .from('plots')
          .select('id, plot_identifier, status, phase_name, polygon_coordinates, area_sqft, total_price, width_ft, depth_ft, facing, site_dimension')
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
      // Prefer the dedicated map-overlay image; fall back to the site-plan image.
      // Both cover the same geo extent (geo_bounds), so plot polygons project the same way.
      const imageUrl  = project?.map_overlay_image_url ?? project?.site_plan_image_url ?? null
      // Public map shows the overlay at full opacity. (Opacity is only an admin
      // alignment aid inside the geo-tag/pinning tool, not a saved public value.)
      const overlayOpacity = 1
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
          paint: { 'raster-opacity': overlayOpacity, 'raster-fade-duration': 0 },
        })
      }

      // ── Build GeoJSON features ─────────────────────────────────────
      const features: GeoJSON.Feature[] = []
      const dimensionSet = new Set<string>()
      const facingSet = new Set<string>()
      const areaBucketSet = new Set<string>()
      let maxPrice = 0

      for (const plot of plots ?? []) {
        const coords = plot.polygon_coordinates as number[][] | null
        if (!Array.isArray(coords) || coords.length < 3) continue

        const widthFt = (plot as { width_ft?: number | null }).width_ft ?? null
        const depthFt = (plot as { depth_ft?: number | null }).depth_ft ?? null
        const dimension = dimensionKey(widthFt, depthFt)
        if (dimension) dimensionSet.add(dimension)
        const facing = (plot as { facing?: string | null }).facing ?? null
        if (facing) facingSet.add(facing)
        const areaBucket = areaBucketKey((plot as { area_sqft?: number | null }).area_sqft)
        if (areaBucket) areaBucketSet.add(areaBucket)
        const totalPrice = (plot as { total_price?: number | null }).total_price ?? null
        if (totalPrice != null) maxPrice = Math.max(maxPrice, totalPrice)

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
            area_bucket: areaBucket,
            total_price: (plot as { total_price?: number | null }).total_price ?? null,
            width_ft: widthFt,
            depth_ft: depthFt,
            dimension,
            facing,
            site_dimension: JSON.stringify((plot as { site_dimension?: SiteDimension | null }).site_dimension ?? null),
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
          let siteDimension: SiteDimension | null = null
          try {
            const raw = f.properties.site_dimension as string | undefined
            siteDimension = raw ? (JSON.parse(raw) as SiteDimension | null) : null
          } catch { siteDimension = null }
          onPlotClickRef.current?.({
            id: f.properties.id as string,
            identifier: f.properties.plot_identifier as string,
            status: f.properties.status as string,
            phaseName: f.properties.phase_name as string | null,
            areaSqft: f.properties.area_sqft as number | null,
            totalPrice: f.properties.total_price as number | null,
            widthFt: f.properties.width_ft as number | null,
            depthFt: f.properties.depth_ft as number | null,
            facing: (f.properties.facing as string | null) ?? null,
            siteDimension,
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

      // Sort dimension groups by smaller side, then larger side (numeric)
      setDimensions(
        Array.from(dimensionSet).sort((a, b) => {
          const [a1, a2] = a.split('x').map(Number)
          const [b1, b2] = b.split('x').map(Number)
          return a1 - b1 || a2 - b2
        })
      )
      setFacings(sortFacings(Array.from(facingSet)))
      setAreaBuckets(sortAreaBuckets(Array.from(areaBucketSet)))
      const { ceil, step } = priceScale(maxPrice)
      setPriceCeil(ceil)
      setPriceStep(step)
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
    const priceActive = priceRange[0] > 0 || priceRange[1] < priceCeil
    const filtered = allFeaturesRef.current.filter((f) => {
      const p = f.properties ?? {}
      if (activeFacing !== 'all' && p.facing !== activeFacing) return false
      if (activeDimension !== 'all' && p.dimension !== activeDimension) return false
      if (activeArea !== 'all' && p.area_bucket !== activeArea) return false
      if (activeStatus !== 'all' && p.status !== activeStatus) return false
      if (priceActive && (p.total_price == null || p.total_price < priceRange[0] || p.total_price > priceRange[1])) return false
      return true
    })
    src.setData({ type: 'FeatureCollection', features: filtered })
  }, [activeFacing, activeDimension, activeArea, activeStatus, priceRange, priceCeil, ready, map])

  if (!ready) return null

  const counts: StatusCounts = { available: 0, booked: 0, blocked: 0, total: 0 }
  for (const f of allFeaturesRef.current) {
    const s = (f.properties?.status as 'available' | 'booked' | 'blocked') ?? 'blocked'
    if (s === 'available' || s === 'booked' || s === 'blocked') counts[s]++
    counts.total++
  }
  if (counts.total === 0) return null

  return (
    <FilterBar
      sizes={dimensions}
      areas={areaBuckets}
      facings={facings}
      activeStatus={activeStatus}
      activeSize={activeDimension}
      activeArea={activeArea}
      activeFacing={activeFacing}
      priceCeil={priceCeil}
      priceStep={priceStep}
      priceRange={priceRange}
      onStatusChange={setActiveStatus}
      onSizeChange={setActiveDimension}
      onAreaChange={setActiveArea}
      onFacingChange={setActiveFacing}
      onPriceRangeChange={setPriceRange}
      counts={counts}
    />
  )
}
