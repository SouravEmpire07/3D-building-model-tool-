'use client'

import { useEffect } from 'react'
import type maplibregl from 'maplibre-gl'

interface Props {
  map: maplibregl.Map | null
  from: { lng: number; lat: number } | null
  to: { lng: number; lat: number } | null
}

const SOURCE_ID = 'landmark-route'
const LAYER_ID = 'landmark-route-line'
const MAPTILER_KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY

function removeRoute(map: maplibregl.Map) {
  try {
    if (map.getLayer(LAYER_ID)) map.removeLayer(LAYER_ID)
    if (map.getSource(SOURCE_ID)) map.removeSource(SOURCE_ID)
  } catch {
    // map may have been destroyed during component unmount — ignore
  }
}

async function drawRoute(
  map: maplibregl.Map,
  from: { lng: number; lat: number },
  to: { lng: number; lat: number }
) {
  removeRoute(map)

  try {
    // geometries=geojson is required — without it MapTiler returns an encoded
    // polyline string (OSRM default) which cannot be used as a GeoJSON source.
    const url = `https://api.maptiler.com/directions/v2/route?origin=${from.lng},${from.lat}&destination=${to.lng},${to.lat}&profile=driving&geometries=geojson&key=${MAPTILER_KEY}`
    const res = await fetch(url)
    if (!res.ok) {
      console.error('[LandmarkRoute] API error', res.status, await res.text())
      return
    }
    const data = await res.json()

    const geometry = data.routes?.[0]?.geometry
    if (!geometry || typeof geometry !== 'object') {
      console.error('[LandmarkRoute] No GeoJSON geometry in response', data)
      return
    }

    if (!map.getSource(SOURCE_ID)) {
      map.addSource(SOURCE_ID, {
        type: 'geojson',
        data: { type: 'Feature', properties: {}, geometry },
      })
    } else {
      ;(map.getSource(SOURCE_ID) as maplibregl.GeoJSONSource).setData({
        type: 'Feature',
        properties: {},
        geometry,
      })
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
        },
      })
    }
  } catch (err) {
    console.error('[LandmarkRoute] drawRoute error', err)
  }
}

export default function LandmarkRoute({ map, from, to }: Props) {
  useEffect(() => {
    if (!map) return

    if (!from || !to) {
      removeRoute(map)
      return
    }

    drawRoute(map, from, to)

    return () => {
      removeRoute(map)
    }
  }, [map, from?.lng, from?.lat, to?.lng, to?.lat])

  return null
}
