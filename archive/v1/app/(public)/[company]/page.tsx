import type { Metadata } from 'next'
import { createStaticClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { AnimationsProvider } from '@/components/providers/AnimationsProvider'
import NavaLandingClient from '@/components/map/NavaLandingClient'
import { getCompanyBySlug, companyLogos } from '@/lib/company'
import { JsonLd } from '@/components/seo/JsonLd'
import { jsonLdGraph, itemListJsonLd } from '@/lib/seo/jsonld'
import { buildMetadata } from '@/lib/seo/metadata'
import { tenantSeoFor, locationLabel, srOnly } from '@/lib/seo/site'

// ISR: serve from the static cache, refresh in the background at most once a minute.
// The empty generateStaticParams is REQUIRED, not decorative: without it a
// param'd route ignores `revalidate` and renders dynamically on every request.
export const revalidate = 60

export function generateStaticParams() {
  return []
}

interface Params {
  company: string
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { company: companySlug } = await params
  const company = await getCompanyBySlug(companySlug)
  if (!company) return { title: 'Not found', robots: { index: false, follow: false } }

  const tenant = tenantSeoFor(company)
  const loc = locationLabel(tenant.location)
  return buildMetadata(tenant, {
    title: `${tenant.brand.legalName} — Premium Plots${tenant.location.area ? ` in ${tenant.location.area}` : ''}${tenant.location.locality ? ` (${tenant.location.locality})` : ''}`,
    absoluteTitle: true,
    description: `Discover ${tenant.brand.legalName} — ${tenant.brand.tagline}.${loc ? ` Premium, gated plotted developments in ${loc}.` : ''} Browse the live plot-availability map and book a free guided site visit.`,
    path: '/',
    keywords: tenant.keywords,
  })
}

export default async function CompanyLandingPage({ params }: { params: Promise<Params> }) {
  const { company: companySlug } = await params
  const company = await getCompanyBySlug(companySlug)
  if (!company) notFound()

  const tenant = tenantSeoFor(company)
  const logos = companyLogos(company)
  const supabase = createStaticClient()

  const { data: projects } = await supabase
    .from('projects')
    .select('id, name, slug, description, hero_image_url')
    .eq('company_id', company.id)
    .eq('is_published', true)
    .order('created_at', { ascending: true })

  const published = projects ?? []
  const loc = locationLabel(tenant.location)

  return (
    <>
      {/* Server-rendered, crawlable summary. The visual landing is a client-only
          GSAP experience that ships no text in the initial HTML — this gives
          search engines (and screen readers) a real <h1>, locality copy and an
          internal link to every development. */}
      <section style={srOnly as React.CSSProperties} aria-label={`${tenant.brand.name} developments overview`}>
        <h1>{tenant.brand.legalName} — Premium Plotted Developments{tenant.location.area ? ` in ${tenant.location.area}` : ''}</h1>
        <p>
          {tenant.brand.legalName} offers gated, plotted residential developments
          {loc ? ` in ${loc}` : ''} ({tenant.location.region}). Browse live plot availability,
          site plans and pricing, and book a free guided site visit.
        </p>
        <nav aria-label="Developments">
          <ul>
            {published.map((p) => (
              <li key={p.id}>
                <a href={`/${p.slug}`}>{p.name} — plotted development{tenant.location.area ? ` in ${tenant.location.area}` : ''}</a>
                {' · '}
                <a href={`/${p.slug}/plan`}>{p.name} site plan &amp; available plots</a>
                {' · '}
                <a href={`/${p.slug}/documents`}>{p.name} legal documents &amp; brochure</a>
              </li>
            ))}
            <li><a href="/map">Explore all {tenant.brand.name} projects on the map</a></li>
            <li><a href="/book">Book a free site visit</a></li>
          </ul>
        </nav>
      </section>

      {published.length > 0 && (
        <JsonLd
          data={jsonLdGraph(
            itemListJsonLd(tenant, {
              name: `${tenant.brand.legalName} plotted developments`,
              items: published.map((p) => ({ name: p.name, url: `/${p.slug}` })),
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
