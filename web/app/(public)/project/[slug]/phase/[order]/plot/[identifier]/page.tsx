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
  order: string
  identifier: string
}

const STATUS_LABEL: Record<string, string> = {
  available: 'Available',
  booked: 'Booked',
  blocked: 'Blocked',
}

const STATUS_COLOR_CLASS: Record<string, string> = {
  available: 'bg-green-100 text-green-800',
  booked: 'bg-red-100 text-red-800',
  blocked: 'bg-neutral-100 text-neutral-600',
}

export default async function PlotDetailPage({ params }: { params: Promise<Params> }) {
  const { slug, order, identifier } = await params
  const displayOrder = parseInt(order, 10)

  if (isNaN(displayOrder)) notFound()

  const supabase = await createServerClient()

  // Fetch project
  const { data: project } = await supabase
    .from('projects')
    .select('id, name, slug')
    .eq('slug', slug)
    .eq('is_published', true)
    .single()

  if (!project) notFound()

  // Fetch phase
  const { data: phase } = await supabase
    .from('phases')
    .select('id, name, display_order')
    .eq('project_id', project.id)
    .eq('display_order', displayOrder)
    .single()

  if (!phase) notFound()

  // Fetch plot with all related data
  const { data: plot } = await supabase
    .from('plots')
    .select(
      `id, plot_identifier, status, width_ft, depth_ft, area_sqft, facing,
       cost_per_sqft, total_price, tour_360_url, survey_number, boundaries_description,
       plot_images(id, image_url, display_order),
       plot_documents(id, display_name, file_url),
       plot_charges(id, label, charge_type, value, display_order)`
    )
    .eq('phase_id', phase.id)
    .eq('plot_identifier', identifier)
    .single()

  if (!plot) notFound()

  const images = [...(plot.plot_images ?? [])].sort(
    (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)
  )
  const documents = plot.plot_documents ?? []
  const charges = [...(plot.plot_charges ?? [])].sort(
    (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)
  )

  return (
    <div className="min-h-screen bg-white">
      {/* Sticky top bar */}
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-neutral-200">
        <div className="max-w-3xl mx-auto px-4 md:px-6 py-3 flex items-center justify-between">
          {/* Breadcrumb */}
          <nav className="flex items-center gap-1.5 text-xs text-neutral-400 overflow-hidden">
            <Link href="/" className="hover:text-neutral-700 transition-colors shrink-0">
              Home
            </Link>
            <span>/</span>
            <Link
              href={`/project/${slug}/phase/${displayOrder}`}
              className="hover:text-neutral-700 transition-colors truncate max-w-[120px]"
            >
              {project.name}
            </Link>
            <span>/</span>
            <span className="text-neutral-700 font-medium shrink-0">{plot.plot_identifier}</span>
          </nav>

          <Link
            href={`/project/${slug}/phase/${displayOrder}`}
            className="flex items-center gap-1 text-xs text-neutral-500 hover:text-neutral-800 transition-colors shrink-0"
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
            </svg>
            Site Plan
          </Link>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 md:px-6 py-8 space-y-10">
        {/* Plot header */}
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold text-neutral-900">{plot.plot_identifier}</h1>
              <p className="text-sm text-neutral-500 mt-1">{phase.name} · {project.name}</p>
            </div>
            <span
              className={`shrink-0 text-xs font-semibold px-3 py-1.5 rounded-full ${
                STATUS_COLOR_CLASS[plot.status] ?? 'bg-neutral-100 text-neutral-600'
              }`}
            >
              {STATUS_LABEL[plot.status] ?? plot.status}
            </span>
          </div>

          {/* Key specs */}
          <RevealSection stagger className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {plot.width_ft && plot.depth_ft && (
              <div className="bg-neutral-50 rounded-xl p-4 space-y-1">
                <p className="text-[10px] text-neutral-400 uppercase tracking-wider font-semibold">Dimensions</p>
                <p className="text-sm font-semibold text-neutral-900">{plot.width_ft}×{plot.depth_ft} ft</p>
              </div>
            )}
            {plot.area_sqft && (
              <div className="bg-neutral-50 rounded-xl p-4 space-y-1">
                <p className="text-[10px] text-neutral-400 uppercase tracking-wider font-semibold">Area</p>
                <p className="text-sm font-semibold text-neutral-900">
                  {plot.area_sqft.toLocaleString('en-IN')} sqft
                </p>
              </div>
            )}
            {plot.facing && (
              <div className="bg-neutral-50 rounded-xl p-4 space-y-1">
                <p className="text-[10px] text-neutral-400 uppercase tracking-wider font-semibold">Facing</p>
                <p className="text-sm font-semibold text-neutral-900">{plot.facing}</p>
              </div>
            )}
            {plot.survey_number && (
              <div className="bg-neutral-50 rounded-xl p-4 space-y-1">
                <p className="text-[10px] text-neutral-400 uppercase tracking-wider font-semibold">Survey No.</p>
                <p className="text-sm font-semibold text-neutral-900">{plot.survey_number}</p>
              </div>
            )}
          </RevealSection>
        </div>

        {/* Gallery */}
        {images.length > 0 && (
          <RevealSection>
            <Gallery images={images} />
          </RevealSection>
        )}

        {/* 360 Tour */}
        {plot.tour_360_url && (
          <RevealSection>
            <Tour360 tourUrl={plot.tour_360_url} />
          </RevealSection>
        )}

        {/* Pricing */}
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

        {/* Boundaries */}
        {plot.boundaries_description && (
          <RevealSection>
            <section className="space-y-3">
              <h2 className="text-lg font-semibold text-neutral-900">Boundaries</h2>
              <p className="text-sm text-neutral-600 leading-relaxed">{plot.boundaries_description}</p>
            </section>
          </RevealSection>
        )}

        {/* Documents */}
        <RevealSection>
          <DocumentList
            documents={documents.map((d) => ({
              id: d.id,
              display_name: d.display_name,
              file_url: d.file_url,
            }))}
          />
        </RevealSection>

        {/* CTA row */}
        <RevealSection className="flex flex-col sm:flex-row gap-3 pt-4 border-t border-neutral-100">
          <SiteVisitForm
            projectId={project.id}
            phaseId={phase.id}
            plotId={plot.id}
            trigger={
              <button className="flex-1 py-3.5 bg-neutral-900 text-white text-sm font-medium rounded-xl hover:bg-neutral-700 transition-colors">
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
            phaseOrder={displayOrder}
          />
        </RevealSection>
      </div>
    </div>
  )
}
