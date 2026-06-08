import { createServerClient } from '@/lib/supabase/server'
import LandingClient from '@/components/map/LandingClient'
import type { MapProject } from '@/components/map/MaplibreMap'

export const revalidate = 60

export default async function LandingPage() {
  const supabase = await createServerClient()

  const { data: projects } = await supabase
    .from('projects')
    .select(`
      id, name, slug, latitude, longitude, thumbnail_url, site_plan_image_url,
      plots(status, total_price)
    `)
    .eq('is_published', true)

  const mapProjects: MapProject[] = (projects ?? []).map((p) => {
    const plots = (p.plots ?? []) as { status: string; total_price: number | null }[]
    const availableCount = plots.filter((pl) => pl.status === 'available').length
    const prices = plots.map((pl) => pl.total_price).filter((v): v is number => v !== null)
    return {
      id: p.id,
      name: p.name,
      slug: p.slug,
      latitude: p.latitude,
      longitude: p.longitude,
      thumbnail_url: p.thumbnail_url,
      available_count: availableCount,
      starting_price: prices.length > 0 ? Math.min(...prices) : null,
    }
  })

  const featuredProject = (projects ?? [])[0] ?? null

  return (
    <LandingClient
      mapProjects={mapProjects}
      projectName={featuredProject?.name ?? 'MANCHANBALLE'}
      sitePlanImageUrl={(featuredProject as unknown as { site_plan_image_url?: string | null })?.site_plan_image_url ?? undefined}
    />
  )
}
