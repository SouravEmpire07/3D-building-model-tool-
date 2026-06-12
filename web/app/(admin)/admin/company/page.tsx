import { createServerClient } from '@/lib/supabase/server'
import CompanyForm from '@/components/admin/CompanyForm'

export default async function CompanyDetailsPage() {
  const supabase = await createServerClient()
  const { data: settings } = await supabase
    .from('company_settings')
    .select('*')
    .eq('id', 1)
    .single()

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-xl font-semibold text-gray-900">Company Details</h1>
        <p className="text-sm text-gray-400 mt-0.5">Branding used across the public site</p>
      </div>
      <CompanyForm settings={settings ?? null} />
    </div>
  )
}
