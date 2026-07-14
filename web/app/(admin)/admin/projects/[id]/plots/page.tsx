import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createServerClient } from '@/lib/supabase/server'
import PlotList from '@/components/admin/PlotList'

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function PlotsPage({ params }: PageProps) {
  const { id } = await params
  const supabase = await createServerClient()

  const [{ data: project }, { data: plots }] = await Promise.all([
    supabase.from('projects').select('id, name, company_id').eq('id', id).single(),
    supabase.from('plots').select('*').eq('project_id', id).order('plot_identifier'),
  ])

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
        <span className="text-gray-700">Plots</span>
      </div>

      <div className="flex items-center justify-between mb-8">
        <h1 className="text-xl font-semibold text-gray-900">Plots — {project.name}</h1>
        <div className="flex items-center gap-3">
          <Link
            href={`/admin/projects/${id}/mapping`}
            className="px-3 py-1.5 border border-gray-300 text-gray-700 text-sm font-medium rounded-md hover:bg-gray-50 transition-colors"
          >
            Polygon Mapping
          </Link>
          <Link
            href={`/admin/projects/${id}/plots/new`}
            className="px-3 py-1.5 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 transition-colors"
          >
            + Add Plot
          </Link>
        </div>
      </div>

      <PlotList plots={plots ?? []} projectId={id} companyId={project.company_id} />
    </div>
  )
}
