'use client'

import dynamic from 'next/dynamic'
import type { SitePlanPlot, SitePlanProject } from './types'

// Keep the client-only viewer out of the server-rendered route.
const SitePlanViewer = dynamic(() => import('./SitePlanViewer'), { ssr: false })

interface Props {
  project: SitePlanProject
  plots: SitePlanPlot[]
  logoDark?: string | null
  logoWhite?: string | null
  xsquaredLogo?: string | null
}

export default function SitePlanViewerClient(props: Props) {
  return <SitePlanViewer {...props} />
}
