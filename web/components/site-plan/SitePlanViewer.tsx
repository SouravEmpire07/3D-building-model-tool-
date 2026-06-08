'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { useRouter } from 'next/navigation'
import { createBrowserClient } from '@/lib/supabase/client'
import PlotPolygon, { type SitePlanPlot } from './PlotPolygon'
import FilterBar from './FilterBar'

const viewStateKey = (projectId: string) => `site-plan-view-${projectId}`

interface Props {
  projectId: string
  imageUrl: string
  imageWidth: number
  imageHeight: number
  plots: SitePlanPlot[]
  projectSlug: string
}

export default function SitePlanViewer({
  projectId,
  imageUrl,
  imageWidth,
  imageHeight,
  plots: initialPlots,
  projectSlug,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<L.Map | null>(null)
  const [plots, setPlots] = useState<SitePlanPlot[]>(initialPlots)
  const [selectedPhases, setSelectedPhases] = useState<string[]>([])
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

    try {
      const saved = sessionStorage.getItem(viewStateKey(projectId))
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
          viewStateKey(projectId),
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
  }, [imageUrl, imageWidth, imageHeight, projectId])

  // Supabase Realtime — live plot status updates
  useEffect(() => {
    const supabase = createBrowserClient()

    const channel = supabase
      .channel(`project-plots-${projectId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'plots',
          filter: `project_id=eq.${projectId}`,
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
  }, [projectId])

  const handlePlotClick = useCallback(
    (identifier: string) => {
      router.push(`/project/${projectSlug}/plot/${identifier}`)
    },
    [router, projectSlug]
  )

  // A plot is dimmed when any filter is active and the plot doesn't match
  const isPlotVisible = useCallback(
    (plot: SitePlanPlot): boolean => {
      // Phase filter: if phases selected, only matching phase is fully visible
      const phaseOk =
        selectedPhases.length === 0 ||
        (plot.phase_name !== null && selectedPhases.includes(plot.phase_name))

      // Size filter
      const sizeOk =
        selectedSizes.length === 0 ||
        (plot.width_ft !== null &&
          plot.depth_ft !== null &&
          selectedSizes.includes(`${plot.width_ft}x${plot.depth_ft}`))

      // Facing filter
      const facingOk =
        selectedFacings.length === 0 ||
        (plot.facing !== null && selectedFacings.includes(plot.facing))

      return phaseOk && sizeOk && facingOk
    },
    [selectedPhases, selectedSizes, selectedFacings]
  )

  return (
    <div className="flex flex-col h-full">
      <FilterBar
        plots={plots}
        selectedPhases={selectedPhases}
        selectedSizes={selectedSizes}
        selectedFacings={selectedFacings}
        onPhaseChange={setSelectedPhases}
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
