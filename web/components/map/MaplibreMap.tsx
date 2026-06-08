'use client'

import { useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { createBrowserClient } from '@/lib/supabase/client'
import { createProjectPinElement } from './ProjectPin'
import SidePanel from './SidePanel'
import BottomSheet from './BottomSheet'
import LandmarkRoute from './LandmarkRoute'

export type MapProject = {
  id: string
  name: string
  slug: string
  latitude: number | null
  longitude: number | null
  thumbnail_url: string | null
  available_count: number
  starting_price: number | null
}

export type Landmark = {
  id: string
  name: string
  latitude: number
  longitude: number
}

export type Phase = {
  id: string
  name: string
  display_order: number
  site_plan_image_url: string | null
  available_count: number
  starting_price: number | null
}

export type PanelData = {
  phases: Phase[]
  landmarks: Landmark[]
}

interface Props {
  projects: MapProject[]
}

// Strip BOM character if accidentally included in env var
const MAPTILER_KEY = (process.env.NEXT_PUBLIC_MAPTILER_KEY ?? '').replace(/^﻿/, '')

const DEFAULT_CENTER: [number, number] = [77.5946, 12.9716]
const DEFAULT_ZOOM = 10

const PANEL_W = 416

export default function MaplibreMap({ projects }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const markersRef = useRef<Array<{ marker: maplibregl.Marker; el: HTMLElement }>>([])
  const mapRef = useRef<maplibregl.Map | null>(null)
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null)

  const [selectedProject, setSelectedProject] = useState<MapProject | null>(null)
  const [panelData, setPanelData] = useState<PanelData | null>(null)
  const [isPanelLoading, setIsPanelLoading] = useState(false)
  const [activeLandmark, setActiveLandmark] = useState<Landmark | null>(null)

  const totalProjects = projects.filter((p) => p.available_count > 0).length
  const totalAvailable = projects.reduce((s, p) => s + p.available_count, 0)

  useEffect(() => {
    if (!containerRef.current) return

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: `https://api.maptiler.com/maps/streets-v2/style.json?key=${MAPTILER_KEY}`,
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
      scrollZoom: true,
      dragPan: true,
      dragRotate: false,
    })

    mapRef.current = map
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right')
    map.on('load', () => setMapInstance(map))

    return () => {
      map.remove()
      mapRef.current = null
      setMapInstance(null)
    }
  }, [])

  useEffect(() => {
    if (!mapInstance) return

    markersRef.current.forEach(({ marker }) => marker.remove())
    markersRef.current = []

    const validProjects = projects.filter(
      (p): p is MapProject & { latitude: number; longitude: number } =>
        p.latitude !== null && p.longitude !== null
    )

    if (validProjects.length > 0) {
      if (validProjects.length === 1) {
        mapInstance.flyTo({ center: [validProjects[0].longitude, validProjects[0].latitude], zoom: 12 })
      } else {
        const bounds = new maplibregl.LngLatBounds()
        validProjects.forEach((p) => bounds.extend([p.longitude, p.latitude]))
        mapInstance.fitBounds(bounds, { padding: 80 })
      }
    }

    validProjects.forEach((project) => {
      const el = createProjectPinElement(project)
      el.addEventListener('click', () => handlePinClick(project, el))

      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([project.longitude, project.latitude])
        .addTo(mapInstance)

      markersRef.current.push({ marker, el })
    })

    if (validProjects.length === 1 && markersRef.current.length === 1) {
      handlePinClick(validProjects[0], markersRef.current[0].el)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapInstance, projects])

  async function handlePinClick(project: MapProject, clickedEl: HTMLElement) {
    markersRef.current.forEach(({ el }) => el.classList.remove('active'))
    clickedEl.classList.add('active')

    setSelectedProject(project)
    setIsPanelLoading(true)
    setPanelData(null)
    setActiveLandmark(null)

    // Re-center the pin in the visible area left of the side panel
    if (mapRef.current && project.latitude != null && project.longitude != null) {
      mapRef.current.easeTo({
        center: [project.longitude, project.latitude],
        zoom: Math.max(mapRef.current.getZoom(), 13),
        padding: { right: PANEL_W, top: 0, bottom: 0, left: 0 },
        duration: 500,
      })
    }

    const supabase = createBrowserClient()

    const [phasesRes, landmarksRes] = await Promise.all([
      supabase
        .from('phases')
        .select(`id, name, display_order, site_plan_image_url, plots(status, total_price)`)
        .eq('project_id', project.id)
        .order('display_order'),
      supabase
        .from('landmarks')
        .select('id, name, latitude, longitude')
        .eq('project_id', project.id),
    ])

    const phases: Phase[] = (phasesRes.data ?? []).map((ph) => {
      const plots = (ph.plots as { status: string; total_price: number | null }[]) ?? []
      const available = plots.filter((pl) => pl.status === 'available').length
      const prices = plots.map((pl) => pl.total_price).filter((v): v is number => v !== null)
      return {
        id: ph.id,
        name: ph.name,
        display_order: ph.display_order,
        site_plan_image_url: ph.site_plan_image_url,
        available_count: available,
        starting_price: prices.length > 0 ? Math.min(...prices) : null,
      }
    })

    setPanelData({ phases, landmarks: (landmarksRes.data ?? []) as Landmark[] })
    setIsPanelLoading(false)
  }

  function handleClose() {
    markersRef.current.forEach(({ el }) => el.classList.remove('active'))
    setSelectedProject(null)
    setPanelData(null)
    setActiveLandmark(null)
    mapRef.current?.easeTo({ padding: { right: 0, top: 0, bottom: 0, left: 0 }, duration: 350 })
  }

  function handleLandmarkSelect(landmark: Landmark | null) {
    setActiveLandmark(landmark)
  }

  const routeFrom =
    selectedProject?.latitude && selectedProject?.longitude
      ? { lat: selectedProject.latitude, lng: selectedProject.longitude }
      : null

  const routeTo = activeLandmark
    ? { lat: activeLandmark.latitude, lng: activeLandmark.longitude }
    : null

  return (
    <div className="flex flex-col h-full">
      {/* Topbar — 68px */}
      <div
        style={{
          height: 68,
          flexShrink: 0,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 34px',
          background: 'var(--paper)',
          borderBottom: '1px solid var(--n-100)',
          zIndex: 40,
        }}
      >
        {/* Left: logo (links back to brochure) */}
        <Link href="/" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none' }}>
          <Image src="/logo-ink.png" alt="NAVA" height={30} width={75} style={{ height: 30, width: 'auto' }} />
          <span style={{
            fontFamily: 'var(--font-body)',
            fontSize: 10,
            letterSpacing: '0.22em',
            textTransform: 'uppercase',
            color: 'var(--n-500)',
            borderLeft: '1px solid var(--n-300)',
            paddingLeft: 10,
          }}>
            by XSquared
          </span>
        </Link>

        {/* Right: counts + callback button */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 21 }}>
          <span style={{ fontFamily: 'var(--font-body)', fontSize: 14, color: 'var(--n-500)' }}>
            <strong style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)', fontSize: 23, fontWeight: 700 }}>
              {totalProjects}
            </strong>
            {' '}projects ·{' '}
            <strong style={{ fontFamily: 'var(--font-display)', color: 'var(--ink)', fontSize: 23, fontWeight: 700 }}>
              {totalAvailable}
            </strong>
            {' '}plots available
          </span>
          <button
            onClick={() => window.dispatchEvent(new CustomEvent('open-entry-popup'))}
            style={{
              background: 'var(--indian-red)',
              color: '#fff',
              fontFamily: 'var(--font-body)',
              fontWeight: 500,
              fontSize: 14,
              padding: '11px 24px',
              border: 'none',
              borderRadius: 4,
              cursor: 'pointer',
              transition: 'background .18s',
              whiteSpace: 'nowrap',
            }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = 'var(--indian-700)' }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = 'var(--indian-red)' }}
          >
            Request callback
          </button>
        </div>
      </div>

      {/* Map area — data-lenis-prevent stops Lenis from eating MapLibre wheel events */}
      <div className="flex-1 relative overflow-hidden" data-lenis-prevent>
        <div ref={containerRef} className="w-full h-full" />

        <LandmarkRoute map={mapInstance} from={routeFrom} to={routeTo} />

        {/* Desktop side panel */}
        <div className="hidden md:block absolute inset-0 pointer-events-none">
          <div className="pointer-events-auto h-full">
            <SidePanel
              project={selectedProject}
              data={panelData}
              loading={isPanelLoading}
              activeLandmark={activeLandmark}
              onClose={handleClose}
              onLandmarkSelect={handleLandmarkSelect}
            />
          </div>
        </div>

        {/* Mobile bottom sheet */}
        <div className="md:hidden absolute inset-0 pointer-events-none">
          <div className="pointer-events-auto h-full relative">
            <BottomSheet
              project={selectedProject}
              data={panelData}
              loading={isPanelLoading}
              activeLandmark={activeLandmark}
              onClose={handleClose}
              onLandmarkSelect={handleLandmarkSelect}
            />
          </div>
        </div>
      </div>
    </div>
  )
}
