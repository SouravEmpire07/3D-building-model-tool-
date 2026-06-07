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

  useEffect(() => {
    if (!containerRef.current) return

    const hasPin = latitude !== null && longitude !== null
    const center: [number, number] = hasPin
      ? [longitude!, latitude!]
      : [78.9629, 20.5937]

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: `https://api.maptiler.com/maps/streets-v2/style.json?key=${process.env.NEXT_PUBLIC_MAPTILER_KEY}`,
      center,
      zoom: hasPin ? 10 : 4,
    })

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
      onPinChange(lat, lng)
    })

    return () => {
      map.remove()
      mapRef.current = null
      markerRef.current = null
    }
  }, []) // intentionally run once on mount only

  return (
    <div
      ref={containerRef}
      className="w-full h-52 rounded-md overflow-hidden border border-gray-300"
    />
  )
}
