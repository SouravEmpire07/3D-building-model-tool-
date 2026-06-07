import { createServerClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import type { SitePlanPlot } from '@/components/site-plan/PlotPolygon'
import type { PixelCoord } from '@/lib/leaflet-coords'
import SiteVisitForm from '@/components/forms/SiteVisitForm'
import SitePlanWrapper from '@/components/site-plan/SitePlanWrapper'

interface Params {
  slug: string
  order: string
}

export default async function SitePlanPage({ params }: { params: Promise<Params> }) {
  const { slug, order } = await params
  const displayOrder = parseInt(order, 10)

  if (isNaN(displayOrder)) notFound()

  const supabase = await createServerClient()

  // Fetch project
  const { data: project } = await supabase
    .from('projects')
    .select('id, name, slug, brochure_url')
    .eq('slug', slug)
    .eq('is_published', true)
    .single()

  if (!project) notFound()

  // Fetch all phases for tab navigation
  const { data: allPhases } = await supabase
    .from('phases')
    .select('id, name, display_order')
    .eq('project_id', project.id)
    .order('display_order', { ascending: true })

  // Fetch current phase with plots
  const { data: phase } = await supabase
    .from('phases')
    .select(
      `id, name, display_order, site_plan_image_url, site_plan_width, site_plan_height, brochure_url,
       plots(id, plot_identifier, status, polygon_coordinates, width_ft, depth_ft, area_sqft, facing, total_price, cost_per_sqft)`
    )
    .eq('project_id', project.id)
    .eq('display_order', displayOrder)
    .single()

  if (!phase) notFound()

  if (!phase.site_plan_image_url || !phase.site_plan_width || !phase.site_plan_height) {
    return (
      <div className="min-h-screen flex items-center justify-center text-neutral-500 text-sm">
        Site plan not yet available for this phase.
      </div>
    )
  }

  const plots: SitePlanPlot[] = ((phase.plots ?? []) as Array<{
    id: string
    plot_identifier: string
    status: string
    polygon_coordinates: unknown
    width_ft: number | null
    depth_ft: number | null
    area_sqft: number | null
    facing: string | null
    total_price: number | null
    cost_per_sqft: number | null
  }>).map((p) => ({
    id: p.id,
    plot_identifier: p.plot_identifier,
    status: p.status as 'available' | 'booked' | 'blocked',
    polygon_coordinates: Array.isArray(p.polygon_coordinates)
      ? (p.polygon_coordinates as PixelCoord[])
      : null,
    width_ft: p.width_ft,
    depth_ft: p.depth_ft,
    area_sqft: p.area_sqft,
    facing: p.facing,
    total_price: p.total_price,
    cost_per_sqft: p.cost_per_sqft,
  }))

  const available = plots.filter((p) => p.status === 'available').length
  const phases = allPhases ?? []

  return (
    <div className="flex flex-col" style={{ height: 'calc(100vh - 60px)' }}>
      {/* Header */}
      <div className="flex-shrink-0 bg-white border-b border-neutral-200">
        <div className="flex items-center justify-between px-4 md:px-6 py-3">
          {/* Breadcrumb */}
          <div className="flex items-center gap-2 text-sm">
            <Link href="/" className="text-neutral-400 hover:text-neutral-700 transition-colors">
              Home
            </Link>
            <span className="text-neutral-300">/</span>
            <span className="text-neutral-700 font-medium">{project.name}</span>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-3">
            {phase.brochure_url && (
              <a
                href={phase.brochure_url}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden md:inline-flex items-center gap-1.5 text-xs text-neutral-500 hover:text-neutral-800 border border-neutral-200 rounded-lg px-3 py-1.5 transition-colors"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                Brochure
              </a>
            )}
            <SiteVisitForm
              projectId={project.id}
              phaseId={phase.id}
              plotId={null}
              trigger={
                <button className="px-3 py-1.5 bg-neutral-900 text-white text-xs font-medium rounded-lg hover:bg-neutral-700 transition-colors">
                  Book Visit
                </button>
              }
            />
          </div>
        </div>

        {/* Phase tabs + stats */}
        <div className="flex items-center justify-between px-4 md:px-6 pb-0">
          <div className="flex gap-1 overflow-x-auto">
            {phases.map((ph) => (
              <Link
                key={ph.id}
                href={`/project/${slug}/phase/${ph.display_order}`}
                className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                  ph.display_order === displayOrder
                    ? 'border-neutral-900 text-neutral-900'
                    : 'border-transparent text-neutral-400 hover:text-neutral-700'
                }`}
              >
                {ph.name}
              </Link>
            ))}
          </div>

          <div className="flex items-center gap-1.5 pb-1 text-xs text-neutral-500 shrink-0">
            <span className="inline-block w-2 h-2 rounded-full bg-[#22c55e]" />
            <span>{available} available</span>
          </div>
        </div>
      </div>

      {/* Viewer fills remaining height */}
      <div className="flex-1 min-h-0">
        <SitePlanWrapper
          phaseId={phase.id}
          imageUrl={phase.site_plan_image_url}
          imageWidth={phase.site_plan_width}
          imageHeight={phase.site_plan_height}
          plots={plots}
          projectSlug={slug}
          phaseOrder={displayOrder}
        />
      </div>
    </div>
  )
}
