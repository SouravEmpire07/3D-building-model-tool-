import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createServerClient } from '@/lib/supabase/server'
import PlotForm from '@/components/admin/PlotForm'

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function NewPlotPage({ params }: PageProps) {
  const { id } = await params
  const supabase = await createServerClient()

  const { data: project } = await supabase
    .from('projects')
    .select('id, name, company_id')
    .eq('id', id)
    .single()

  if (!project) notFound()

  return (
    <div>
      <div className="flex items-center gap-2 text-sm text-gray-400 mb-6">
        <Link href="/admin/projects" className="hover:text-gray-700 transition-colors">
          Projects
        </Link>
        <span>/</span>
        <Link href={`/admin/projects/${id}`} className="hover:text-gray-700 transition-colors">
          {project.name}
        </Link>
        <span>/</span>
        <Link href={`/admin/projects/${id}/plots`} className="hover:text-gray-700 transition-colors">
          Plots
        </Link>
        <span>/</span>
        <span className="text-gray-700">New Plot</span>
      </div>

      <div className="mb-8">
        <h1 className="text-xl font-semibold text-gray-900">Add Plot</h1>
      </div>

      <PlotForm projectId={id} companyId={project.company_id} />
    </div>
  )
}
