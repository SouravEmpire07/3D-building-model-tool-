import type { Metadata } from 'next'
import { createStaticClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import PlotDetailView from '@/components/plot/PlotDetailView'
import type { PlotStatus, SiteDimension } from '@/components/site-plan/types'
import { getCompanyBySlug } from '@/lib/company'
import { JsonLd } from '@/components/seo/JsonLd'
import { jsonLdGraph, plotJsonLd, placeJsonLd, breadcrumbJsonLd } from '@/lib/seo/jsonld'
import { buildMetadata } from '@/lib/seo/metadata'
import { tenantSeoFor, locationLabel, formatINR } from '@/lib/seo/site'

// ISR: plot facts (price, dims, docs) change rarely; status can be ~30s stale
// here, same freshness as the plan/map pages. All data is anon-readable, so the
// cookie-free static client keeps this route cacheable. Empty
// generateStaticParams is required or `revalidate` is ignored (dynamic per hit).
export const revalidate = 30

export function generateStaticParams() {
  return []
}

interface Params {
  company: string
  project: string
  identifier: string
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { company: companySlug, project: projectSlug, identifier } = await params
  const company = await getCompanyBySlug(companySlug)
  if (!company) return { title: 'Not found', robots: { index: false, follow: false } }

  const supabase = createStaticClient()
  const { data: plot } = await supabase
    .from('plots')
    .select('plot_identifier, status, area_sqft, facing, total_price, projects!inner(name, slug, is_published, company_id)')
    .eq('projects.slug', projectSlug)
    .eq('projects.company_id', company.id)
    .eq('projects.is_published', true)
    .eq('plot_identifier', identifier)
    .single()

  if (!plot) return { title: 'Plot not found', robots: { index: false, follow: false } }

  const tenant = tenantSeoFor(company)
  const loc = locationLabel(tenant.location)
  const project = plot.projects as unknown as { name: string }
  const area = plot.area_sqft != null ? `${Math.round(Number(plot.area_sqft))} sq ft` : ''
  const price = plot.total_price != null ? formatINR(Number(plot.total_price)) : ''
  const titleBits = [`Plot ${plot.plot_identifier}`, area, plot.facing ? `${plot.facing}-facing` : '']
    .filter(Boolean)
    .join(' · ')
  const title = `${titleBits} — ${project.name}${tenant.location.area ? `, ${tenant.location.area}` : ''}`
  const description =
    `${area ? `${area} ` : ''}${plot.facing ? `${plot.facing}-facing ` : ''}residential plot in ${project.name}` +
    `${loc ? `, ${loc}` : ''}. ${price ? `Priced at ${price}. ` : ''}` +
    `${plot.status === 'available' ? 'Available now. ' : ''}Book a free site visit with ${tenant.brand.legalName}.`

  return buildMetadata(tenant, {
    title,
    description,
    path: `/${projectSlug}/plot/${plot.plot_identifier}`,
    ogProject: projectSlug,
    keywords: tenant.keywords,
  })
}

export default async function PlotDetailPage({ params }: { params: Promise<Params> }) {
  const { company: companySlug, project: projectSlug, identifier } = await params
  const company = await getCompanyBySlug(companySlug)
  if (!company) notFound()

  const tenant = tenantSeoFor(company)
  const supabase = createStaticClient()

  // Single round-trip: inner join on projects filters by company + slug + published.
  const { data: plot } = await supabase
    .from('plots')
    .select(
      `id, plot_identifier, status, phase_name, width_ft, depth_ft, area_sqft, facing,
       cost_per_sqft, total_price, tour_360_url, survey_number, site_dimension,
       polygon_coordinates, boundaries_description,
       plot_images(id, image_url, display_order),
       plot_documents(id, display_name, file_url),
       plot_charges(id, label, charge_type, value, display_order),
       projects!inner(id, name, slug, is_published, company_id, description, latitude, longitude,
         brochure_url, hero_image_url, thumbnail_url, tile_images, site_plan_image_url)`
    )
    .eq('projects.slug', projectSlug)
    .eq('projects.company_id', company.id)
    .eq('projects.is_published', true)
    .eq('plot_identifier', identifier)
    .single()

  if (!plot) notFound()

  const project = plot.projects

  // Project-level extras (shown in the "About the Project" tab).
  const [{ data: landmarks }, { data: projectDocs }] = await Promise.all([
    supabase
      .from('landmarks')
      .select('id, name, icon, latitude, longitude')
      .eq('company_id', company.id)
      .order('created_at', { ascending: true }),
    supabase
      .from('project_documents')
      .select('id, category, kind, title, meta, file_url, display_order')
      .eq('project_id', project.id)
      .order('display_order', { ascending: true }),
  ])

  const images = [...(plot.plot_images ?? [])].sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))
  const charges = [...(plot.plot_charges ?? [])].sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))

  const lat = project.latitude != null ? Number(project.latitude) : null
  const lng = project.longitude != null ? Number(project.longitude) : null
  const firstImage = images[0]?.image_url ?? project.hero_image_url ?? null
  const dimension =
    plot.width_ft != null && plot.depth_ft != null ? `${plot.width_ft} × ${plot.depth_ft} ft` : null

  return (
    <>
      <JsonLd
        data={jsonLdGraph(
          plotJsonLd(tenant, {
            projectName: project.name,
            projectSlug: project.slug,
            identifier: plot.plot_identifier,
            status: plot.status,
            areaSqft: plot.area_sqft != null ? Number(plot.area_sqft) : null,
            facing: plot.facing,
            dimension,
            totalPrice: plot.total_price != null ? Number(plot.total_price) : null,
            image: firstImage,
          }),
          placeJsonLd(tenant, { name: project.name, lat, lng }),
          breadcrumbJsonLd(tenant, [
            { name: 'Home', url: '/' },
            { name: project.name, url: `/${project.slug}` },
            { name: 'Site Plan', url: `/${project.slug}/plan` },
            { name: `Plot ${plot.plot_identifier}`, url: `/${project.slug}/plot/${plot.plot_identifier}` },
          ]),
        )}
      />
      <PlotDetailView
      plot={{
        id: plot.id,
        plot_identifier: plot.plot_identifier,
        status: plot.status as PlotStatus,
        phase_name: plot.phase_name,
        width_ft: plot.width_ft,
        depth_ft: plot.depth_ft,
        area_sqft: plot.area_sqft != null ? Number(plot.area_sqft) : null,
        facing: plot.facing,
        cost_per_sqft: plot.cost_per_sqft != null ? Number(plot.cost_per_sqft) : null,
        total_price: plot.total_price != null ? Number(plot.total_price) : null,
        tour_360_url: plot.tour_360_url,
        survey_number: plot.survey_number,
        site_dimension: (plot.site_dimension as SiteDimension | null) ?? null,
        polygon_coordinates: (plot.polygon_coordinates as [number, number][] | null) ?? null,
        boundaries_description: plot.boundaries_description,
        images: images.map((i) => ({ id: i.id, image_url: i.image_url, display_order: i.display_order })),
        documents: (plot.plot_documents ?? []).map((d) => ({ id: d.id, display_name: d.display_name, file_url: d.file_url })),
        charges: charges.map((c) => ({
          id: c.id,
          label: c.label,
          charge_type: c.charge_type as 'percentage' | 'flat' | 'per_sqft',
          value: Number(c.value),
          display_order: c.display_order,
        })),
      }}
      project={{
        id: project.id,
        name: project.name,
        slug: project.slug,
        description: project.description,
        latitude: project.latitude != null ? Number(project.latitude) : null,
        longitude: project.longitude != null ? Number(project.longitude) : null,
        brochure_url: project.brochure_url,
        hero_image_url: project.hero_image_url,
        thumbnail_url: project.thumbnail_url,
        tile_images: Array.isArray(project.tile_images) ? (project.tile_images as string[]) : [],
        site_plan_image_url: project.site_plan_image_url,
      }}
      landmarks={(landmarks ?? []).map((l) => ({
        id: l.id,
        name: l.name,
        icon: l.icon,
        latitude: l.latitude != null ? Number(l.latitude) : null,
        longitude: l.longitude != null ? Number(l.longitude) : null,
      }))}
      projectDocs={(projectDocs ?? []).map((d) => ({
        id: d.id,
        category: d.category,
        kind: d.kind,
        title: d.title,
        meta: d.meta,
        file_url: d.file_url,
        display_order: d.display_order,
      }))}
      />
    </>
  )
}
