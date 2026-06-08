'use client'

import { useEffect, useRef } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'

interface MapPinPickerProps {
  latitude: number | null
  longitude: number | null
  onPinChange: (lat: number, lng: number) => void
}

export default function MapPinPicker({ latitude, longitude, onPinChange }: MapPinPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const markerRef = useRef<maplibregl.Marker | null>(null)
  // true when a map click caused the last lat/lng change — skip flyTo for those
  const clickOriginRef = useRef(false)

  // ─── Map init (once) ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current) return

    const container = containerRef.current

    const stopWheel = (e: WheelEvent) => { e.stopPropagation(); e.preventDefault() }
    container.addEventListener('wheel', stopWheel, { passive: false })

    const hasPin = latitude !== null && longitude !== null
    const center: [number, number] = hasPin ? [longitude!, latitude!] : [78.9629, 20.5937]

    const map = new maplibregl.Map({
      container,
      style: `https://api.maptiler.com/maps/streets-v2/style.json?key=${process.env.NEXT_PUBLIC_MAPTILER_KEY}`,
      center,
      zoom: hasPin ? 10 : 4,
      scrollZoom: true,
      dragPan: true,
      dragRotate: false,
    })

    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right')
    mapRef.current = map

    if (hasPin) {
      markerRef.current = new maplibregl.Marker({ color: '#111827' })
        .setLngLat([longitude!, latitude!])
        .addTo(map)
    }

    map.on('click', (e) => {
      const { lat, lng } = e.lngLat
      if (markerRef.current) {
        markerRef.current.setLngLat([lng, lat])
      } else {
        markerRef.current = new maplibregl.Marker({ color: '#111827' })
          .setLngLat([lng, lat])
          .addTo(map)
      }
      // flag so the sync effect knows not to flyTo — map is already centred here
      clickOriginRef.current = true
      onPinChange(lat, lng)
    })

    return () => {
      container.removeEventListener('wheel', stopWheel)
      map.remove()
      mapRef.current = null
      markerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ─── Sync marker + view when lat/lng typed into the inputs ───────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    // If the change came from a map click, don't flyTo (map is already there)
    if (clickOriginRef.current) {
      clickOriginRef.current = false
      return
    }

    if (
      latitude === null || longitude === null ||
      isNaN(latitude) || isNaN(longitude) ||
      !isFinite(latitude) || !isFinite(longitude)
    ) return

    const lngLat: [number, number] = [longitude, latitude]

    if (markerRef.current) {
      markerRef.current.setLngLat(lngLat)
    } else {
      markerRef.current = new maplibregl.Marker({ color: '#111827' })
        .setLngLat(lngLat)
        .addTo(map)
    }

    map.flyTo({ center: lngLat, zoom: Math.max(map.getZoom(), 12), duration: 600 })
  }, [latitude, longitude])

  return (
    <div
      ref={containerRef}
      style={{ touchAction: 'none' }}
      className="w-full h-80 rounded-md overflow-hidden border border-gray-300"
    />
  )
}
