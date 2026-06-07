import { createServerClient } from '@/lib/supabase/server'
import MaplibreMap from '@/components/map/MaplibreMap'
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
        <div className="relative z-10 flex flex-col items-center justify-center h-full px-4 text-center text-white">
          <p className="text-xs tracking-[0.35em] uppercase mb-5 opacity-60">
            Xsquared Developments
          </p>
          <h1 className="text-6xl md:text-8xl font-light tracking-tight mb-4">NAVA</h1>
          <p className="text-base md:text-lg opacity-60 max-w-sm leading-relaxed">
            Premium plotted development — discover your future address
          </p>
          <a
            href="#discover"
            className="mt-16 flex flex-col items-center gap-3 text-xs tracking-widest uppercase opacity-40 hover:opacity-80 transition-opacity"
          >
            <span>Explore projects</span>
            <svg
              className="w-4 h-4 animate-bounce"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={1.5}
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
            </svg>
          </a>
        </div>
      </section>

      <section id="discover" className="h-screen">
        <MaplibreMap projects={mapProjects} />
      </section>
    </>
  )
}
