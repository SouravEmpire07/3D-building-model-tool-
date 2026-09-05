import { createServerClient } from '@/lib/supabase/server'
import { getAdminScope } from '@/lib/admin-scope'
import type { Tables } from '@/types/database'
import CallbackLeadsTable from './CallbackLeadsTable'

export default async function CallbackLeadsPage() {
  const supabase = await createServerClient()
  const scope = await getAdminScope()

  // Tenant admin host: pin to the host company (a super's RLS sees every company).
  let query = supabase
    .from('callback_leads')
    .select('*')
    .order('created_at', { ascending: false })
  if (scope.type === 'tenant' && scope.company) query = query.eq('company_id', scope.company.id)
  const { data: leads } = await query

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-xl font-semibold text-gray-900">Callback Leads</h1>
        <p className="text-sm text-gray-400 mt-0.5">{leads?.length ?? 0} total</p>
      </div>
      <CallbackLeadsTable leads={(leads as Tables<'callback_leads'>[]) ?? []} />
    </div>
  )
}
