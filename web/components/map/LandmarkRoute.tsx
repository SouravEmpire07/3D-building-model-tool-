'use client'

import { useEffect, useRef } from 'react'
import maplibregl from 'maplibre-gl'

interface Props {
  map: maplibregl.Map | null
  from: { lng: number; lat: number } | null
  to: { lng: number; lat: number } | null
  /** Called with the drawn geometry (route, or the straight fallback) so the
   *  parent can pull the camera back to frame the FULL route. */
  onRoute?: (coords: [number, number][]) => void
}

const SOURCE_ID = 'landmark-route'
const LAYER_ID = 'landmark-route-line'

function removeRoute(map: maplibregl.Map) {
  try {
    if (map.getLayer(LAYER_ID)) map.removeLayer(LAYER_ID)
    if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID)
  } catch {
    // map may have been destroyed during component unmount — ignore
  }
}

function addOrUpdateLine(map: maplibregl.Map, coords: [number, number][], dashed: boolean) {
  const data = {
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'LineString' as const, coordinates: coords },
  }
  if (!map.getSource(SOURCE_ID)) {
    map.addSource(SOURCE_ID, { type: 'geojson', data })
  } else {
    ;(map.getSource(SOURCE_ID) as maplibregl.GeoJSONSource).setData(data)
  }
  if (!map.getLayer(LAYER_ID)) {
    map.addLayer({
      id: LAYER_ID,
      type: 'line',
      source: SOURCE_ID,
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: {
        'line-color': '#3b82f6',
        'line-width': 4,
        'line-opacity': 0.85,
        // Dashed = straight-line fallback (no driving data), solid = real route.
        ...(dashed ? { 'line-dasharray': [1.2, 1.6] } : {}),
      },
    })
  } else {
    map.setPaintProperty(LAYER_ID, 'line-dasharray', dashed ? [1.2, 1.6] : null)
  }
}

export default function LandmarkRoute({ map, from, to, onRoute }: Props) {
  // Keep the callback in a ref so its identity never re-triggers the effect.
  const onRouteRef = useRef(onRoute)
  useEffect(() => { onRouteRef.current = onRoute }, [onRoute])
  // Guards stale async responses when the selection changes mid-fetch.
  const seqRef = useRef(0)

  useEffect(() => {
    if (!map) return

    if (!from || !to) {
      removeRoute(map)
      return
    }

    const seq = ++seqRef.current
    const fromPt: [number, number] = [from.lng, from.lat]
    const toPt: [number, number] = [to.lng, to.lat]

    async function draw() {
      let coords: [number, number][] | null = null
      try {
        // OSRM demo server; prod CSP must allow router.project-osrm.org (next.config.ts).
        const url = `https://router.project-osrm.org/route/v1/driving/${fromPt[0]},${fromPt[1]};${toPt[0]},${toPt[1]}?geometries=geojson&overview=full`
        const res = await fetch(url)
        if (res.ok) {
          const data = await res.json()
          const geom = data.routes?.[0]?.geometry
          if (geom?.type === 'LineString' && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
            coords = geom.coordinates as [number, number][]
          }
        } else {
          console.error('[LandmarkRoute] API error', res.status)
        }
      } catch (err) {
        console.error('[LandmarkRoute] route fetch failed', err)
      }

      if (seq !== seqRef.current) return // selection changed while fetching
      try {
        if (coords) {
          addOrUpdateLine(map!, coords, false)
        } else {
          // Fallback: dashed as-the-crow-flies connector so the user always
          // sees WHERE the landmark is relative to the site.
          coords = [fromPt, toPt]
          addOrUpdateLine(map!, coords, true)
        }
        onRouteRef.current?.(coords)
      } catch {
        // map torn down mid-draw — ignore
      }
    }

    draw()
    return () => { removeRoute(map) }
  }, [map, from?.lng, from?.lat, to?.lng, to?.lat])

  return null
}
