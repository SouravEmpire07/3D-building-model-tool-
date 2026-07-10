import Link from 'next/link'
import { createServerClient } from '@/lib/supabase/server'
import ProjectForm from '@/components/admin/ProjectForm'

export default async function NewProjectPage() {
  const supabase = await createServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Which companies can this admin create a project for? Company admins get
  // exactly their own; the platform super-admin (company_id NULL) gets all.
  const { data: self } = await supabase
    .from('admins')
    .select('company_id')
    .eq('id', user!.id)
    .maybeSingle()

  let query = supabase
    .from('companies')
    .select('id, name, slug')
    .order('created_at', { ascending: true })
  if (self?.company_id) query = query.eq('id', self.company_id)
  const { data: companies } = await query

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

      <ProjectForm companies={companies ?? []} />
    </div>
  )
}
