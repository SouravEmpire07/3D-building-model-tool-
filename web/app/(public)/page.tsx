import { createServerClient } from '@/lib/supabase/server'
import MaplibreMap from '@/components/map/MaplibreMap'
import BrochureSection from '@/components/map/BrochureSection'
import type { MapProject } from '@/components/map/MaplibreMap'

export const revalidate = 60

export default async function LandingPage() {
  const supabase = await createServerClient()

  const { data: projects } = await supabase
    .from('projects')
    .select(`
      id, name, slug, latitude, longitude, thumbnail_url,
      phases(
        id, display_order, site_plan_image_url,
        plots(status, total_price)
      )
    `)
    .eq('is_published', true)

  const mapProjects: MapProject[] = (projects ?? []).map((p) => {
    const allPlots = (p.phases ?? []).flatMap(
      (ph: { id: string; display_order: number; site_plan_image_url: string | null; plots?: { status: string; total_price: number | null }[] }) => ph.plots ?? []
    )
    const availableCount = allPlots.filter((pl) => pl.status === 'available').length
    const prices = allPlots.map((pl) => pl.total_price).filter((v): v is number => v !== null)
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
  const featuredPhases = (featuredProject?.phases ?? []) as { id: string; display_order: number; site_plan_image_url: string | null }[]
  const firstPhase = featuredPhases.sort((a, b) => a.display_order - b.display_order)[0] ?? null

  return (
    <>
      <BrochureSection
        projectName={featuredProject?.name ?? 'NAVA'}
        sitePlanImageUrl={firstPhase?.site_plan_image_url ?? undefined}
      />
      <section id="map" style={{ height: '100vh' }}>
        <MaplibreMap projects={mapProjects} />
      </section>
    </>
  )
}
