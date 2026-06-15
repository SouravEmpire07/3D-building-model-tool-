import { createServerClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import Gallery from '@/components/plot/Gallery'
import Tour360 from '@/components/plot/Tour360'
import PricingBreakdown from '@/components/plot/PricingBreakdown'
import DocumentList from '@/components/plot/DocumentList'
import WhatsappShare from '@/components/plot/WhatsappShare'
import SiteVisitForm from '@/components/forms/SiteVisitForm'
import RevealSection from '@/components/ui/RevealSection'

interface Params {
  slug: string
  identifier: string
}

interface SiteDimension {
  north_ft?: number
  south_ft?: number
  east_ft?: number
  west_ft?: number
}

const DIMENSION_SIDES: { key: keyof SiteDimension; label: string }[] = [
  { key: 'north_ft', label: 'North' },
  { key: 'south_ft', label: 'South' },
  { key: 'east_ft', label: 'East' },
  { key: 'west_ft', label: 'West' },
]

const STATUS_LABEL: Record<string, string> = {
  available: 'Available',
  booked: 'Booked',
  blocked: 'Blocked',
}

const STATUS_COLOR: Record<string, string> = {
  available: 'color-mix(in srgb, var(--forest-green) 15%, #fff)',
  booked:    'color-mix(in srgb, var(--indian-red) 12%, #fff)',
  blocked:   'var(--n-50)',
}

const STATUS_TEXT_COLOR: Record<string, string> = {
  available: 'var(--forest-deep)',
  booked:    'var(--indian-red)',
  blocked:   'var(--n-500)',
}

export default async function PlotDetailPage({ params }: { params: Promise<Params> }) {
  const { slug, identifier } = await params
  const supabase = await createServerClient()

  // Single round-trip: inner join on projects filters by slug + published
  const { data: plot } = await supabase
    .from('plots')
    .select(
      `id, plot_identifier, status, phase_name, width_ft, depth_ft, area_sqft, facing,
       cost_per_sqft, total_price, tour_360_url, survey_number, site_dimension,
       plot_images(id, image_url, display_order),
       plot_documents(id, display_name, file_url),
       plot_charges(id, label, charge_type, value, display_order),
       projects!inner(id, name, slug, is_published)`
    )
    .eq('projects.slug', slug)
    .eq('projects.is_published', true)
    .eq('plot_identifier', identifier)
    .single()

  if (!plot) notFound()

  const project = plot.projects

  const images = [...(plot.plot_images ?? [])].sort(
    (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)
  )
  const documents = plot.plot_documents ?? []
  const charges = [...(plot.plot_charges ?? [])].sort(
    (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)
  )

  const dimension = (plot.site_dimension as SiteDimension | null) ?? null
  const dimensionSides = DIMENSION_SIDES.filter(
    (s) => dimension?.[s.key] != null
  )

  return (
    <div className="min-h-screen" style={{ background: 'var(--paper)' }}>
      {/* Sticky top bar */}
      <div
        className="sticky top-0 z-20 backdrop-blur-sm"
        style={{ background: 'color-mix(in srgb, var(--surface) 95%, transparent)', borderBottom: '1px solid var(--n-100)' }}
      >
        <div className="max-w-3xl mx-auto px-4 md:px-6 py-2 sm:py-3 flex items-center justify-between min-h-12 sm:min-h-[56px]">
          <nav className="flex items-center gap-1 sm:gap-1.5 overflow-hidden text-xs sm:text-sm" style={{ fontFamily: 'var(--font-body)', color: 'var(--n-400)' }}>
            <Link href="/" style={{ color: 'var(--n-400)', textDecoration: 'none' }} className="shrink-0">Home</Link>
            <span className="hidden sm:inline">/</span>
            <Link
              href={`/project/${slug}`}
              style={{ color: 'var(--n-400)', textDecoration: 'none' }}
              className="truncate max-w-[100px] sm:max-w-[120px]"
            >
              {project.name}
            </Link>
            <span className="hidden sm:inline">/</span>
            <span style={{ color: 'var(--ink)', fontWeight: 500 }} className="shrink-0 ml-auto sm:ml-0">{plot.plot_identifier}</span>
          </nav>

          <Link
            href={`/project/${slug}`}
            className="shrink-0 flex items-center gap-1 ml-2"
            style={{ fontSize: '0.75rem', color: 'var(--n-500)', textDecoration: 'none', transition: 'color .15s', padding: '8px 12px', minHeight: 44 }}
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
            <span className="hidden sm:inline">Site Plan</span>
          </Link>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 md:px-6 py-6 sm:py-8 space-y-8 sm:space-y-10">
        {/* Plot header */}
        <div className="space-y-3 sm:space-y-4">
          <div className="flex items-start justify-between gap-3 sm:gap-4">
            <div className="flex-1">
              <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(20px,5vw,36px)', fontWeight: 700, color: 'var(--ink)', lineHeight: 1.2 }}>
                {plot.plot_identifier}
              </h1>
              <p style={{ fontSize: '0.8125rem', color: 'var(--n-500)', fontFamily: 'var(--font-body)', marginTop: 4 }}>
                {plot.phase_name ? `${plot.phase_name} · ` : ''}{project.name}
              </p>
            </div>
            <span
              className="shrink-0"
              style={{
                fontSize: '0.75rem',
                fontWeight: 600,
                fontFamily: 'var(--font-body)',
                padding: '6px 12px',
                borderRadius: 999,
                background: STATUS_COLOR[plot.status] ?? 'var(--n-50)',
                color: STATUS_TEXT_COLOR[plot.status] ?? 'var(--n-500)',
                whiteSpace: 'nowrap',
              }}
            >
              {STATUS_LABEL[plot.status] ?? plot.status}
            </span>
          </div>

          {/* Key specs */}
          <RevealSection stagger className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3">
            {plot.width_ft && plot.depth_ft && (
              <div style={{ background: 'var(--n-50)', borderRadius: 8, padding: '12px', display: 'flex', flexDirection: 'column', gap: 3 }}>
                <p style={{ fontSize: '0.65rem', color: 'var(--n-400)', textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 600, fontFamily: 'var(--font-body)' }}>Dimensions</p>
                <p style={{ fontSize: 'clamp(12px, 2.5vw, 14px)', fontWeight: 600, color: 'var(--ink)', fontFamily: 'var(--font-body)' }}>{plot.width_ft}×{plot.depth_ft} ft</p>
              </div>
            )}
            {plot.area_sqft && (
              <div style={{ background: 'var(--n-50)', borderRadius: 8, padding: '12px', display: 'flex', flexDirection: 'column', gap: 3 }}>
                <p style={{ fontSize: '0.65rem', color: 'var(--n-400)', textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 600, fontFamily: 'var(--font-body)' }}>Area</p>
                <p style={{ fontSize: 'clamp(12px, 2.5vw, 14px)', fontWeight: 600, color: 'var(--ink)', fontFamily: 'var(--font-body)' }}>
                  {Number(plot.area_sqft).toLocaleString('en-IN')} sqft
                </p>
              </div>
            )}
            {plot.facing && (
              <div style={{ background: 'var(--n-50)', borderRadius: 8, padding: '12px', display: 'flex', flexDirection: 'column', gap: 3 }}>
                <p style={{ fontSize: '0.65rem', color: 'var(--n-400)', textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 600, fontFamily: 'var(--font-body)' }}>Facing</p>
                <p style={{ fontSize: 'clamp(12px, 2.5vw, 14px)', fontWeight: 600, color: 'var(--ink)', fontFamily: 'var(--font-body)' }}>{plot.facing}</p>
              </div>
            )}
            {plot.survey_number && (
              <div style={{ background: 'var(--n-50)', borderRadius: 8, padding: '12px', display: 'flex', flexDirection: 'column', gap: 3 }}>
                <p style={{ fontSize: '0.65rem', color: 'var(--n-400)', textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 600, fontFamily: 'var(--font-body)' }}>Survey No.</p>
                <p style={{ fontSize: 'clamp(12px, 2.5vw, 14px)', fontWeight: 600, color: 'var(--ink)', fontFamily: 'var(--font-body)' }}>{plot.survey_number}</p>
              </div>
            )}
          </RevealSection>
        </div>

        {images.length > 0 && (
          <RevealSection>
            <Gallery images={images} />
          </RevealSection>
        )}

        {plot.tour_360_url && (
          <RevealSection>
            <Tour360 tourUrl={plot.tour_360_url} />
          </RevealSection>
        )}

        <RevealSection>
          <PricingBreakdown
            costPerSqft={plot.cost_per_sqft}
            totalPrice={plot.total_price}
            areaSqft={plot.area_sqft}
            charges={charges.map((c) => ({
              id: c.id,
              label: c.label,
              charge_type: c.charge_type as 'percentage' | 'flat',
              value: Number(c.value),
              display_order: c.display_order ?? 0,
            }))}
          />
        </RevealSection>

        {dimensionSides.length > 0 && (
          <RevealSection>
            <section className="space-y-3">
              <h2 style={{ fontSize: 'clamp(16px, 4vw, 18px)', fontWeight: 600, color: 'var(--ink)', fontFamily: 'var(--font-body)' }}>Site Dimension</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 sm:gap-3">
                {dimensionSides.map((s) => (
                  <div key={s.key} style={{ background: 'var(--n-50)', borderRadius: 8, padding: '12px', display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <p style={{ fontSize: '0.65rem', color: 'var(--n-400)', textTransform: 'uppercase', letterSpacing: '0.1em', fontWeight: 600, fontFamily: 'var(--font-body)' }}>{s.label}</p>
                    <p style={{ fontSize: 'clamp(12px, 2.5vw, 14px)', fontWeight: 600, color: 'var(--ink)', fontFamily: 'var(--font-body)' }}>{dimension![s.key]} ft</p>
                  </div>
                ))}
              </div>
            </section>
          </RevealSection>
        )}

        <RevealSection>
          <DocumentList
            documents={documents.map((d) => ({
              id: d.id,
              display_name: d.display_name,
              file_url: d.file_url,
            }))}
          />
        </RevealSection>

        <div style={{ borderTop: '1px solid var(--n-100)' }}>
        <RevealSection className="flex flex-col gap-2 sm:gap-3 pt-4 sm:pt-6">
          <SiteVisitForm
            projectId={project.id}
            plotId={plot.id}
            trigger={
              <button
                className="w-full py-3 sm:py-3.5 text-sm sm:text-base font-medium"
                style={{ background: 'var(--forest-deep)', color: '#fff', borderRadius: 6, border: 'none', cursor: 'pointer', fontFamily: 'var(--font-body)', transition: 'background .2s', minHeight: 44 }}
                onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = 'var(--forest-700)' }}
                onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = 'var(--forest-deep)' }}
              >
                Book a Site Visit
              </button>
            }
          />

          <WhatsappShare
            plotIdentifier={plot.plot_identifier}
            widthFt={plot.width_ft}
            depthFt={plot.depth_ft}
            areaSqft={plot.area_sqft}
            facing={plot.facing}
            totalPrice={plot.total_price}
            projectSlug={slug}
            phaseOrder={null}
          />
        </RevealSection>
        </div>
      </div>
    </div>
  )
}
