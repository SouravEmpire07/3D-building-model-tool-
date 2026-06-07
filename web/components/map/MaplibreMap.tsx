'use client'

import { useEffect, useRef, useState } from 'react'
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

const MAPTILER_KEY = process.env.NEXT_PUBLIC_MAPTILER_KEY

// Default center: Bangalore
const DEFAULT_CENTER: [number, number] = [77.5946, 12.9716]
const DEFAULT_ZOOM = 10

export default function MaplibreMap({ projects }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const markersRef = useRef<maplibregl.Marker[]>([])
  const [mapInstance, setMapInstance] = useState<maplibregl.Map | null>(null)

  const [selectedProject, setSelectedProject] = useState<MapProject | null>(null)
  const [panelData, setPanelData] = useState<PanelData | null>(null)
  const [isPanelLoading, setIsPanelLoading] = useState(false)
  const [activeLandmark, setActiveLandmark] = useState<Landmark | null>(null)

  // Initialise map once
  useEffect(() => {
    if (!containerRef.current) return

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: `https://api.maptiler.com/maps/streets-v2/style.json?key=${MAPTILER_KEY}`,
      center: DEFAULT_CENTER,
      zoom: DEFAULT_ZOOM,
    })

    map.addControl(new maplibregl.NavigationControl(), 'top-right')

    map.on('load', () => setMapInstance(map))

    return () => {
      map.remove()
      setMapInstance(null)
    }
  }, [])

  // Render project pins once the map is loaded
  useEffect(() => {
    if (!mapInstance) return

    markersRef.current.forEach((m) => m.remove())
    markersRef.current = []

    const validProjects = projects.filter(
      (p): p is MapProject & { latitude: number; longitude: number } =>
        p.latitude !== null && p.longitude !== null
    )

    // Fit map to show all pins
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
      el.addEventListener('click', () => handlePinClick(project))

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([project.longitude, project.latitude])
        .addTo(mapInstance)

      markersRef.current.push(marker)
    })
  }, [mapInstance, projects])

  async function handlePinClick(project: MapProject) {
    setSelectedProject(project)
    setIsPanelLoading(true)
    setPanelData(null)
    setActiveLandmark(null)

    const supabase = createBrowserClient()

    const [phasesRes, landmarksRes] = await Promise.all([
      supabase
        .from('phases')
        .select(`
          id, name, display_order, site_plan_image_url,
          plots(status, total_price)
        `)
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

    setPanelData({
      phases,
      landmarks: (landmarksRes.data ?? []) as Landmark[],
    })
    setIsPanelLoading(false)
  }

  function handleClose() {
    setSelectedProject(null)
    setPanelData(null)
    setActiveLandmark(null)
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
    <div className="relative w-full h-full">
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
  )
}
