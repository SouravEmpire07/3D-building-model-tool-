import { createServerClient } from '@/lib/supabase/server'
import SiteViewClient, { type SiteViewProject } from '@/components/admin/SiteViewClient'

// Internal site view: the client-facing plan per project, but coloured by plot
// OWNERSHIP (landlords) with the availability status written on each plot.
export default async function AdminSiteViewPage() {
  const supabase = await createServerClient()

  // RLS scopes this to the admin's company (supers see every company).
  const { data: projects } = await supabase
    .from('projects')
    .select('id, name, slug, company_id, site_plan_image_url, site_plan_width, site_plan_height, companies(name)')
    .order('name')

  const rows: SiteViewProject[] = (projects ?? []).map((p) => ({
    id: p.id,
    name: p.name,
    slug: p.slug,
    company_id: p.company_id,
    company_name: (p.companies as { name: string } | null)?.name ?? null,
    site_plan_image_url: p.site_plan_image_url,
    site_plan_width: p.site_plan_width,
    site_plan_height: p.site_plan_height,
  }))

  return <SiteViewClient projects={rows} />
}
