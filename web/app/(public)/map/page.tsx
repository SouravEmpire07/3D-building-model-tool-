import { createStaticClient } from '@/lib/supabase/server'
import MaplibreMapClient from '@/components/map/MaplibreMapClient'
import type { MapProject } from '@/components/map/MaplibreMap'
import { getCompanyLogos } from '@/lib/company'
import { JsonLd } from '@/components/seo/JsonLd'
import { jsonLdGraph, itemListJsonLd } from '@/lib/seo/jsonld'
import { buildMetadata } from '@/lib/seo/metadata'
import { BRAND, LOCATION, KEYWORDS, formatINR, srOnly } from '@/lib/seo/site'

// ISR: topbar counts refresh every 30s; live data (panel, plots) is fetched
// client-side on interaction, so it is always fresh regardless of this cache.
// The ?project= param is read client-side (useSearchParams) to keep this cacheable.
export const revalidate = 30

export const metadata = buildMetadata({
  title: `Project Map — Plots in ${LOCATION.area}`,
  description: `Explore ${BRAND.legalName} plotted developments around ${LOCATION.locality}, ${LOCATION.area} on an interactive map. See locations, live plot availability and starting prices, then book a free site visit.`,
  path: '/map',
  keywords: KEYWORDS,
})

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

  const totalAvailable = mapProjects.reduce((sum, p) => sum + p.available_count, 0)

  return (
    <>
      {/* Crawlable equivalent of the canvas map: real text + links to each
          development for search engines and screen readers. */}
      <section style={srOnly as React.CSSProperties} aria-label="NAVA projects">
        <h1>NAVA Project Map — Plots in {LOCATION.area}</h1>
        <p>
          Explore {BRAND.legalName} plotted developments around {LOCATION.locality}, {LOCATION.area}
          {' '}({LOCATION.region}). {totalAvailable > 0 ? `${totalAvailable} plots currently available.` : ''}
        </p>
        <ul>
          {mapProjects.map((p) => (
            <li key={p.id}>
              <a href={`/project/${p.slug}`}>{p.name}</a> — {p.available_count} plots available
              {p.starting_price ? `, from ${formatINR(p.starting_price)}` : ''} in {LOCATION.area}.{' '}
              <a href={`/project/${p.slug}/plan`}>View {p.name} site plan</a>
            </li>
          ))}
        </ul>
      </section>

      {mapProjects.length > 0 && (
        <JsonLd
          data={jsonLdGraph(
            itemListJsonLd({
              name: `${BRAND.legalName} developments in ${LOCATION.area}`,
              items: mapProjects.map((p) => ({ name: p.name, url: `/project/${p.slug}` })),
            }),
          )}
        />
      )}

      <div style={{ height: '100dvh', overflow: 'hidden' }}>
        {/* Warm up the tile/style connection before MapLibre's first request */}
        <link rel="preconnect" href="https://api.maptiler.com" crossOrigin="anonymous" />
        <MaplibreMapClient projects={mapProjects} logoDark={logos.logoDark} logoWhite={logos.logoWhite} xsquaredLogo={logos.xsquared} />
      </div>
    </>
  )
}
