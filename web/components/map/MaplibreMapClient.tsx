'use client'

import { Suspense } from 'react'
import dynamic from 'next/dynamic'
import { useSearchParams } from 'next/navigation'
import type { MapProject } from './MaplibreMap'

const MaplibreMap = dynamic(() => import('./MaplibreMap'), { ssr: false })

interface Props {
  projects: MapProject[]
  logoDark?: string
  logoWhite?: string
  xsquaredLogo?: string | null
}

function MapWithParams({ projects, logoDark, logoWhite, xsquaredLogo }: Props) {
  // Read ?project= on the client so the /map route stays statically cacheable
  const searchParams = useSearchParams()
  const initialSlug = searchParams.get('project') ?? undefined

  return (
    <MaplibreMap
      projects={projects}
      initialSlug={initialSlug}
      logoDark={logoDark}
      logoWhite={logoWhite}
      xsquaredLogo={xsquaredLogo}
    />
  )
}

export default function MaplibreMapClient({ projects, logoDark, logoWhite, xsquaredLogo }: Props) {
  return (
    <Suspense fallback={null}>
      <MapWithParams projects={projects} logoDark={logoDark} logoWhite={logoWhite} xsquaredLogo={xsquaredLogo} />
    </Suspense>
  )
}
