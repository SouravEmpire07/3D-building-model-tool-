import { createServerClient } from '@/lib/supabase/server'
import { getAdminScope } from '@/lib/admin-scope'
import CompanyForm from '@/components/admin/CompanyForm'
import CompanyCreateForm from '@/components/admin/CompanyCreateForm'
import SubscriptionPanel from '@/components/admin/SubscriptionPanel'

export default async function CompanyDetailsPage() {
  const supabase = await createServerClient()
  const scope = await getAdminScope()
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

  // Tenant admin host: even a super sees (and edits) only the host company here.
  const hostCompanyId = scope.type === 'tenant' && scope.company ? scope.company.id : null

  let query = supabase
    .from('companies')
    .select('*')
    .order('created_at', { ascending: true })
  if (!isSuper) {
    query = query.eq('id', self?.company_id ?? '00000000-0000-0000-0000-000000000000')
  } else if (hostCompanyId) {
    query = query.eq('id', hostCompanyId)
  }
  const { data: companies } = await query

  // Subscriptions (RLS-scoped: super sees all, company admin sees own).
  const { data: subs } = await supabase.from('company_subscriptions').select('*')
  const subByCompany = new Map((subs ?? []).map((s) => [s.company_id, s]))

  // Published-project usage per company (for the allowance display).
  const { data: livePro } = await supabase
    .from('projects')
    .select('company_id')
    .eq('is_published', true)
  const publishedByCompany = new Map<string, number>()
  for (const p of livePro ?? []) {
    publishedByCompany.set(p.company_id, (publishedByCompany.get(p.company_id) ?? 0) + 1)
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-gray-900">
          {isSuper ? 'Companies' : 'Company Details'}
        </h1>
        <p className="text-sm text-gray-400 mt-0.5">
          {isSuper
            ? 'Every company on the platform — each one is a public site at its own subdomain'
            : 'Your company profile, subdomain, branding and subscription'}
        </p>
      </div>

      {/* Creating companies is a platform-host action, never a tenant-host one. */}
      {isSuper && !hostCompanyId && <CompanyCreateForm />}

      <div className="space-y-12">
        {(companies ?? []).map((company) => (
          <div key={company.id} className="space-y-6">
            <CompanyForm company={company} showHeader={isSuper} />
            <div className="max-w-2xl">
              <SubscriptionPanel
                companyId={company.id}
                companySlug={company.slug}
                subscription={subByCompany.get(company.id) ?? null}
                isSuper={isSuper}
                publishedCount={publishedByCompany.get(company.id) ?? 0}
              />
            </div>
          </div>
        ))}
        {(companies ?? []).length === 0 && (
          <p className="text-sm text-gray-400">No company is linked to this admin account yet.</p>
        )}
      </div>
    </div>
  )
}
