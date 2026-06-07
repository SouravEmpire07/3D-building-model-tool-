import { notFound } from 'next/navigation'
import Link from 'next/link'
import { createServerClient } from '@/lib/supabase/server'
import ProjectForm from '@/components/admin/ProjectForm'

interface PageProps {
  params: Promise<{ id: string }>
  searchParams: Promise<{ tab?: string }>
}

export default async function ProjectDetailPage({ params, searchParams }: PageProps) {
  const { id } = await params
  const { tab = 'details' } = await searchParams

  const supabase = await createServerClient()

  const { data: project } = await supabase
    .from('projects')
    .select('*')
    .eq('id', id)
    .single()

  if (!project) notFound()

  const { data: phases } = await supabase
    .from('phases')
    .select('*')
    .eq('project_id', id)
    .order('display_order', { ascending: true })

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
        <Link
          href={`/admin/projects/${id}`}
          className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
            tab === 'details'
              ? 'border-gray-900 text-gray-900'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          Project Details
        </Link>
        <Link
          href={`/admin/projects/${id}?tab=phases`}
          className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
            tab === 'phases'
              ? 'border-gray-900 text-gray-900'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          Phases{' '}
          {phases && phases.length > 0 && (
            <span className="ml-1.5 px-1.5 py-0.5 rounded bg-gray-100 text-gray-500 text-xs">
              {phases.length}
            </span>
          )}
        </Link>
      </div>

      {tab === 'details' && <ProjectForm project={project} />}

      {tab === 'phases' && (
        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-medium text-gray-700">Phases</h2>
            <Link
              href={`/admin/projects/${id}/phases/new`}
              className="px-3 py-1.5 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 transition-colors"
            >
              Add Phase
            </Link>
          </div>

          {!phases || phases.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-gray-400">
              <p className="text-sm">No phases yet.</p>
              <Link
                href={`/admin/projects/${id}/phases/new`}
                className="mt-2 text-sm font-medium text-gray-900 hover:underline"
              >
                Add the first phase →
              </Link>
            </div>
          ) : (
            <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-200 bg-gray-50">
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Order
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Name
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Site Plan
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {phases.map((phase) => (
                    <tr key={phase.id} className="hover:bg-gray-50 transition-colors">
                      <td className="px-4 py-3 text-gray-500 font-mono">
                        {phase.display_order}
                      </td>
                      <td className="px-4 py-3 font-medium text-gray-900">
                        {phase.name}
                      </td>
                      <td className="px-4 py-3 text-gray-500">
                        {phase.site_plan_image_url ? (
                          <span className="text-xs text-green-600 font-medium">Uploaded</span>
                        ) : (
                          <span className="text-xs text-gray-400">None</span>
                        )}
                        {phase.site_plan_width && phase.site_plan_height && (
                          <span className="ml-2 text-xs text-gray-400">
                            {phase.site_plan_width}×{phase.site_plan_height}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <Link
                            href={`/admin/projects/${id}/phases/${phase.id}`}
                            className="text-sm text-gray-700 hover:underline"
                          >
                            Edit
                          </Link>
                          <Link
                            href={`/admin/projects/${id}/phases/${phase.id}/mapping`}
                            className="text-sm text-gray-400 hover:text-gray-700"
                          >
                            Mapping
                          </Link>
                          <Link
                            href={`/admin/projects/${id}/phases/${phase.id}/plots`}
                            className="text-sm text-gray-400 hover:text-gray-700"
                          >
                            Plots
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
