import type { Metadata } from 'next'
import { createStaticClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import { AnimationsProvider } from '@/components/providers/AnimationsProvider'
import ProjectLandingClient from '@/components/map/ProjectLandingClient'
import { getCompanyBySlug, companyLogos } from '@/lib/company'
import { JsonLd } from '@/components/seo/JsonLd'
import { jsonLdGraph, projectJsonLd, placeJsonLd, breadcrumbJsonLd } from '@/lib/seo/jsonld'
import { buildMetadata } from '@/lib/seo/metadata'
import { tenantSeoFor, locationLabel, formatINR, cleanText, srOnly } from '@/lib/seo/site'

// ISR: brochure content (name, hero, tiles) changes rarely — cache and refresh per minute.
// Empty generateStaticParams opts the route into on-demand ISR: each slug is
// rendered once on first request, then served from cache.
export const revalidate = 60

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
    .select('name, slug, description, hero_image_url')
    .eq('company_id', company.id)
    .eq('slug', projectSlug)
    .eq('is_published', true)
    .single()

  if (!project) return { title: 'Project not found', robots: { index: false, follow: false } }

  const tenant = tenantSeoFor(company)
  const loc = locationLabel(tenant.location)
  const title = `${project.name} — Plotted Development${tenant.location.area ? ` in ${tenant.location.area}` : ''}${tenant.location.locality ? ` (${tenant.location.locality})` : ''}`
  const description =
    cleanText(project.description, 160) ||
    `${project.name} by ${tenant.brand.legalName} — a gated, plotted residential development${loc ? ` in ${loc}` : ''}. Browse live plot availability, the site plan and pricing, and book a free site visit.`

  return buildMetadata(tenant, { title, description, path: `/${projectSlug}`, ogProject: projectSlug, keywords: tenant.keywords })
}

export default async function ProjectLandingPage({ params }: { params: Promise<Params> }) {
  const { company: companySlug, project: projectSlug } = await params
  const company = await getCompanyBySlug(companySlug)
  if (!company) notFound()

  const tenant = tenantSeoFor(company)
  const logos = companyLogos(company)
  const supabase = createStaticClient()

  const { data: project } = await supabase
    .from('projects')
    .select('id, name, slug, description, latitude, longitude, hero_image_url, tile_images, floating_plane_image_url')
    .eq('company_id', company.id)
    .eq('slug', projectSlug)
    .eq('is_published', true)
    .single()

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
  const loc = locationLabel(tenant.location)

  return (
    <>
      {/* Crawlable summary — the immersive brochure ships no semantic text. */}
      <section style={srOnly as React.CSSProperties} aria-label={`${project.name} overview`}>
        <h1>{project.name} — Plotted Development{tenant.location.area ? ` in ${tenant.location.area}` : ''}{tenant.location.locality ? ` (${tenant.location.locality})` : ''}</h1>
        <p>
          {cleanText(project.description) ||
            `${project.name} by ${tenant.brand.legalName} is a gated, plotted residential development${loc ? ` in ${loc}` : ''} (${tenant.location.region}).`}
          {available > 0
            ? ` ${available} of ${plots.length} plots currently available${minPrice != null ? `, from ${formatINR(minPrice)}` : ''}.`
            : ''}
        </p>
        <nav aria-label={`${project.name} pages`}>
          <ul>
            <li><a href={`/${projectSlug}/plan`}>{project.name} interactive site plan &amp; available plots</a></li>
            <li><a href={`/${projectSlug}/documents`}>{project.name} legal documents, approvals &amp; brochure</a></li>
            <li><a href="/map">See {project.name} location on the map</a></li>
            <li><a href={`/book?project=${projectSlug}`}>Book a free site visit to {project.name}</a></li>
          </ul>
        </nav>
      </section>

      <JsonLd
        data={jsonLdGraph(
          projectJsonLd(tenant, {
            name: project.name,
            slug: project.slug,
            description: project.description,
            image: project.hero_image_url,
            available,
            total: plots.length,
            minPrice,
            maxPrice,
          }),
          placeJsonLd(tenant, { name: project.name, lat, lng }),
          breadcrumbJsonLd(tenant, [
            { name: 'Home', url: '/' },
            { name: project.name, url: `/${projectSlug}` },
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
