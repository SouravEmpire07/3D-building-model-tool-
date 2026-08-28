import type { Metadata } from 'next'
import { createStaticClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import SitePlanViewerClient from '@/components/site-plan/SitePlanViewerClient'
import type { SitePlanPlot, SitePlanProject } from '@/components/site-plan/types'
import { getCompanyBySlug, companyLogos } from '@/lib/company'
import { JsonLd } from '@/components/seo/JsonLd'
import { jsonLdGraph, projectJsonLd, itemListJsonLd, breadcrumbJsonLd } from '@/lib/seo/jsonld'
import { buildMetadata } from '@/lib/seo/metadata'
import { tenantSeoFor, locationLabel, formatINR, cleanText, srOnly } from '@/lib/seo/site'

// ISR: the plan image + plot geometry change rarely; live plot status is kept
// fresh client-side via a Supabase Realtime subscription, so this stays
// cacheable. No searchParams/cookies are read here → route remains static-ish.
export const revalidate = 30

export function generateStaticParams() {
  return []
}

interface Params {
  company: string
  project: string
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { company: companySlug, project: projectSlug } = await params
  const company = await getCompanyBySlug(companySlug)
  if (!company) return { title: 'Not found', robots: { index: false, follow: false } }

  const supabase = createStaticClient()
  const { data: project } = await supabase
    .from('projects')
    .select('name, slug, description, plots(status)')
    .eq('company_id', company.id)
    .eq('slug', projectSlug)
    .eq('is_published', true)
    .single()

  if (!project) return { title: 'Site plan not found', robots: { index: false, follow: false } }

  const tenant = tenantSeoFor(company)
  const loc = locationLabel(tenant.location)
  const allPlots = (project.plots ?? []) as Array<{ status: string }>
  const available = allPlots.filter((p) => p.status === 'available').length
  const title =
    available > 0
      ? `${project.name} Site Plan — ${available} Plots Available${tenant.location.area ? ` in ${tenant.location.area}` : ''}`
      : `${project.name} Site Plan — Plots${tenant.location.area ? ` in ${tenant.location.area}` : ''}`
  const description =
    `Browse the interactive site plan of ${project.name}${loc ? `, ${loc}` : ''}. ` +
    `${available > 0 ? `${available} of ${allPlots.length} plots available. ` : ''}` +
    `Select any plot for dimensions, facing, pricing and a 360° tour, then book a free site visit.`

  return buildMetadata(tenant, { title, description, path: `/${projectSlug}/plan`, ogProject: projectSlug, keywords: tenant.keywords })
}

export default async function SitePlanPage({ params }: { params: Promise<Params> }) {
  const { company: companySlug, project: projectSlug } = await params
  const company = await getCompanyBySlug(companySlug)
  if (!company) notFound()

  const tenant = tenantSeoFor(company)
  const logos = companyLogos(company)
  const supabase = createStaticClient()

  const { data: project } = await supabase
    .from('projects')
    .select('id, name, slug, description, hero_image_url, site_plan_image_url, site_plan_width, site_plan_height, brochure_url')
    .eq('company_id', company.id)
    .eq('slug', projectSlug)
    .eq('is_published', true)
    .single()

  if (!project) notFound()

  const { data: plots } = await supabase
    .from('plots')
    .select(
      'id, plot_identifier, status, phase_name, polygon_coordinates, width_ft, depth_ft, area_sqft, facing, site_dimension, total_price, cost_per_sqft, survey_number, boundaries_description, tour_360_url'
    )
    .eq('project_id', project.id)
    .not('polygon_coordinates', 'is', null)

  const planPlots = plots ?? []
  let available = 0
  let minPrice: number | null = null
  let maxPrice: number | null = null
  for (const pl of planPlots) {
    if (pl.status === 'available') available++
    const price = pl.total_price != null ? Number(pl.total_price) : null
    if (price != null) {
      if (minPrice === null || price < minPrice) minPrice = price
      if (maxPrice === null || price > maxPrice) maxPrice = price
    }
  }

  const viewerProject: SitePlanProject = {
    id: project.id,
    name: project.name,
    slug: project.slug,
    imageUrl: project.site_plan_image_url,
    imgW: project.site_plan_width ?? 1280,
    imgH: project.site_plan_height ?? 840,
    brochureUrl: project.brochure_url,
  }

  const loc = locationLabel(tenant.location)

  return (
    <>
      {/* The viewer is a client-only dynamic import, so without this hint the
          multi-MB site plan only starts downloading AFTER the JS bundle loads.
          Preloading from the server HTML runs both in parallel. */}
      {project.site_plan_image_url && (
        <link rel="preload" as="image" href={project.site_plan_image_url} fetchPriority="high" />
      )}
      {/* Crawlable index of every mapped plot — the viewer itself is a canvas
          with no per-plot links, so this is search engines' path to all plot
          detail pages, with descriptive anchor text. */}
      <section style={srOnly as React.CSSProperties} aria-label={`${project.name} available plots`}>
        <h1>{project.name} Site Plan — Available Plots{tenant.location.area ? ` in ${tenant.location.area}` : ''}</h1>
        <p>
          {available > 0
            ? `${available} of ${planPlots.length} plots available at ${project.name}${loc ? `, ${loc}` : ''}${minPrice != null ? `, from ${formatINR(minPrice)}` : ''}.`
            : `${project.name} plots${loc ? ` in ${loc}` : ''}.`}{' '}
          {cleanText(project.description, 160)}
        </p>
        <ul>
          {planPlots.map((pl) => {
            const area = pl.area_sqft != null ? Math.round(Number(pl.area_sqft)) : null
            return (
              <li key={pl.id}>
                <a href={`/${projectSlug}/plot/${encodeURIComponent(pl.plot_identifier)}`}>
                  Plot {pl.plot_identifier}
                  {area != null ? ` — ${area} sq ft` : ''}
                  {pl.facing ? `, ${pl.facing}-facing` : ''}
                  {pl.total_price != null ? `, ${formatINR(Number(pl.total_price))}` : ''}
                  {` (${pl.status})`} in {project.name}{tenant.location.area ? `, ${tenant.location.area}` : ''}
                </a>
              </li>
            )
          })}
        </ul>
        <p>
          <a href={`/${projectSlug}`}>About {project.name}</a>{' · '}
          <a href={`/${projectSlug}/documents`}>Documents &amp; approvals</a>{' · '}
          <a href={`/book?project=${projectSlug}`}>Book a site visit</a>
        </p>
      </section>

      <JsonLd
        data={jsonLdGraph(
          projectJsonLd(tenant, {
            name: project.name,
            slug: project.slug,
            description: project.description,
            image: project.hero_image_url,
            available,
            total: planPlots.length,
            minPrice,
            maxPrice,
          }),
          itemListJsonLd(tenant, {
            name: `${project.name} plots`,
            items: planPlots.map((pl) => ({
              name: `Plot ${pl.plot_identifier}`,
              url: `/${projectSlug}/plot/${pl.plot_identifier}`,
            })),
          }),
          breadcrumbJsonLd(tenant, [
            { name: 'Home', url: '/' },
            { name: project.name, url: `/${projectSlug}` },
            { name: 'Site Plan', url: `/${projectSlug}/plan` },
          ]),
        )}
      />

      <div style={{ height: '100dvh', overflow: 'hidden' }}>
        <SitePlanViewerClient
          project={viewerProject}
          plots={planPlots as unknown as SitePlanPlot[]}
          logoDark={logos.logoDark}
          logoWhite={logos.logoWhite}
          xsquaredLogo={logos.xsquared}
        />
      </div>
    </>
  )
}
