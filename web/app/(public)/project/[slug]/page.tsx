import type { Metadata } from 'next'
import { createStaticClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { AnimationsProvider } from '@/components/providers/AnimationsProvider'
import ProjectLandingClient from '@/components/map/ProjectLandingClient'
import { getCompanyLogos } from '@/lib/company'
import { JsonLd } from '@/components/seo/JsonLd'
import { jsonLdGraph, projectJsonLd, placeJsonLd, breadcrumbJsonLd } from '@/lib/seo/jsonld'
import { buildMetadata } from '@/lib/seo/metadata'
import { BRAND, LOCATION, KEYWORDS, formatINR, cleanText, srOnly } from '@/lib/seo/site'

// ISR: brochure content (name, hero, tiles) changes rarely — cache and refresh per minute.
// Empty generateStaticParams opts the route into on-demand ISR: each slug is
// rendered once on first request, then served from cache.
export const revalidate = 60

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
    .select('name, slug, description, hero_image_url')
    .eq('slug', slug)
    .eq('is_published', true)
    .single()

  if (!project) return { title: 'Project not found', robots: { index: false, follow: false } }

  const title = `${project.name} — Plotted Development in ${LOCATION.area} (${LOCATION.locality})`
  const description =
    cleanText(project.description, 160) ||
    `${project.name} by ${BRAND.legalName} — a gated, plotted residential development in ${LOCATION.locality}, ${LOCATION.area}. Browse live plot availability, the site plan and pricing, and book a free site visit.`

  return buildMetadata({ title, description, path: `/project/${slug}`, keywords: KEYWORDS })
}

export default async function ProjectLandingPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params
  const supabase = createStaticClient()

  const [{ data: project }, logos] = await Promise.all([
    supabase
      .from('projects')
      .select('id, name, slug, description, latitude, longitude, hero_image_url, tile_images, floating_plane_image_url')
      .eq('slug', slug)
      .eq('is_published', true)
      .single(),
    getCompanyLogos(),
  ])

  if (!project) notFound()

  // Lightweight aggregate for the JSON-LD offer + crawlable copy.
  const { data: plotRows } = await supabase
    .from('plots')
    .select('status, total_price')
    .eq('project_id', project.id)

  const plots = plotRows ?? []
  let available = 0
  let minPrice: number | null = null
  let maxPrice: number | null = null
  for (const pl of plots) {
    if (pl.status === 'available') available++
    const price = pl.total_price != null ? Number(pl.total_price) : null
    if (price != null) {
      if (minPrice === null || price < minPrice) minPrice = price
      if (maxPrice === null || price > maxPrice) maxPrice = price
    }
  }

  const tilePhotos = Array.isArray(project.tile_images) ? (project.tile_images as string[]) : []
  const lat = project.latitude != null ? Number(project.latitude) : null
  const lng = project.longitude != null ? Number(project.longitude) : null

  return (
    <>
      {/* Crawlable summary — the immersive brochure ships no semantic text. */}
      <section style={srOnly as React.CSSProperties} aria-label={`${project.name} overview`}>
        <h1>{project.name} — Plotted Development in {LOCATION.area} ({LOCATION.locality})</h1>
        <p>
          {cleanText(project.description) ||
            `${project.name} by ${BRAND.legalName} is a gated, plotted residential development in ${LOCATION.locality}, ${LOCATION.area} (${LOCATION.region}).`}
          {available > 0
            ? ` ${available} of ${plots.length} plots currently available${minPrice != null ? `, from ${formatINR(minPrice)}` : ''}.`
            : ''}
        </p>
        <nav aria-label={`${project.name} pages`}>
          <ul>
            <li><a href={`/project/${slug}/plan`}>{project.name} interactive site plan &amp; available plots</a></li>
            <li><a href={`/project/${slug}/documents`}>{project.name} legal documents, approvals &amp; brochure</a></li>
            <li><a href="/map">See {project.name} location on the map</a></li>
            <li><a href={`/book?project=${slug}`}>Book a free site visit to {project.name}</a></li>
          </ul>
        </nav>
      </section>

      <JsonLd
        data={jsonLdGraph(
          projectJsonLd({
            name: project.name,
            slug: project.slug,
            description: project.description,
            image: project.hero_image_url,
            available,
            total: plots.length,
            minPrice,
            maxPrice,
          }),
          placeJsonLd({ name: project.name, lat, lng }),
          breadcrumbJsonLd([
            { name: 'Home', url: '/' },
            { name: project.name, url: `/project/${slug}` },
          ]),
        )}
      />

      <AnimationsProvider>
        <ProjectLandingClient
          projectName={project.name}
          projectSlug={project.slug}
          heroImageUrl={project.hero_image_url ?? undefined}
          floatingPlaneImageUrl={project.floating_plane_image_url ?? undefined}
          photos={tilePhotos}
          logoDark={logos.logoDark}
          xsquaredLogo={logos.xsquared}
        />
      </AnimationsProvider>
    </>
  )
}
