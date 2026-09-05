'use client'

import dynamic from 'next/dynamic'

const BrochureSection = dynamic(
  () => import('./BrochureSection'),
  { ssr: false }
)

interface Props {
  projectName: string
  projectSlug: string
  heroImageUrl?: string
  floatingPlaneImageUrl?: string
  photos: string[]
  logoDark?: string | null
  xsquaredLogo?: string | null
}

export default function ProjectLandingClient({ projectName, projectSlug, heroImageUrl, floatingPlaneImageUrl, photos, logoDark, xsquaredLogo }: Props) {
  return (
    <BrochureSection
      projectName={projectName}
      projectSlug={projectSlug}
      heroImageUrl={heroImageUrl}
      floatingPlaneImageUrl={floatingPlaneImageUrl}
      photos={photos}
      logoDark={logoDark}
      xsquaredLogo={xsquaredLogo}
    />
  )
}
