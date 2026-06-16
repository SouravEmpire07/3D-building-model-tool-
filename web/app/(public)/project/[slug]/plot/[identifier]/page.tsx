import { createServerClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import PlotDetailView from '@/components/plot/PlotDetailView'
import type { PlotStatus, SiteDimension } from '@/components/site-plan/types'

interface Params {
  slug: string
  identifier: string
}

export default async function PlotDetailPage({ params }: { params: Promise<Params> }) {
  const { slug, identifier } = await params
  const supabase = await createServerClient()

  // Single round-trip: inner join on projects filters by slug + published.
  const { data: plot } = await supabase
    .from('plots')
    .select(
      `id, plot_identifier, status, phase_name, width_ft, depth_ft, area_sqft, facing,
       cost_per_sqft, total_price, tour_360_url, survey_number, site_dimension,
       polygon_coordinates, boundaries_description,
       plot_images(id, image_url, display_order),
       plot_documents(id, display_name, file_url),
       plot_charges(id, label, charge_type, value, display_order),
       projects!inner(id, name, slug, is_published, description, latitude, longitude,
         brochure_url, hero_image_url, thumbnail_url, tile_images, site_plan_image_url)`
    )
    .eq('projects.slug', slug)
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
      .eq('project_id', project.id)
      .order('created_at', { ascending: true }),
    supabase
      .from('project_documents')
      .select('id, category, kind, title, meta, file_url, display_order')
      .eq('project_id', project.id)
      .order('display_order', { ascending: true }),
  ])

  const images = [...(plot.plot_images ?? [])].sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))
  const charges = [...(plot.plot_charges ?? [])].sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0))

  return (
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
  )
}
