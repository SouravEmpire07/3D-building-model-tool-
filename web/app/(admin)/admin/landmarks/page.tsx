import { createServerClient } from '@/lib/supabase/server'
import { getAdminScope } from '@/lib/admin-scope'
import LandmarkManager, { type LandmarkProjectRef } from '@/components/admin/LandmarkManager'

export default async function LandmarksPage() {
  const supabase = await createServerClient()
  const scope = await getAdminScope()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // company_id NULL ⇒ platform super-admin: manages every company's landmarks.
  // A company admin manages only their own (RLS scopes the queries anyway).
  const { data: self } = await supabase
    .from('admins')
    .select('company_id')
    .eq('id', user!.id)
    .maybeSingle()
  const isSuper = !!self && self.company_id === null

  // Tenant admin host: pin everything to the host company (a super's RLS sees
  // every company, so the explicit filter is what scopes them here).
  const hostCompanyId = scope.type === 'tenant' && scope.company ? scope.company.id : null

  let companiesQuery = supabase
    .from('companies')
    .select('id, name')
    .order('created_at', { ascending: true })
  if (!isSuper) {
    companiesQuery = companiesQuery.eq('id', self?.company_id ?? '00000000-0000-0000-0000-000000000000')
  } else if (hostCompanyId) {
    companiesQuery = companiesQuery.eq('id', hostCompanyId)
  }

  let landmarksQuery = supabase.from('landmarks').select('*').order('created_at', { ascending: true })
  if (hostCompanyId) landmarksQuery = landmarksQuery.eq('company_id', hostCompanyId)
  let projectsQuery = supabase.from('projects').select('id, name, latitude, longitude, company_id')
  if (hostCompanyId) projectsQuery = projectsQuery.eq('company_id', hostCompanyId)

  const [{ data: companies }, { data: landmarks }, { data: projects }] = await Promise.all([
    companiesQuery,
    landmarksQuery,
    projectsQuery,
  ])

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-gray-900">Landmarks</h1>
        <p className="text-sm text-gray-400 mt-0.5">
          Company-wide points of interest. They appear on the public map for every project —
          visitors can tap one to see the driving route and distance to each project. Add a
          photo to show a hover preview card on the map, and optionally upload a small custom
          icon (favicon-style) to replace the built-in pin icon.
        </p>
      </div>

      <div className="max-w-2xl space-y-12">
        {(companies ?? []).map((company) => {
          const companyProjects: LandmarkProjectRef[] = (projects ?? [])
            .filter((p) => p.company_id === company.id && p.latitude != null && p.longitude != null)
            .map((p) => ({ name: p.name, latitude: Number(p.latitude), longitude: Number(p.longitude) }))
          return (
            <div key={company.id}>
              {isSuper && (
                <h2 className="text-sm font-semibold text-gray-900 mb-3">{company.name}</h2>
              )}
              <LandmarkManager
                companyId={company.id}
                projects={companyProjects}
                initialLandmarks={(landmarks ?? []).filter((l) => l.company_id === company.id)}
              />
            </div>
          )
        })}
        {(companies ?? []).length === 0 && (
          <p className="text-sm text-gray-400">No company is linked to this admin account yet.</p>
        )}
      </div>
    </div>
  )
}
