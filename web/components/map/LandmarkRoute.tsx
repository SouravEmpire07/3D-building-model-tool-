'use client'

import { useEffect, useRef } from 'react'
import maplibregl from 'maplibre-gl'

interface Props {
  map: maplibregl.Map | null
  from: { lng: number; lat: number } | null
  to: { lng: number; lat: number } | null
}

const SOURCE_ID = 'landmark-route'
const LAYER_ID = 'landmark-route-line'

function createLandmarkPinElement(): HTMLElement {
  const SIZE = 28
  const wrapper = document.createElement('div')
  wrapper.style.cssText = `width:${SIZE}px;height:${SIZE + 8}px;position:relative;pointer-events:none;`

  const head = document.createElement('div')
  head.style.cssText = `
    width:${SIZE}px;height:${SIZE}px;
    border-radius:50% 50% 50% 4px;
    transform:rotate(-45deg);
    background:#3b82f6;
    box-shadow:0 2px 8px rgba(0,0,0,0.35);
    display:flex;align-items:center;justify-content:center;
  `

  const dot = document.createElement('div')
  dot.style.cssText = `
    width:9px;height:9px;border-radius:50%;
    background:#fff;transform:rotate(45deg);
  `

  head.appendChild(dot)
  wrapper.appendChild(head)
  return wrapper
}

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
    const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?geometries=geojson&overview=full`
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
  const landmarkMarkerRef = useRef<maplibregl.Marker | null>(null)

  useEffect(() => {
    if (!map) return

    if (!from || !to) {
      removeRoute(map)
      landmarkMarkerRef.current?.remove()
      landmarkMarkerRef.current = null
      return
    }

    drawRoute(map, from, to)

    // Place landmark pin at the destination
    if (landmarkMarkerRef.current) {
      landmarkMarkerRef.current.setLngLat([to.lng, to.lat])
    } else {
      landmarkMarkerRef.current = new maplibregl.Marker({
        element: createLandmarkPinElement(),
        anchor: 'bottom',
      })
        .setLngLat([to.lng, to.lat])
        .addTo(map)
    }

    return () => {
      removeRoute(map)
      landmarkMarkerRef.current?.remove()
      landmarkMarkerRef.current = null
    }
  }, [map, from?.lng, from?.lat, to?.lng, to?.lat])

  return null
}
