import { createServerClient } from '@/lib/supabase/server'
import SiteVisitsTable from './SiteVisitsTable'

export default async function SiteVisitsPage() {
  const supabase = await createServerClient()

  const { data: bookings } = await supabase
    .from('site_visit_bookings')
    .select('*, projects(name), phases(name), plots(plot_identifier)')
    .order('created_at', { ascending: false })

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
