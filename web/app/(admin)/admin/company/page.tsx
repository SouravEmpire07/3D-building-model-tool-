import { createServerClient } from '@/lib/supabase/server'
import CompanyForm from '@/components/admin/CompanyForm'
import CompanyCreateForm from '@/components/admin/CompanyCreateForm'

export default async function CompanyDetailsPage() {
  const supabase = await createServerClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // company_id NULL ⇒ platform super-admin: manages every company and can
  // create new ones. A company admin manages only their own row.
  const { data: self } = await supabase
    .from('admins')
    .select('company_id')
    .eq('id', user!.id)
    .maybeSingle()
  const isSuper = !!self && self.company_id === null

  let query = supabase
    .from('companies')
    .select('*')
    .order('created_at', { ascending: true })
  if (!isSuper) {
    query = query.eq('id', self?.company_id ?? '00000000-0000-0000-0000-000000000000')
  }
  const { data: companies } = await query

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-gray-900">
          {isSuper ? 'Companies' : 'Company Details'}
        </h1>
        <p className="text-sm text-gray-400 mt-0.5">
          {isSuper
            ? 'Every company on the platform — each one is a public site at its own subdomain'
            : 'Your company profile, subdomain and branding used across your public site'}
        </p>
      </div>

      {isSuper && <CompanyCreateForm />}

      <div className="space-y-10">
        {(companies ?? []).map((company) => (
          <CompanyForm key={company.id} company={company} showHeader={isSuper} />
        ))}
        {(companies ?? []).length === 0 && (
          <p className="text-sm text-gray-400">No company is linked to this admin account yet.</p>
        )}
      </div>
    </div>
  )
}
