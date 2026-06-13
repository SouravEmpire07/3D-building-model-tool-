import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createServerClient } from '@/lib/supabase/server'
import ProjectForm from '@/components/admin/ProjectForm'
import LandmarkManager from '@/components/admin/LandmarkManager'
import ProjectDocumentsManager from '@/components/admin/ProjectDocumentsManager'


interface PageProps {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tab?: string }>
}

export default async function ProjectDetailPage({ params, searchParams }: PageProps) {
  const { id } = await params
  const { tab = 'details' } = await searchParams

  const supabase = await createServerClient()

  const [{ data: project }, { count }, { data: landmarks }, { data: documents }] = await Promise.all([
    supabase.from('projects').select('*').eq('id', id).single(),
    supabase.from('plots').select('*', { count: 'exact', head: true }).eq('project_id', id).not('polygon_coordinates', 'is', null),
    supabase.from('landmarks').select('*').eq('project_id', id).order('created_at'),
    supabase.from('project_documents').select('*').eq('project_id', id).order('display_order'),
  ])

  if (!project) notFound()

  const tabs = [
    { key: 'details', label: 'Project Details' },
    { key: 'landmarks', label: 'Landmarks' },
    { key: 'documents', label: 'Documents & Media' },
  ]

  return (
    <div>
      <div className="flex items-center gap-2 text-sm text-gray-400 mb-6">
        <Link href="/admin/projects" className="hover:text-gray-700 transition-colors">
          Projects
        </Link>
        <span>/</span>
        <span className="text-gray-700">{project.name}</span>
      </div>

      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">{project.name}</h1>
          <p className="text-sm text-gray-400 font-mono mt-0.5">{project.slug}</p>
        </div>
        <span
          className={`mt-1 inline-flex items-center px-2.5 py-1 rounded text-xs font-medium ${
            project.is_published
              ? 'bg-green-50 text-green-700'
              : 'bg-gray-100 text-gray-500'
          }`}
        >
          {project.is_published ? 'Published' : 'Draft'}
        </span>
      </div>

      <div className="flex gap-1 border-b border-gray-200 mb-8">
        {tabs.map(({ key, label }) => (
          <Link
            key={key}
            href={key === 'details' ? `/admin/projects/${id}` : `/admin/projects/${id}?tab=${key}`}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
              tab === key
                ? 'border-gray-900 text-gray-900'
                : 'border-transparent text-gray-500 hover:text-gray-700'
            }`}
          >
            {label}
          </Link>
        ))}
      </div>

      {tab === 'details' && (
        <>
          <ProjectForm project={project} />

          <div className="mt-8 pt-8 border-t border-gray-200">
            <h2 className="text-sm font-medium text-gray-700 mb-4">Manage</h2>
            <div className="flex gap-3">
              <Link
                href={`/admin/projects/${id}/plots`}
                className="flex items-center gap-2 px-4 py-3 bg-white border border-gray-200 rounded-lg hover:border-gray-400 hover:bg-gray-50 transition-colors"
              >
                <svg className="w-4 h-4 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6A2.25 2.25 0 016 3.75h2.25A2.25 2.25 0 0110.5 6v2.25a2.25 2.25 0 01-2.25 2.25H6a2.25 2.25 0 01-2.25-2.25V6zM3.75 15.75A2.25 2.25 0 016 13.5h2.25a2.25 2.25 0 012.25 2.25V18a2.25 2.25 0 01-2.25 2.25H6A2.25 2.25 0 013.75 18v-2.25zM13.5 6a2.25 2.25 0 012.25-2.25H18A2.25 2.25 0 0120.25 6v2.25A2.25 2.25 0 0118 10.5h-2.25a2.25 2.25 0 01-2.25-2.25V6zM13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z" />
                </svg>
                <div>
                  <p className="text-sm font-medium text-gray-900">Plots</p>
                  <p className="text-xs text-gray-400">{count ?? 0} total</p>
                </div>
              </Link>

              <Link
                href={`/admin/projects/${id}/mapping`}
                className="flex items-center gap-2 px-4 py-3 bg-white border border-gray-200 rounded-lg hover:border-gray-400 hover:bg-gray-50 transition-colors"
              >
                <svg className="w-4 h-4 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 6.75V15m6-6v8.25m.503 3.498l4.875-2.437c.381-.19.622-.58.622-1.006V4.82c0-.836-.88-1.38-1.628-1.006l-3.869 1.934c-.317.159-.69.159-1.006 0L9.503 3.252a1.125 1.125 0 00-1.006 0L3.622 5.689C3.24 5.88 3 6.27 3 6.695V19.18c0 .836.88 1.38 1.628 1.006l3.869-1.934c.317-.159.69-.159 1.006 0l4.994 2.497c.317.158.69.158 1.006 0z" />
                </svg>
                <div>
                  <p className="text-sm font-medium text-gray-900">Polygon Mapping</p>
                  <p className="text-xs text-gray-400">Draw plot boundaries</p>
                </div>
              </Link>
            </div>
          </div>
        </>
      )}

      {tab === 'landmarks' && (
        <div className="max-w-2xl">
          <p className="text-sm text-gray-500 mb-6">
            Landmarks appear as chips in the public map side panel. Clicking a chip plots the driving route from the project pin to that location.
          </p>
          <LandmarkManager
            projectId={id}
            projectLatitude={project.latitude ? Number(project.latitude) : null}
            projectLongitude={project.longitude ? Number(project.longitude) : null}
            initialLandmarks={landmarks ?? []}
          />
        </div>
      )}

      {tab === 'documents' && (
        <div className="max-w-2xl">
          <p className="text-sm text-gray-500 mb-6">
            Project-level documents and media shown on the public Documents &amp; Media page (linked from the site plan). Grouped into Legal &amp; Approvals, Plot &amp; Layout, Brochures &amp; Pricing, and Walkthroughs &amp; Media.
          </p>
          <ProjectDocumentsManager projectId={id} initialDocuments={documents ?? []} />
        </div>
      )}
    </div>
  )
}
