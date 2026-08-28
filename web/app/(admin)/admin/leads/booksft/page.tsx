import { createServerClient } from '@/lib/supabase/server'
import type { Tables } from '@/types/database'
import SaasLeadsTable from './SaasLeadsTable'

// Walkthrough requests from the BookSFT marketing site. RLS restricts the
// table to platform super-admins; a company admin who lands here sees an
// empty list.
export default async function SaasLeadsPage() {
  const supabase = await createServerClient()

  const { data: leads } = await supabase
    .from('saas_leads')
    .select('*')
    .order('created_at', { ascending: false })

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-xl font-semibold text-gray-900">BookSFT Leads</h1>
        <p className="text-sm text-gray-400 mt-0.5">
          {leads?.length ?? 0} walkthrough request{(leads?.length ?? 0) === 1 ? '' : 's'} from the marketing site
        </p>
      </div>
      <SaasLeadsTable leads={(leads as Tables<'saas_leads'>[]) ?? []} />
    </div>
  )
}
