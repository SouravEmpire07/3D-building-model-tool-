import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createServerClient } from '@/lib/supabase/server'
import PhaseForm from '@/components/admin/PhaseForm'

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function NewPhasePage({ params }: PageProps) {
  const { id } = await params

  const supabase = await createServerClient()

  const { data: project } = await supabase
    .from('projects')
    .select('id, name, slug')
    .eq('id', id)
    .single()

  if (!project) notFound()

  const { data: existingPhases } = await supabase
    .from('phases')
    .select('display_order')
    .eq('project_id', id)
    .order('display_order', { ascending: false })
    .limit(1)

  const nextDisplayOrder = existingPhases && existingPhases.length > 0
    ? existingPhases[0].display_order + 1
    : 1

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
        <span className="text-gray-700">New Phase</span>
      </div>

      <h1 className="text-xl font-semibold text-gray-900 mb-8">Add Phase</h1>

      <PhaseForm
        projectId={id}
        nextDisplayOrder={nextDisplayOrder}
      />
    </div>
  )
}
