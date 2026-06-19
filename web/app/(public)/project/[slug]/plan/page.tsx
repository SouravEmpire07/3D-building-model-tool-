import type { Metadata } from 'next'
import { createStaticClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import SitePlanViewerClient from '@/components/site-plan/SitePlanViewerClient'
import type { SitePlanPlot, SitePlanProject } from '@/components/site-plan/types'
import { getCompanyLogos } from '@/lib/company'
import { JsonLd } from '@/components/seo/JsonLd'
import { jsonLdGraph, projectJsonLd, itemListJsonLd, breadcrumbJsonLd } from '@/lib/seo/jsonld'
import { buildMetadata } from '@/lib/seo/metadata'
import { BRAND, LOCATION, KEYWORDS, formatINR, cleanText, srOnly } from '@/lib/seo/site'

// ISR: the plan image + plot geometry change rarely; live plot status is kept
// fresh client-side via a Supabase Realtime subscription, so this stays
// cacheable. No searchParams/cookies are read here → route remains static-ish.
export const revalidate = 30

export function generateStaticParams() {
  return []
}

interface Params {
  slug: string
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params
  const supabase = createStaticClient()
  const { data: project } = await supabase
    .from('projects')
    .select('name, slug, description, plots(status)')
    .eq('slug', slug)
    .eq('is_published', true)
    .single()

  if (!project) return { title: 'Site plan not found', robots: { index: false, follow: false } }

  const allPlots = (project.plots ?? []) as Array<{ status: string }>
  const available = allPlots.filter((p) => p.status === 'available').length
  const title =
    available > 0
      ? `${project.name} Site Plan — ${available} Plots Available in ${LOCATION.area}`
      : `${project.name} Site Plan — Plots in ${LOCATION.area}`
  const description =
    `Browse the interactive site plan of ${project.name}, ${LOCATION.locality}, ${LOCATION.area}. ` +
    `${available > 0 ? `${available} of ${allPlots.length} plots available. ` : ''}` +
    `Select any plot for dimensions, facing, pricing and a 360° tour, then book a free site visit.`

  return buildMetadata({ title, description, path: `/project/${slug}/plan`, keywords: KEYWORDS })
}

export default async function SitePlanPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params
  const supabase = createStaticClient()

  const [{ data: project }, logos] = await Promise.all([
    supabase
      .from('projects')
      .select('id, name, slug, description, hero_image_url, site_plan_image_url, site_plan_width, site_plan_height, brochure_url')
      .eq('slug', slug)
      .eq('is_published', true)
      .single(),
    getCompanyLogos(),
  ])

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

  return (
    <>
      {/* Crawlable index of every mapped plot — the viewer itself is a canvas
          with no per-plot links, so this is search engines' path to all plot
          detail pages, with descriptive anchor text. */}
      <section style={srOnly as React.CSSProperties} aria-label={`${project.name} available plots`}>
        <h1>{project.name} Site Plan — Available Plots in {LOCATION.area}</h1>
        <p>
          {available > 0
            ? `${available} of ${planPlots.length} plots available at ${project.name}, ${LOCATION.locality}, ${LOCATION.area}${minPrice != null ? `, from ${formatINR(minPrice)}` : ''}.`
            : `${project.name} plots in ${LOCATION.locality}, ${LOCATION.area}.`}{' '}
          {cleanText(project.description, 160)}
        </p>
        <ul>
          {planPlots.map((pl) => {
            const area = pl.area_sqft != null ? Math.round(Number(pl.area_sqft)) : null
            return (
              <li key={pl.id}>
                <a href={`/project/${slug}/plot/${encodeURIComponent(pl.plot_identifier)}`}>
                  Plot {pl.plot_identifier}
                  {area != null ? ` — ${area} sq ft` : ''}
                  {pl.facing ? `, ${pl.facing}-facing` : ''}
                  {pl.total_price != null ? `, ${formatINR(Number(pl.total_price))}` : ''}
                  {` (${pl.status})`} in {project.name}, {LOCATION.area}
                </a>
              </li>
            )
          })}
        </ul>
        <p>
          <a href={`/project/${slug}`}>About {project.name}</a>{' · '}
          <a href={`/project/${slug}/documents`}>Documents &amp; approvals</a>{' · '}
          <a href={`/book?project=${slug}`}>Book a site visit</a>
        </p>
      </section>

      <JsonLd
        data={jsonLdGraph(
          projectJsonLd({
            name: project.name,
            slug: project.slug,
            description: project.description,
            image: project.hero_image_url,
            available,
            total: planPlots.length,
            minPrice,
            maxPrice,
          }),
          itemListJsonLd({
            name: `${project.name} plots`,
            items: planPlots.map((pl) => ({
              name: `Plot ${pl.plot_identifier}`,
              url: `/project/${slug}/plot/${pl.plot_identifier}`,
            })),
          }),
          breadcrumbJsonLd([
            { name: 'Home', url: '/' },
            { name: project.name, url: `/project/${slug}` },
            { name: 'Site Plan', url: `/project/${slug}/plan` },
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
