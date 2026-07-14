import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createServerClient } from '@/lib/supabase/server'
import PlotForm from '@/components/admin/PlotForm'

interface PageProps {
  params: Promise<{ id: string; plot_id: string }>
}

export default async function EditPlotPage({ params }: PageProps) {
  const { id, plot_id } = await params
  const supabase = await createServerClient()

  const [{ data: project }, { data: plot }, { data: images }, { data: documents }, { data: charges }] =
    await Promise.all([
      supabase.from('projects').select('id, name, company_id').eq('id', id).single(),
      supabase.from('plots').select('*').eq('id', plot_id).eq('project_id', id).single(),
      supabase.from('plot_images').select('*').eq('plot_id', plot_id).order('display_order'),
      supabase.from('plot_documents').select('*').eq('plot_id', plot_id),
      supabase.from('plot_charges').select('*').eq('plot_id', plot_id).order('display_order'),
    ])

  if (!project || !plot) notFound()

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
        <span className="text-gray-700">{plot.plot_identifier}</span>
      </div>

      <div className="flex items-center justify-between mb-8">
        <h1 className="text-xl font-semibold text-gray-900">Edit Plot — {plot.plot_identifier}</h1>
        <Link
          href={`/admin/projects/${id}/plots`}
          className="px-3 py-1.5 border border-gray-300 text-gray-700 text-sm font-medium rounded-md hover:bg-gray-50 transition-colors"
        >
          ← Back to Plots
        </Link>
      </div>

      <PlotForm
        plot={plot}
        images={images ?? []}
        documents={documents ?? []}
        charges={charges ?? []}
        projectId={id}
        companyId={project.company_id}
      />
    </div>
  )
}
