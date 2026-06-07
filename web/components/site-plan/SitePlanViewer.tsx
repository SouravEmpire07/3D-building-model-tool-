'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useRouter } from 'next/navigation'
import { createBrowserClient } from '@/lib/supabase/client'
import PlotPolygon, { type SitePlanPlot } from './PlotPolygon'
import FilterBar from './FilterBar'

const viewStateKey = (phaseId: string) => `site-plan-view-${phaseId}`

interface Props {
  phaseId: string
  imageUrl: string
  imageWidth: number
  imageHeight: number
  plots: SitePlanPlot[]
  projectSlug: string
  phaseOrder: number
}

export default function SitePlanViewer({
  phaseId,
  imageUrl,
  imageWidth,
  imageHeight,
  plots: initialPlots,
  projectSlug,
  phaseOrder,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<L.Map | null>(null)
  const [plots, setPlots] = useState<SitePlanPlot[]>(initialPlots)
  const [selectedSizes, setSelectedSizes] = useState<string[]>([])
  const [selectedFacings, setSelectedFacings] = useState<string[]>([])
  const router = useRouter()

  // Initialise Leaflet map
  useEffect(() => {
    if (!containerRef.current) return

    const bounds: L.LatLngBoundsExpression = [[0, 0], [imageHeight, imageWidth]]

    const leafletMap = L.map(containerRef.current, {
      crs: L.CRS.Simple,
      minZoom: -2,
      maxZoom: 3,
      zoomSnap: 0.5,
      attributionControl: false,
    })

    L.imageOverlay(imageUrl, bounds).addTo(leafletMap)

    // Restore or fit initial view
    try {
      const saved = sessionStorage.getItem(viewStateKey(phaseId))
      if (saved) {
        const { center, zoom } = JSON.parse(saved) as { center: L.LatLngExpression; zoom: number }
        leafletMap.setView(center, zoom)
      } else {
        leafletMap.fitBounds(bounds, { padding: [24, 24] })
      }
    } catch {
      leafletMap.fitBounds(bounds, { padding: [24, 24] })
    }

    const saveView = () => {
      try {
        sessionStorage.setItem(
          viewStateKey(phaseId),
          JSON.stringify({ center: leafletMap.getCenter(), zoom: leafletMap.getZoom() })
        )
      } catch { /* storage unavailable */ }
    }

    leafletMap.on('moveend', saveView)
    leafletMap.on('zoomend', saveView)

    setMap(leafletMap)

    return () => {
      leafletMap.remove()
      setMap(null)
    }
  }, [imageUrl, imageWidth, imageHeight, phaseId])

  // Supabase Realtime — live plot status updates
  useEffect(() => {
    const supabase = createBrowserClient()

    const channel = supabase
      .channel(`phase-plots-${phaseId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'plots',
          filter: `phase_id=eq.${phaseId}`,
        },
        (payload) => {
          const updated = payload.new as { id: string; status: 'available' | 'booked' | 'blocked' }
          setPlots((prev) =>
            prev.map((p) => (p.id === updated.id ? { ...p, status: updated.status } : p))
          )
        }
      )
      .subscribe()

    return () => { supabase.removeChannel(channel) }
  }, [phaseId])

  const handlePlotClick = useCallback(
    (identifier: string) => {
      router.push(`/project/${projectSlug}/phase/${phaseOrder}/plot/${identifier}`)
    },
    [router, projectSlug, phaseOrder]
  )

  const isPlotVisible = useCallback(
    (plot: SitePlanPlot): boolean => {
      const sizeOk =
        selectedSizes.length === 0 ||
        (plot.width_ft !== null &&
          plot.depth_ft !== null &&
          selectedSizes.includes(`${plot.width_ft}x${plot.depth_ft}`))
      const facingOk =
        selectedFacings.length === 0 ||
        (plot.facing !== null && selectedFacings.includes(plot.facing))
      return sizeOk && facingOk
    },
    [selectedSizes, selectedFacings]
  )

  return (
    <div className="flex flex-col h-full">
      <FilterBar
        plots={plots}
        selectedSizes={selectedSizes}
        selectedFacings={selectedFacings}
        onSizeChange={setSelectedSizes}
        onFacingChange={setSelectedFacings}
      />

      <div className="relative flex-1 min-h-0">
        <div ref={containerRef} className="w-full h-full" />

        {/* Status legend */}
        <div className="absolute bottom-4 right-4 backdrop-blur-sm rounded-lg px-3 py-2.5 text-xs space-y-1.5 z-[1000] pointer-events-none" style={{ background: 'color-mix(in srgb, var(--surface) 90%, transparent)', boxShadow: 'var(--shadow-md)' }}>
          {[
            { label: 'Available', color: '#35898D' },
            { label: 'Booked',    color: '#9F2E19' },
            { label: 'Blocked',   color: '#948D7F' },
          ].map(({ label, color }) => (
            <div key={label} className="flex items-center gap-2">
              <span
                className="w-3 h-3 rounded-sm inline-block flex-shrink-0"
                style={{ backgroundColor: color }}
              />
              <span style={{ color: 'var(--n-600)' }}>{label}</span>
            </div>
          ))}
        </div>

        {/* PlotPolygon components add Leaflet polygons imperatively */}
        {map &&
          plots.map((plot) => (
            <PlotPolygon
              key={plot.id}
              leaflet={L}
              map={map}
              plot={plot}
              dimmed={!isPlotVisible(plot)}
              onClick={handlePlotClick}
            />
          ))}
      </div>

      <style>{`
        .leaflet-container { background: var(--paper); cursor: default; }
        .plot-tooltip {
          background: rgba(0,0,0,0.75);
          border: none;
          color: #fff;
          font-size: 11px;
          font-weight: 600;
          padding: 3px 7px;
          border-radius: 4px;
          box-shadow: none;
        }
        .plot-tooltip::before { display: none; }
        .leaflet-polygon { cursor: pointer; }
      `}</style>
    </div>
  )
}
