'use client'

import { useEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'
import BrochureSection from './BrochureSection'
import MaplibreMap from './MaplibreMap'
import type { MapProject } from './MaplibreMap'

interface Props {
  mapProjects: MapProject[]
  projectName: string
  sitePlanImageUrl?: string
}

export default function LandingClient({ mapProjects, projectName, sitePlanImageUrl }: Props) {
  const [showMap, setShowMap] = useState(false)
  const mapOverlayRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (showMap && mapOverlayRef.current) {
      gsap.fromTo(mapOverlayRef.current, { opacity: 0 }, { opacity: 1, duration: 0.55, ease: 'power2.inOut' })
    }
  }, [showMap])

  return (
    <>
      {!showMap && (
        <BrochureSection
          projectName={projectName}
          sitePlanImageUrl={sitePlanImageUrl}
          onExplore={() => setShowMap(true)}
        />
      )}
      {showMap && (
        <div
          ref={mapOverlayRef}
          style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'var(--paper)' }}
        >
          <MaplibreMap projects={mapProjects} />
        </div>
      )}
    </>
  )
}
