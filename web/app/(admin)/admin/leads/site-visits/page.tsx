import { createServerClient } from '@/lib/supabase/server'
import { getAdminScope } from '@/lib/admin-scope'
import SiteVisitsTable from './SiteVisitsTable'

export default async function SiteVisitsPage() {
  const supabase = await createServerClient()
  const scope = await getAdminScope()

  // Tenant admin host: pin to the host company (a super's RLS sees every company).
  let query = supabase
    .from('site_visit_bookings')
    .select('*, projects(name), plots(plot_identifier)')
    .order('created_at', { ascending: false })
  if (scope.type === 'tenant' && scope.company) query = query.eq('company_id', scope.company.id)
  const { data: bookings } = await query

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-xl font-semibold text-gray-900">Site Visit Bookings</h1>
        <p className="text-sm text-gray-400 mt-0.5">{bookings?.length ?? 0} total</p>
      </div>
      <SiteVisitsTable bookings={bookings ?? []} />
    </div>
  )
}
