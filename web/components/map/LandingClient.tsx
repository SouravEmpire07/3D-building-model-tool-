'use client'

import BrochureSection from './BrochureSection'

interface Props {
  projectName: string
  sitePlanImageUrl?: string
}

export default function LandingClient({ projectName, sitePlanImageUrl }: Props) {
  return (
    <BrochureSection
      projectName={projectName}
      sitePlanImageUrl={sitePlanImageUrl}
    />
  )
}
