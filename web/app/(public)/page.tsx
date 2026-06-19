import { createStaticClient } from '@/lib/supabase/server'
import { AnimationsProvider } from '@/components/providers/AnimationsProvider'
import NavaLandingClient from '@/components/map/NavaLandingClient'
import { getCompanyLogos } from '@/lib/company'
import { JsonLd } from '@/components/seo/JsonLd'
import { jsonLdGraph, itemListJsonLd } from '@/lib/seo/jsonld'
import { buildMetadata } from '@/lib/seo/metadata'
import { BRAND, LOCATION, KEYWORDS, srOnly } from '@/lib/seo/site'

// ISR: serve from the static cache, refresh in the background at most once a minute
export const revalidate = 60

export const metadata = buildMetadata({
  title: `${BRAND.legalName} — Premium Plots in ${LOCATION.area} (${LOCATION.locality})`,
  absoluteTitle: true,
  description: `Discover ${BRAND.legalName} — premium, gated plotted developments in ${LOCATION.area}. Explore Manchanbale near the ${LOCATION.locality} / Bengaluru airport corridor: browse the live plot-availability map and book a free guided site visit.`,
  path: '/',
  keywords: KEYWORDS,
})

export default async function NavaLandingPage() {
  const supabase = createStaticClient()

  const [{ data: projects }, logos] = await Promise.all([
    supabase
      .from('projects')
      .select('id, name, slug, description, hero_image_url')
      .eq('is_published', true)
      .order('created_at', { ascending: true }),
    getCompanyLogos(),
  ])

  const published = projects ?? []

  return (
    <>
      {/* Server-rendered, crawlable summary. The visual landing is a client-only
          GSAP experience that ships no text in the initial HTML — this gives
          search engines (and screen readers) a real <h1>, locality copy and an
          internal link to every development. */}
      <section style={srOnly as React.CSSProperties} aria-label="NAVA developments overview">
        <h1>{BRAND.legalName} — Premium Plotted Developments in {LOCATION.area}</h1>
        <p>
          {BRAND.legalName} offers gated, plotted residential developments in {LOCATION.locality},
          {' '}{LOCATION.area} ({LOCATION.region}). Browse live plot availability, site plans and
          pricing, and book a free guided site visit.
        </p>
        <nav aria-label="Developments">
          <ul>
            {published.map((p) => (
              <li key={p.id}>
                <a href={`/project/${p.slug}`}>{p.name} — plotted development in {LOCATION.area}</a>
                {' · '}
                <a href={`/project/${p.slug}/plan`}>{p.name} site plan &amp; available plots</a>
                {' · '}
                <a href={`/project/${p.slug}/documents`}>{p.name} legal documents &amp; brochure</a>
              </li>
            ))}
            <li><a href="/map">Explore all NAVA projects on the map</a></li>
            <li><a href="/book">Book a free site visit</a></li>
          </ul>
        </nav>
      </section>

      {published.length > 0 && (
        <JsonLd
          data={jsonLdGraph(
            itemListJsonLd({
              name: `${BRAND.legalName} plotted developments`,
              items: published.map((p) => ({ name: p.name, url: `/project/${p.slug}` })),
            }),
          )}
        />
      )}

      <AnimationsProvider>
        <NavaLandingClient projects={published} logoWhite={logos.logoWhite} xsquaredLogo={logos.xsquared} />
      </AnimationsProvider>
    </>
  )
}
