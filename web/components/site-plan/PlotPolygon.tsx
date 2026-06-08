'use client'

import { useEffect, useRef } from 'react'
import type L from 'leaflet'
import { toLeafletCoords, type PixelCoord } from '@/lib/leaflet-coords'

export const STATUS_COLORS: Record<string, string> = {
  available: '#35898D',
  booked:    '#9F2E19',
  blocked:   '#948D7F',
}

export interface SitePlanPlot {
  id: string
  plot_identifier: string
  status: 'available' | 'booked' | 'blocked'
  polygon_coordinates: PixelCoord[] | null
  width_ft: number | null
  depth_ft: number | null
  area_sqft: number | null
  facing: string | null
  total_price: number | null
  cost_per_sqft: number | null
  phase_name: string | null
}

interface Props {
  leaflet: typeof L
  map: L.Map
  plot: SitePlanPlot
  dimmed: boolean
  onClick: (identifier: string) => void
}

export default function PlotPolygon({ leaflet, map, plot, dimmed, onClick }: Props) {
  const polygonRef = useRef<L.Polygon | null>(null)
  const dimmedRef = useRef(dimmed)
  // Always-current ref so the polygon click handler is never stale
  const onClickRef = useRef(onClick)
  onClickRef.current = onClick

  // Update style when dimmed state or status changes (without re-creating the polygon)
  useEffect(() => {
    dimmedRef.current = dimmed
    if (!polygonRef.current) return
    const color = STATUS_COLORS[plot.status] ?? '#9ca3af'
    polygonRef.current.setStyle({
      color,
      fillColor: color,
      fillOpacity: dimmed ? 0.05 : 0.35,
      opacity: dimmed ? 0.15 : 1,
    })
  }, [dimmed, plot.status])

  // Create/destroy the Leaflet polygon when map or plot identity changes
  useEffect(() => {
    if (!plot.polygon_coordinates?.length) return

    const color = STATUS_COLORS[plot.status] ?? '#9ca3af'
    const latlngs = toLeafletCoords(plot.polygon_coordinates)

    const polygon = leaflet
      .polygon(latlngs, {
        color,
        fillColor: color,
        fillOpacity: dimmedRef.current ? 0.05 : 0.35,
        opacity: dimmedRef.current ? 0.15 : 1,
        weight: 2,
      })
      .addTo(map)

    polygon.bindTooltip(plot.plot_identifier, {
      permanent: false,
      direction: 'center',
      className: 'plot-tooltip',
    })

    polygon.on('click', () => onClickRef.current(plot.plot_identifier))

    polygon.on('mouseover', () => {
      if (!dimmedRef.current) {
        polygon.setStyle({ fillOpacity: 0.55 })
      }
    })

    polygon.on('mouseout', () => {
      polygon.setStyle({ fillOpacity: dimmedRef.current ? 0.05 : 0.35 })
    })

    polygonRef.current = polygon

    return () => {
      polygon.remove()
      polygonRef.current = null
    }
  // Re-create only when map or plot id changes; status/dimmed are handled by the effect above
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, plot.id])

  return null
}
