import { createStaticClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import SitePlanViewerClient from '@/components/site-plan/SitePlanViewerClient'
import type { SitePlanPlot, SitePlanProject } from '@/components/site-plan/types'
import { getCompanyLogos } from '@/lib/company'

// ISR: the plan image + plot geometry change rarely; live plot status is kept
// fresh client-side via a Supabase Realtime subscription, so this stays
// cacheable. No searchParams/cookies are read here → route remains static-ish.
export const revalidate = 30

export function generateStaticParams() {
  return []
}

interface Params {
  slug: string
}

export default async function SitePlanPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params
  const supabase = createStaticClient()

  const [{ data: project }, logos] = await Promise.all([
    supabase
      .from('projects')
      .select('id, name, slug, site_plan_image_url, site_plan_width, site_plan_height, brochure_url')
      .eq('slug', slug)
      .eq('is_published', true)
      .single(),
    getCompanyLogos(),
  ])

  if (!project) notFound()

  const { data: plots } = await supabase
    .from('plots')
    .select(
      'id, plot_identifier, status, phase_name, polygon_coordinates, width_ft, depth_ft, area_sqft, facing, site_dimension, total_price, cost_per_sqft, survey_number, boundaries_description, tour_360_url'
    )
    .eq('project_id', project.id)
    .not('polygon_coordinates', 'is', null)

  const viewerProject: SitePlanProject = {
    id: project.id,
    name: project.name,
    slug: project.slug,
    imageUrl: project.site_plan_image_url,
    imgW: project.site_plan_width ?? 1280,
    imgH: project.site_plan_height ?? 840,
    brochureUrl: project.brochure_url,
  }

  return (
    <div style={{ height: '100dvh', overflow: 'hidden' }}>
      <SitePlanViewerClient
        project={viewerProject}
        plots={(plots ?? []) as unknown as SitePlanPlot[]}
        logoDark={logos.logoDark}
        logoWhite={logos.logoWhite}
        xsquaredLogo={logos.xsquared}
      />
    </div>
  )
}
