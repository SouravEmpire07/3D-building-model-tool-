import Link from 'next/link'
import { createServerClient } from '@/lib/supabase/server'
import { getAdminScope } from '@/lib/admin-scope'
import ProjectsTable, { type ProjectRow } from './ProjectsTable'

export default async function ProjectsPage() {
  const supabase = await createServerClient()
  const scope = await getAdminScope()

  // Tenant admin host: pin to the host company (a super's RLS sees every company).
  let query = supabase
    .from('projects')
    .select('id, name, slug, is_published, created_at, plots(status)')
    .order('created_at', { ascending: false })
  if (scope.type === 'tenant' && scope.company) query = query.eq('company_id', scope.company.id)
  const { data: projects } = await query

  const rows: ProjectRow[] = (projects ?? []).map((project) => {
    const plots = Array.isArray(project.plots) ? project.plots : []
    const counts = { total: plots.length, available: 0, booked: 0, sold: 0, blocked: 0, negotiation: 0 }
    for (const plot of plots) {
      if (plot.status === 'available') counts.available++
      else if (plot.status === 'booked') counts.booked++
      else if (plot.status === 'sold') counts.sold++
      else if (plot.status === 'blocked') counts.blocked++
      else if (plot.status === 'negotiation') counts.negotiation++
    }
    return {
      id: project.id,
      name: project.name,
      slug: project.slug,
      is_published: !!project.is_published,
      created_at: project.created_at,
      counts,
    }
  })

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-xl font-semibold text-gray-900">Projects</h1>
        <Link
          href="/admin/projects/new"
          className="px-4 py-2 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 transition-colors"
        >
          New Project
        </Link>
      </div>

      {rows.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-20 text-gray-400">
          <p className="text-sm">No projects yet.</p>
          <Link
            href="/admin/projects/new"
            className="mt-3 text-sm font-medium text-gray-900 hover:underline"
          >
            Create your first project →
          </Link>
        </div>
      ) : (
        <ProjectsTable projects={rows} />
      )}
    </div>
  )
}
