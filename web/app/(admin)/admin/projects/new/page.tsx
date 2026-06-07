import Link from 'next/link'
import ProjectForm from '@/components/admin/ProjectForm'

export default function NewProjectPage() {
  return (
    <div>
      <div className="flex items-center gap-2 text-sm text-gray-400 mb-6">
        <Link href="/admin/projects" className="hover:text-gray-700 transition-colors">
          Projects
        </Link>
        <span>/</span>
        <span className="text-gray-700">New Project</span>
      </div>

      <h1 className="text-xl font-semibold text-gray-900 mb-8">Create Project</h1>

      <ProjectForm />
    </div>
  )
}
