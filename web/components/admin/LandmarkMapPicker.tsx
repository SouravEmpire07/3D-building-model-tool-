'use client'

import { useEffect, useRef } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import type { Tables } from '@/types/database'

type Landmark = Tables<'landmarks'>

interface ProjectRef {
  name: string
  latitude: number
  longitude: number
}

interface LandmarkMapPickerProps {
  /** All the company's projects — dark reference pins. */
  projects: ProjectRef[]
  landmarks: Landmark[]
  pendingLat: number | null
  pendingLng: number | null
  onLocationPick: (lat: number, lng: number) => void
}

export default function LandmarkMapPicker({
  projects,
  landmarks,
  pendingLat,
  pendingLng,
  onLocationPick,
}: LandmarkMapPickerProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const landmarkMarkersRef = useRef<Map<string, maplibregl.Marker>>(new Map())
  const pendingMarkerRef = useRef<maplibregl.Marker | null>(null)
  // true when click placed the pending marker — skip the prop-sync effect for that tick
  const clickOriginRef = useRef(false)

  // ─── Map init ────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!containerRef.current) return
    const container = containerRef.current

    const stopWheel = (e: WheelEvent) => { e.stopPropagation(); e.preventDefault() }
    container.addEventListener('wheel', stopWheel, { passive: false })

    const center: [number, number] = projects.length > 0
      ? [projects[0].longitude, projects[0].latitude]
      : [78.9629, 20.5937]

    const map = new maplibregl.Map({
      container,
      style: '/api/map/esri-style',
      center,
      zoom: projects.length > 0 ? 11 : 4,
      // Cap zoom: past ~18 the free ESRI satellite imagery has no more native
      // resolution, so zooming further only upscales the last tile into blur.
      maxZoom: 18,
      scrollZoom: true,
      dragPan: true,
      dragRotate: true,
      pitchWithRotate: true,
    })

    map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), 'top-right')
    // Maximise: pseudo:true expands the map to fill the browser window via CSS,
    // not the native OS fullscreen takeover.
    map.addControl(new maplibregl.FullscreenControl({ pseudo: true }), 'top-right')
    mapRef.current = map

    // Project pins — dark, non-interactive references (one per project)
    projects.forEach((p) => {
      new maplibregl.Marker({ color: '#111827' })
        .setLngLat([p.longitude, p.latitude])
        .setPopup(new maplibregl.Popup({ offset: 25 }).setText(p.name))
        .addTo(map)
    })

    // Frame every project (and existing landmarks) rather than just the first.
    const framed = [
      ...projects.map((p) => [p.longitude, p.latitude] as [number, number]),
      ...landmarks.map((lm) => [lm.longitude, lm.latitude] as [number, number]),
    ]
    if (framed.length > 1) {
      const bounds = framed.reduce(
        (b, c) => b.extend(c),
        new maplibregl.LngLatBounds(framed[0], framed[0]),
      )
      map.fitBounds(bounds, { padding: 60, maxZoom: 13, duration: 0 })
    }

    // Existing landmark pins
    landmarks.forEach((lm) => {
      const marker = new maplibregl.Marker({ color: '#3b82f6' })
        .setLngLat([lm.longitude, lm.latitude])
        .setPopup(new maplibregl.Popup({ offset: 25 }).setText(lm.name))
        .addTo(map)
      landmarkMarkersRef.current.set(lm.id, marker)
    })

    map.on('click', (e) => {
      const { lat, lng } = e.lngLat
      if (pendingMarkerRef.current) {
        pendingMarkerRef.current.setLngLat([lng, lat])
      } else {
        pendingMarkerRef.current = new maplibregl.Marker({ color: '#f59e0b' })
          .setLngLat([lng, lat])
          .addTo(map)
      }
      clickOriginRef.current = true
      onLocationPick(lat, lng)
    })

    return () => {
      container.removeEventListener('wheel', stopWheel)
      map.remove()
      mapRef.current = null
      landmarkMarkersRef.current.clear()
      pendingMarkerRef.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ─── Sync landmark markers when list changes ─────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    landmarkMarkersRef.current.forEach((marker, id) => {
      if (!landmarks.find((lm) => lm.id === id)) {
        marker.remove()
        landmarkMarkersRef.current.delete(id)
      }
    })

    landmarks.forEach((lm) => {
      if (!landmarkMarkersRef.current.has(lm.id)) {
        const marker = new maplibregl.Marker({ color: '#3b82f6' })
          .setLngLat([lm.longitude, lm.latitude])
          .setPopup(new maplibregl.Popup({ offset: 25 }).setText(lm.name))
          .addTo(map)
        landmarkMarkersRef.current.set(lm.id, marker)
      }
    })
  }, [landmarks])

  // ─── Sync pending marker when lat/lng typed into inputs ──────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!map) return

    if (clickOriginRef.current) {
      clickOriginRef.current = false
      return
    }

    if (
      pendingLat === null || pendingLng === null ||
      isNaN(pendingLat) || isNaN(pendingLng) ||
      !isFinite(pendingLat) || !isFinite(pendingLng)
    ) {
      pendingMarkerRef.current?.remove()
      pendingMarkerRef.current = null
      return
    }

    const lngLat: [number, number] = [pendingLng, pendingLat]
    if (pendingMarkerRef.current) {
      pendingMarkerRef.current.setLngLat(lngLat)
    } else {
      pendingMarkerRef.current = new maplibregl.Marker({ color: '#f59e0b' })
        .setLngLat(lngLat)
        .addTo(map)
    }

    map.flyTo({ center: lngLat, zoom: Math.max(map.getZoom(), 12), duration: 500 })
  }, [pendingLat, pendingLng])

  return (
    <div className="space-y-1">
      <div
        ref={containerRef}
        style={{ touchAction: 'none' }}
        className="w-full h-72 rounded-md overflow-hidden border border-gray-300"
      />
      <p className="text-xs text-gray-400">
        Click the map to drop a pin, or type coordinates below.
        <span className="ml-2 inline-flex items-center gap-1">
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#111827]" /> Project
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#3b82f6] ml-2" /> Landmark
          <span className="inline-block w-2.5 h-2.5 rounded-full bg-[#f59e0b] ml-2" /> Pending
        </span>
      </p>
    </div>
  )
}
