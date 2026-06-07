'use client'

import dynamic from 'next/dynamic'
import type { SitePlanPlot } from './PlotPolygon'

// Dynamic import with ssr:false must live in a Client Component
const SitePlanViewer = dynamic(() => import('./SitePlanViewer'), { ssr: false })

interface Props {
  phaseId: string
  imageUrl: string
  imageWidth: number
  imageHeight: number
  plots: SitePlanPlot[]
  projectSlug: string
  phaseOrder: number
}

export default function SitePlanWrapper(props: Props) {
  return (
    <div className="w-full h-full">
      <SitePlanViewer {...props} />
    </div>
  )
}
