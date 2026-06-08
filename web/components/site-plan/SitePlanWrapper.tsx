'use client'

import dynamic from 'next/dynamic'
import type { SitePlanPlot } from './PlotPolygon'

const SitePlanViewer = dynamic(() => import('./SitePlanViewer'), { ssr: false })

interface Props {
  projectId: string
  imageUrl: string
  imageWidth: number
  imageHeight: number
  plots: SitePlanPlot[]
  projectSlug: string
}

export default function SitePlanWrapper(props: Props) {
  return (
    <div className="w-full h-full">
      <SitePlanViewer {...props} />
    </div>
  )
}
