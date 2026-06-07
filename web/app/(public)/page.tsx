import { createServerClient } from '@/lib/supabase/server'
import MaplibreMap from '@/components/map/MaplibreMap'
import HeroSection from '@/components/map/HeroSection'
import type { MapProject } from '@/components/map/MaplibreMap'

export const revalidate = 60

export default async function LandingPage() {
  const supabase = await createServerClient()

  const { data: projects } = await supabase
    .from('projects')
    .select(`
      id, name, slug, latitude, longitude, thumbnail_url,
      phases(
        plots(status, total_price)
      )
    `)
    .eq('is_published', true)

  const mapProjects: MapProject[] = (projects ?? []).map((p) => {
    const allPlots = (p.phases ?? []).flatMap(
      (ph: { plots?: { status: string; total_price: number | null }[] }) => ph.plots ?? []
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

  return (
    <>
      <section className="relative h-screen overflow-hidden">
        <video
          className="absolute inset-0 w-full h-full object-cover"
          autoPlay
          muted
          loop
          playsInline
        >
          <source src="/hero.mp4" type="video/mp4" />
        </video>
        <div className="absolute inset-0 bg-black/50" />
        <HeroSection />
      </section>

      <section id="discover" className="h-screen">
        <MaplibreMap projects={mapProjects} />
      </section>
    </>
  )
}
