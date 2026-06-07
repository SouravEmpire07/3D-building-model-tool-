import { createServerClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import Image from 'next/image'
import Link from 'next/link'
import type { SitePlanPlot } from '@/components/site-plan/PlotPolygon'
import type { PixelCoord } from '@/lib/leaflet-coords'
import SiteVisitForm from '@/components/forms/SiteVisitForm'
import SitePlanWrapper from '@/components/site-plan/SitePlanWrapper'

interface Params {
  slug: string
  order: string
}

export default async function SitePlanPage({ params }: { params: Promise<Params> }) {
  const { slug, order } = await params
  const displayOrder = parseInt(order, 10)

  if (isNaN(displayOrder)) notFound()

  const supabase = await createServerClient()

  const { data: project } = await supabase
    .from('projects')
    .select('id, name, slug, brochure_url')
    .eq('slug', slug)
    .eq('is_published', true)
    .single()

  if (!project) notFound()

  const { data: allPhases } = await supabase
    .from('phases')
    .select('id, name, display_order')
    .eq('project_id', project.id)
    .order('display_order', { ascending: true })

  const { data: phase } = await supabase
    .from('phases')
    .select(
      `id, name, display_order, site_plan_image_url, site_plan_width, site_plan_height, brochure_url,
       plots(id, plot_identifier, status, polygon_coordinates, width_ft, depth_ft, area_sqft, facing, total_price, cost_per_sqft)`
    )
    .eq('project_id', project.id)
    .eq('display_order', displayOrder)
    .single()

  if (!phase) notFound()

  if (!phase.site_plan_image_url || !phase.site_plan_width || !phase.site_plan_height) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ color: 'var(--n-500)', fontFamily: 'var(--font-body)', fontSize: 14 }}>
        Site plan not yet available for this phase.
      </div>
    )
  }

  const plots: SitePlanPlot[] = ((phase.plots ?? []) as Array<{
    id: string
    plot_identifier: string
    status: string
    polygon_coordinates: unknown
    width_ft: number | null
    depth_ft: number | null
    area_sqft: number | null
    facing: string | null
    total_price: number | null
    cost_per_sqft: number | null
  }>).map((p) => ({
    id: p.id,
    plot_identifier: p.plot_identifier,
    status: p.status as 'available' | 'booked' | 'blocked',
    polygon_coordinates: Array.isArray(p.polygon_coordinates)
      ? (p.polygon_coordinates as PixelCoord[])
      : null,
    width_ft: p.width_ft,
    depth_ft: p.depth_ft,
    area_sqft: p.area_sqft,
    facing: p.facing,
    total_price: p.total_price,
    cost_per_sqft: p.cost_per_sqft,
  }))

  const available = plots.filter((p) => p.status === 'available').length
  const phases = allPhases ?? []

  return (
    <div className="flex flex-col h-screen">
      {/* Header */}
      <div style={{ flexShrink: 0, background: 'var(--surface)', borderBottom: '1px solid var(--n-100)' }}>
        {/* Row 1: logo + breadcrumb + actions */}
        <div style={{ height: 56, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 24px' }}>
          {/* Left: logo + breadcrumb */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 18 }}>
            <Link href="/#map">
              <Image src="/logo-ink.png" alt="NAVA" height={24} width={60} style={{ height: 24, width: 'auto', display: 'block' }} />
            </Link>
            <nav style={{ display: 'flex', alignItems: 'center', gap: 9, fontFamily: 'var(--font-body)', fontSize: 14, color: 'var(--n-500)', borderLeft: '1px solid var(--n-200)', paddingLeft: 18 }}>
              <Link href="/#map" style={{ color: 'var(--n-500)', textDecoration: 'none' }}>Map</Link>
              <span>›</span>
              <span style={{ color: 'var(--ink)', fontWeight: 500 }}>{project.name}</span>
            </nav>
          </div>

          {/* Right: brochure + book visit */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 13 }}>
            {phase.brochure_url && (
              <a
                href={phase.brochure_url}
                target="_blank"
                rel="noopener noreferrer"
                style={{ display: 'none', alignItems: 'center', gap: 6, fontFamily: 'var(--font-body)', fontSize: 13, color: 'var(--n-500)', border: '1px solid var(--n-200)', borderRadius: 4, padding: '6px 12px', textDecoration: 'none' }}
                className="md:flex"
              >
                <svg width="14" height="14" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                </svg>
                Brochure
              </a>
            )}
            <SiteVisitForm
              projectId={project.id}
              phaseId={phase.id}
              plotId={null}
              trigger={
                <button
                  style={{
                    background: 'var(--forest-deep)',
                    color: '#fff',
                    border: 'none',
                    borderRadius: 4,
                    fontFamily: 'var(--font-body)',
                    fontWeight: 500,
                    fontSize: 13,
                    padding: '8px 16px',
                    cursor: 'pointer',
                    transition: 'background .18s',
                  }}
                >
                  Book Visit
                </button>
              }
            />
          </div>
        </div>

        {/* Row 2: phase tabs + available count */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 24px 8px' }}>
          <div style={{ display: 'flex', gap: 6 }}>
            {phases.map((ph) => {
              const isActive = ph.display_order === displayOrder
              return (
                <Link
                  key={ph.id}
                  href={`/project/${slug}/phase/${ph.display_order}`}
                  style={{
                    fontFamily: 'var(--font-body)',
                    fontWeight: 500,
                    fontSize: 13,
                    padding: '6px 13px',
                    borderRadius: 999,
                    border: 'none',
                    background: isActive ? 'var(--forest-green)' : 'transparent',
                    color: isActive ? '#fff' : 'var(--n-500)',
                    textDecoration: 'none',
                    transition: 'all .15s',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {ph.name}
                </Link>
              )
            })}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontFamily: 'var(--font-body)', fontSize: 13, color: 'var(--n-600)', flexShrink: 0 }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: 'var(--forest-green)', display: 'inline-block' }} />
            <strong style={{ fontFamily: 'var(--font-display)', fontSize: 18, color: 'var(--ink)', fontWeight: 700 }}>{available}</strong>
            <span>available</span>
          </div>
        </div>
      </div>

      {/* Site plan viewer */}
      <div className="flex-1 min-h-0">
        <SitePlanWrapper
          phaseId={phase.id}
          imageUrl={phase.site_plan_image_url}
          imageWidth={phase.site_plan_width}
          imageHeight={phase.site_plan_height}
          plots={plots}
          projectSlug={slug}
          phaseOrder={displayOrder}
        />
      </div>
    </div>
  )
}
