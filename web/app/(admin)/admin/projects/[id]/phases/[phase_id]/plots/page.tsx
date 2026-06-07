import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createServerClient } from '@/lib/supabase/server'
import PlotList from '@/components/admin/PlotList'

interface PageProps {
  params: Promise<{ id: string; phase_id: string }>
}

export default async function PlotsPage({ params }: PageProps) {
  const { id, phase_id } = await params
  const supabase = await createServerClient()

  const [{ data: project }, { data: phase }, { data: plots }] = await Promise.all([
    supabase.from('projects').select('id, name').eq('id', id).single(),
    supabase.from('phases').select('id, name, display_order').eq('id', phase_id).eq('project_id', id).single(),
    supabase.from('plots').select('*').eq('phase_id', phase_id).order('plot_identifier'),
  ])

  if (!project || !phase) notFound()

  return (
    <div>
      <div className="flex items-center gap-2 text-sm text-gray-400 mb-6">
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
        <span className="text-gray-700">Plots</span>
      </div>

      <div className="flex items-center justify-between mb-8">
        <h1 className="text-xl font-semibold text-gray-900">Plots — {phase.name}</h1>
        <Link
          href={`/admin/projects/${id}/phases/${phase_id}/mapping`}
          className="px-3 py-1.5 border border-gray-300 text-gray-700 text-sm font-medium rounded-md hover:bg-gray-50 transition-colors"
        >
          Polygon Mapping
        </Link>
      </div>

      <PlotList plots={plots ?? []} projectId={id} phaseId={phase_id} />
    </div>
  )
}
