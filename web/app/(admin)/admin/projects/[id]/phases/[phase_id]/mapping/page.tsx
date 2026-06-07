import { notFound } from 'next/navigation'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { createServerClient } from '@/lib/supabase/server'
import type { PlotRecord } from '@/components/site-plan/admin/PolygonEditor'

const PolygonEditor = dynamic(
  () => import('@/components/site-plan/admin/PolygonEditor'),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center h-full text-sm text-gray-400 bg-gray-50">
        Loading editor…
      </div>
    ),
  }
)

interface PageProps {
  params: Promise<{ id: string; phase_id: string }>
}

export default async function MappingPage({ params }: PageProps) {
  const { id, phase_id } = await params

  const supabase = await createServerClient()

  const [{ data: project }, { data: phase }, { data: plots }] = await Promise.all([
    supabase.from('projects').select('id, name').eq('id', id).single(),
    supabase
      .from('phases')
      .select('id, name, site_plan_image_url, site_plan_width, site_plan_height')
      .eq('id', phase_id)
      .eq('project_id', id)
      .single(),
    supabase
      .from('plots')
      .select('id, plot_identifier, polygon_coordinates, status')
      .eq('phase_id', phase_id)
      .order('created_at', { ascending: true }),
  ])

  if (!project || !phase) notFound()

  const hasImage =
    phase.site_plan_image_url &&
    phase.site_plan_width &&
    phase.site_plan_height

  const initialPlots: PlotRecord[] = (plots ?? []).map((p) => ({
    id: p.id,
    plot_identifier: p.plot_identifier,
    polygon_coordinates: p.polygon_coordinates as number[][] | null,
    status: p.status,
  }))

  return (
    <div className="flex flex-col h-[calc(100vh-0px)]">
      {/* Header strip */}
      <div className="shrink-0 px-6 py-4 bg-white border-b border-gray-200">
        <div className="flex items-center gap-2 text-sm text-gray-400 mb-3">
          <Link href="/admin/projects" className="hover:text-gray-700 transition-colors">
            Projects
          </Link>
          <span>/</span>
          <Link
            href={`/admin/projects/${id}?tab=phases`}
            className="hover:text-gray-700 transition-colors"
          >
            {project.name}
          </Link>
          <span>/</span>
          <Link
            href={`/admin/projects/${id}/phases/${phase_id}`}
            className="hover:text-gray-700 transition-colors"
          >
            {phase.name}
          </Link>
          <span>/</span>
          <span className="text-gray-700">Polygon Mapping</span>
        </div>

        <div className="flex items-center justify-between">
          <h1 className="text-lg font-semibold text-gray-900">
            Polygon Mapping — {phase.name}
          </h1>
          <div className="flex items-center gap-3">
            <Link
              href={`/admin/projects/${id}/phases/${phase_id}/plots`}
              className="px-3 py-1.5 border border-gray-300 text-gray-700 text-sm font-medium rounded-md hover:bg-gray-50 transition-colors"
            >
              Manage Plots →
            </Link>
            <Link
              href={`/admin/projects/${id}/phases/${phase_id}`}
              className="text-sm text-gray-500 hover:text-gray-700 transition-colors"
            >
              ← Back to Phase
            </Link>
          </div>
        </div>
      </div>

      {/* Editor or no-image state */}
      <div className="flex-1 min-h-0 -mx-6 overflow-hidden">
        {!hasImage ? (
          <div className="flex flex-col items-center justify-center h-full text-center px-8 bg-gray-50">
            <div className="text-4xl mb-4">🗺️</div>
            <h2 className="text-base font-semibold text-gray-900 mb-2">
              No site plan uploaded yet
            </h2>
            <p className="text-sm text-gray-500 mb-6 max-w-sm">
              Upload a site plan image for this phase before drawing plot polygons.
            </p>
            <Link
              href={`/admin/projects/${id}/phases/${phase_id}`}
              className="px-4 py-2 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 transition-colors"
            >
              Go to Phase Settings
            </Link>
          </div>
        ) : (
          <PolygonEditor
            phaseId={phase_id}
            sitePlanImageUrl={phase.site_plan_image_url!}
            sitePlanWidth={phase.site_plan_width!}
            sitePlanHeight={phase.site_plan_height!}
            initialPlots={initialPlots}
          />
        )}
      </div>
    </div>
  )
}
