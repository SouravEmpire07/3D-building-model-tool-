import { createStaticClient } from '@/lib/supabase/server'
import MaplibreMapClient from '@/components/map/MaplibreMapClient'
import type { MapProject } from '@/components/map/MaplibreMap'
import { getCompanyLogos } from '@/lib/company'

// ISR: topbar counts refresh every 30s; live data (panel, plots) is fetched
// client-side on interaction, so it is always fresh regardless of this cache.
// The ?project= param is read client-side (useSearchParams) to keep this cacheable.
export const revalidate = 30

export default async function MapPage() {
  const supabase = createStaticClient()

  const [{ data: projects }, logos] = await Promise.all([
    supabase
      .from('projects')
      .select(`id, name, slug, latitude, longitude, thumbnail_url, brochure_url, plots(status, total_price)`)
      .eq('is_published', true),
    getCompanyLogos(),
  ])

  const mapProjects: MapProject[] = (projects ?? []).map((p) => {
    const plots = (p.plots ?? []) as Array<{ status: string; total_price: number | null }>
    let availableCount = 0
    let minPrice: number | null = null
    for (const pl of plots) {
      if (pl.status === 'available') availableCount++
      if (pl.total_price !== null && (minPrice === null || pl.total_price < minPrice)) {
        minPrice = pl.total_price
      }
    }
    return {
      id: p.id,
      name: p.name,
      slug: p.slug,
      latitude: p.latitude,
      longitude: p.longitude,
      thumbnail_url: p.thumbnail_url,
      brochure_url: p.brochure_url,
      available_count: availableCount,
      starting_price: minPrice,
    }
  })

  return (
    <div style={{ height: '100dvh', overflow: 'hidden' }}>
      {/* Warm up the tile/style connection before MapLibre's first request */}
      <link rel="preconnect" href="https://api.maptiler.com" crossOrigin="anonymous" />
      <MaplibreMapClient projects={mapProjects} logoDark={logos.logoDark} logoWhite={logos.logoWhite} xsquaredLogo={logos.xsquared} />
    </div>
  )
}
