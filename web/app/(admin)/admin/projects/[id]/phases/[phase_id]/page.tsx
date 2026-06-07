import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createServerClient } from '@/lib/supabase/server'
import PhaseForm from '@/components/admin/PhaseForm'

interface PageProps {
  params: Promise<{ id: string; phase_id: string }>
}

export default async function EditPhasePage({ params }: PageProps) {
  const { id, phase_id } = await params

  const supabase = await createServerClient()

  const { data: project } = await supabase
    .from('projects')
    .select('id, name, slug')
    .eq('id', id)
    .single()

  if (!project) notFound()

  const { data: phase } = await supabase
    .from('phases')
    .select('*')
    .eq('id', phase_id)
    .eq('project_id', id)
    .single()

  if (!phase) notFound()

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
        <span className="text-gray-700">{phase.name}</span>
      </div>

      <div className="flex items-center justify-between mb-8">
        <h1 className="text-xl font-semibold text-gray-900">Edit Phase</h1>
        <div className="flex gap-3">
          <Link
            href={`/admin/projects/${id}/phases/${phase_id}/mapping`}
            className="px-3 py-1.5 border border-gray-300 text-gray-700 text-sm font-medium rounded-md hover:bg-gray-50 transition-colors"
          >
            Polygon Mapping
          </Link>
          <Link
            href={`/admin/projects/${id}/phases/${phase_id}/plots`}
            className="px-3 py-1.5 border border-gray-300 text-gray-700 text-sm font-medium rounded-md hover:bg-gray-50 transition-colors"
          >
            Manage Plots
          </Link>
        </div>
      </div>

      <PhaseForm phase={phase} projectId={id} />
    </div>
  )
}
