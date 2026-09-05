'use client'

import { useRouter } from 'next/navigation'

// Locked status colors (see CLAUDE.md).
const STATUS = [
  { key: 'available', label: 'Available', color: '#22c55e' },
  { key: 'booked', label: 'Booked', color: '#ef4444' },
  { key: 'sold', label: 'Sold', color: '#7f1d1d' },
  { key: 'blocked', label: 'Blocked', color: '#9ca3af' },
  { key: 'negotiation', label: 'Negotiation', color: '#f59e0b' },
] as const

export type ProjectRow = {
  id: string
  name: string
  slug: string
  is_published: boolean
  created_at: string | null
  counts: { total: number; available: number; booked: number; sold: number; blocked: number; negotiation: number }
}

export default function ProjectsTable({ projects }: { projects: ProjectRow[] }) {
  const router = useRouter()

  return (
    <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-200 bg-gray-50">
            <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
              Name
            </th>
            <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
              Slug
            </th>
            <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
              Plots
            </th>
            <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
              Status
            </th>
            <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
              Created
            </th>
            <th className="px-4 py-3"></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-100">
          {projects.map((project) => (
            <tr
              key={project.id}
              onClick={() => router.push(`/admin/projects/${project.id}`)}
              className="hover:bg-gray-50 transition-colors cursor-pointer"
            >
              <td className="px-4 py-3 font-medium text-gray-900">{project.name}</td>
              <td className="px-4 py-3 font-mono text-xs text-gray-500">{project.slug}</td>
              <td className="px-4 py-3 text-gray-500">
                {project.counts.total === 0 ? (
                  <span className="text-gray-400">0</span>
                ) : (
                  <div className="flex items-center gap-3">
                    <span className="font-medium text-gray-900">{project.counts.total}</span>
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      {STATUS.map((s) => (
                        <span
                          key={s.key}
                          className="inline-flex items-center gap-1.5 text-gray-600"
                        >
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: s.color }}
                          />
                          <span className="font-medium text-gray-900">{project.counts[s.key]}</span>
                          {s.label}
                        </span>
                      ))}
                    </span>
                  </div>
                )}
              </td>
              <td className="px-4 py-3">
                <span
                  className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium ${
                    project.is_published
                      ? 'bg-green-50 text-green-700'
                      : 'bg-gray-100 text-gray-500'
                  }`}
                >
                  {project.is_published ? 'Published' : 'Draft'}
                </span>
              </td>
              <td className="px-4 py-3 text-gray-500">
                {project.created_at
                  ? new Date(project.created_at).toLocaleDateString('en-IN')
                  : '—'}
              </td>
              <td className="px-4 py-3 text-right">
                <span className="inline-flex items-center gap-1 text-sm font-medium text-gray-400">
                  Edit
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                  </svg>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
