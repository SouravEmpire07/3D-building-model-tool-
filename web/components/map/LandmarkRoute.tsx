'use client'

import { useEffect, useRef } from 'react'
import maplibregl from 'maplibre-gl'
import { haversineKm, formatDistKm } from '@/lib/geo'

export interface RouteDestination {
  id: string
  lng: number
  lat: number
  /** Shown in the on-map distance badge (e.g. the project name in
   *  landmark-to-all-projects mode). Omit for a plain distance badge. */
  label?: string | null
}

export interface RouteResult {
  id: string
  coords: [number, number][]
  distanceKm: number
  /** true = straight-line fallback (OSRM unavailable), not a driving distance. */
  approx: boolean
}

interface Props {
  map: maplibregl.Map | null
  origin: { lng: number; lat: number } | null
  destinations: RouteDestination[]
  /** Called once ALL routes have resolved (driving route or straight fallback)
   *  so the parent can frame the full picture and read the distances. */
  onRoutes?: (routes: RouteResult[]) => void
}

// SitePlanLayer.beforeRoute() anchors its raster/polygon layers BELOW the layer
// with this exact id — all routes live in this one source/layer pair, so the id
// must not change or become per-destination.
const SOURCE_ID = 'landmark-route'
const LAYER_ID = 'landmark-route-line'
const DASH_LAYER_ID = 'landmark-route-line-dash'

function removeRoutes(map: maplibregl.Map, badges: maplibregl.Marker[]) {
  badges.forEach((b) => b.remove())
  badges.length = 0
  try {
    if (map.getLayer(DASH_LAYER_ID)) map.removeLayer(DASH_LAYER_ID)
    if (map.getLayer(LAYER_ID)) map.removeLayer(LAYER_ID)
    if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID)
  } catch {
    // map may have been destroyed during component unmount — ignore
  }
}

function createBadgeElement(text: string) {
  const el = document.createElement('div')
  el.textContent = text
  el.style.cssText = [
    'font-family: var(--font-body, sans-serif)',
    'font-size: 11px',
    'font-weight: 600',
    'line-height: 1',
    'padding: 5px 9px',
    'border-radius: 999px',
    'background: #1d4ed8',
    'color: #fff',
    'border: 1.5px solid #fff',
    'box-shadow: 0 1px 5px rgba(0,0,0,0.35)',
    'white-space: nowrap',
    'pointer-events: none',
  ].join(';')
  return el
}

export default function LandmarkRoute({ map, origin, destinations, onRoutes }: Props) {
  // Keep the callback in a ref so its identity never re-triggers the effect.
  const onRoutesRef = useRef(onRoutes)
  useEffect(() => { onRoutesRef.current = onRoutes }, [onRoutes])
  // Guards stale async responses when the selection changes mid-fetch.
  const seqRef = useRef(0)
  const badgesRef = useRef<maplibregl.Marker[]>([])

  // Re-run only when the actual endpoints change, not on array identity churn.
  const destKey = destinations.map((d) => `${d.id}:${d.lng}:${d.lat}`).join('|')

  useEffect(() => {
    if (!map) return

    if (!origin || destinations.length === 0) {
      removeRoutes(map, badgesRef.current)
      return
    }

    const seq = ++seqRef.current
    const from: [number, number] = [origin.lng, origin.lat]

    async function fetchRoute(dest: RouteDestination): Promise<RouteResult> {
      const to: [number, number] = [dest.lng, dest.lat]
      try {
        // OSRM demo server; prod CSP must allow router.project-osrm.org (next.config.ts).
        const url = `https://router.project-osrm.org/route/v1/driving/${from[0]},${from[1]};${to[0]},${to[1]}?geometries=geojson&overview=full`
        const res = await fetch(url)
        if (res.ok) {
          const data = await res.json()
          const route = data.routes?.[0]
          const geom = route?.geometry
          if (geom?.type === 'LineString' && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
            return {
              id: dest.id,
              coords: geom.coordinates as [number, number][],
              distanceKm: typeof route.distance === 'number'
                ? route.distance / 1000
                : haversineKm(origin!.lat, origin!.lng, dest.lat, dest.lng),
              approx: false,
            }
          }
        } else {
          console.error('[LandmarkRoute] API error', res.status)
        }
      } catch (err) {
        console.error('[LandmarkRoute] route fetch failed', err)
      }
      // Fallback: as-the-crow-flies connector so the user always sees WHERE the
      // landmark is relative to the site. Distance is then straight-line too.
      return {
        id: dest.id,
        coords: [from, to],
        distanceKm: haversineKm(origin!.lat, origin!.lng, dest.lat, dest.lng),
        approx: true,
      }
    }

    async function draw() {
      const results = await Promise.all(destinations.map(fetchRoute))
      if (seq !== seqRef.current) return // selection changed while fetching

      try {
        const data: GeoJSON.FeatureCollection = {
          type: 'FeatureCollection',
          features: results.map((r) => ({
            type: 'Feature' as const,
            properties: { approx: r.approx },
            geometry: { type: 'LineString' as const, coordinates: r.coords },
          })),
        }

        if (!map!.getSource(SOURCE_ID)) {
          map!.addSource(SOURCE_ID, { type: 'geojson', data })
        } else {
          ;(map!.getSource(SOURCE_ID) as maplibregl.GeoJSONSource).setData(data)
        }
        if (!map!.getLayer(LAYER_ID)) {
          map!.addLayer({
            id: LAYER_ID,
            type: 'line',
            source: SOURCE_ID,
            filter: ['!=', ['get', 'approx'], true],
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: { 'line-color': '#3b82f6', 'line-width': 4, 'line-opacity': 0.85 },
          })
          // Dashed twin = straight-line fallbacks, kept directly above the solid
          // layer so SitePlanLayer's beforeRoute anchor stays below both.
          map!.addLayer({
            id: DASH_LAYER_ID,
            type: 'line',
            source: SOURCE_ID,
            filter: ['==', ['get', 'approx'], true],
            layout: { 'line-join': 'round', 'line-cap': 'round' },
            paint: {
              'line-color': '#3b82f6',
              'line-width': 4,
              'line-opacity': 0.85,
              'line-dasharray': [1.2, 1.6],
            },
          })
        }

        // Distance badges at each route's midpoint.
        badgesRef.current.forEach((b) => b.remove())
        badgesRef.current = []
        for (const r of results) {
          const dest = destinations.find((d) => d.id === r.id)
          const mid = r.coords[Math.floor(r.coords.length / 2)]
          const dist = `${r.approx ? '~' : ''}${formatDistKm(r.distanceKm)}`
          const text = dest?.label ? `${dest.label} · ${dist}` : dist
          const marker = new maplibregl.Marker({ element: createBadgeElement(text), anchor: 'center' })
            .setLngLat(mid)
            .addTo(map!)
          badgesRef.current.push(marker)
        }

        onRoutesRef.current?.(results)
      } catch {
        // map torn down mid-draw — ignore
      }
    }

    draw()
    return () => { removeRoutes(map, badgesRef.current) }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, origin?.lng, origin?.lat, destKey])

  return null
}
