'use client'

import { useState } from 'react'
import Link from 'next/link'
import Gallery from '@/components/plot/Gallery'
import Tour360 from '@/components/plot/Tour360'
import PlotPricing from '@/components/plot/PlotPricing'
import DocumentList from '@/components/plot/DocumentList'
import WhatsappShare from '@/components/plot/WhatsappShare'
import PlotShape from '@/components/plot/PlotShape'
import type { PlotStatus, SiteDimension } from '@/components/site-plan/types'

interface PlotImage { id: string; image_url: string; display_order: number | null }
interface PlotDoc { id: string; display_name: string; file_url: string }
interface PlotCharge { id: string; label: string; charge_type: 'percentage' | 'flat' | 'per_sqft'; value: number; display_order: number | null }

interface PlotData {
  id: string
  plot_identifier: string
  status: PlotStatus
  phase_name: string | null
  width_ft: number | null
  depth_ft: number | null
  area_sqft: number | null
  facing: string | null
  cost_per_sqft: number | null
  total_price: number | null
  tour_360_url: string | null
  survey_number: string | null
  site_dimension: SiteDimension | null
  polygon_coordinates: [number, number][] | null
  boundaries_description: string | null
  images: PlotImage[]
  documents: PlotDoc[]
  charges: PlotCharge[]
}

interface ProjectData {
  id: string
  name: string
  slug: string
  description: string | null
  latitude: number | null
  longitude: number | null
  brochure_url: string | null
  hero_image_url: string | null
  thumbnail_url: string | null
  tile_images: string[]
  site_plan_image_url: string | null
}

interface Landmark { id: string; name: string; icon: string | null; latitude: number | null; longitude: number | null }
interface ProjectDoc { id: string; category: string; kind: string; title: string; meta: string | null; file_url: string; display_order: number }

interface Props {
  plot: PlotData
  project: ProjectData
  landmarks: Landmark[]
  projectDocs: ProjectDoc[]
}

const STATUS_LABEL: Record<string, string> = { available: 'Available', booked: 'Booked', sold: 'Sold', blocked: 'Blocked', negotiation: 'Negotiation' }
const STATUS_COLOR: Record<string, string> = { available: '#22c55e', booked: '#ef4444', sold: '#7f1d1d', blocked: '#9ca3af', negotiation: '#f59e0b' }

const DIMENSION_SIDES: { key: keyof SiteDimension; label: string }[] = [
  { key: 'north_ft', label: 'North' },
  { key: 'east_ft', label: 'East' },
  { key: 'south_ft', label: 'South' },
  { key: 'west_ft', label: 'West' },
]

const DOC_SECTIONS: { key: string; title: string }[] = [
  { key: 'legal', title: 'Legal & Approvals' },
  { key: 'layout', title: 'Plot & Layout' },
  { key: 'brochure', title: 'Brochures & Pricing' },
  { key: 'media', title: 'Walkthroughs & Media' },
]

function formatFt(v: number): string {
  // Site dimensions read as whole feet while browsing — decimals add noise.
  return `${Math.round(v)}`
}

export default function PlotDetailView({ plot, project, landmarks, projectDocs }: Props) {
  const [tab, setTab] = useState<'plot' | 'project'>('plot')

  const statusColor = STATUS_COLOR[plot.status] ?? '#9ca3af'
  const dimension = plot.site_dimension ?? null
  const dimensionSides = DIMENSION_SIDES.filter((s) => dimension?.[s.key] != null)

  // Project media (hero + parallax tiles + thumbnail) as one gallery.
  const projectMedia = [
    project.hero_image_url,
    ...(project.tile_images ?? []),
    project.thumbnail_url,
  ]
    .filter((u): u is string => !!u)
    .filter((u, i, arr) => arr.indexOf(u) === i)
    .map((url, i) => ({ id: `pm-${i}`, image_url: url, display_order: i }))

  const docSections = DOC_SECTIONS.map((s) => ({
    ...s,
    items: projectDocs.filter((d) => d.category === s.key),
  })).filter((s) => s.items.length > 0)

  const hasMap = project.latitude != null && project.longitude != null

  return (
    <div className="min-h-screen" style={{ background: 'var(--paper)' }}>
      {/* Sticky top bar */}
      <div
        className="sticky top-0 z-20 backdrop-blur-sm"
        style={{ background: 'color-mix(in srgb, var(--surface) 94%, transparent)', borderBottom: '1px solid var(--n-100)' }}
      >
        <div className="mx-auto px-4 md:px-6 py-2.5 flex items-center justify-between gap-3" style={{ maxWidth: 1040 }}>
          <nav className="flex items-center gap-1.5 overflow-hidden text-xs sm:text-sm" style={{ fontFamily: 'var(--font-body)', color: 'var(--n-400)' }}>
            <Link href="/" style={{ color: 'var(--n-400)', textDecoration: 'none' }} className="shrink-0">Home</Link>
            <span className="hidden sm:inline">/</span>
            <Link href={`/${project.slug}`} style={{ color: 'var(--n-400)', textDecoration: 'none' }} className="truncate max-w-[110px] sm:max-w-[160px] hidden sm:inline">{project.name}</Link>
            <span className="hidden sm:inline">/</span>
            <span style={{ color: 'var(--ink)', fontWeight: 500 }} className="shrink-0">{plot.plot_identifier}</span>
          </nav>

          <Link
            href={`/${project.slug}/plan`}
            className="shrink-0 inline-flex items-center gap-1.5"
            style={{ fontSize: 12, color: 'var(--n-600)', textDecoration: 'none', padding: '8px 12px', border: '1px solid var(--n-200)', borderRadius: 6, background: 'var(--surface)', fontFamily: 'var(--font-body)', fontWeight: 500 }}
          >
            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
            <span>Site Plan</span>
          </Link>
        </div>
      </div>

      <div className="mx-auto px-4 md:px-6 py-6 sm:py-9" style={{ maxWidth: 1040 }}>
        {/* ── Hero: title + shape + summary ── */}
        <div className="mb-3">
          <div style={{ fontFamily: 'var(--font-body)', fontSize: 11, letterSpacing: '0.2em', textTransform: 'uppercase', color: 'var(--indian-red)', fontWeight: 700 }}>
            {project.name}
          </div>
          <div className="flex items-end justify-between gap-4 mt-1.5">
            <h1 style={{ fontFamily: 'var(--font-display)', fontSize: 'clamp(28px,6vw,52px)', fontWeight: 700, color: 'var(--ink)', lineHeight: 1, textTransform: 'uppercase' }}>
              Plot {plot.plot_identifier}
            </h1>
            <StatusBadge status={plot.status} color={statusColor} />
          </div>
          <p style={{ fontSize: 13, color: 'var(--n-500)', fontFamily: 'var(--font-body)', marginTop: 8 }}>
            {[plot.phase_name, plot.facing ? `${plot.facing} facing` : null].filter(Boolean).join(' · ') || project.name}
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1.15fr_0.85fr] gap-5 mb-9">
          {/* Polygon shape card */}
          <div
            style={{
              background: 'var(--surface)', border: '1px solid var(--n-100)', borderRadius: 14,
              padding: '18px 18px 8px', boxShadow: 'var(--shadow-sm)', display: 'flex', flexDirection: 'column',
            }}
          >
            <SectionLabel>Plot Shape & Site Dimensions</SectionLabel>
            {plot.polygon_coordinates ? (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 280 }}>
                <PlotShape coordinates={plot.polygon_coordinates} dimension={dimension} status={plot.status} />
              </div>
            ) : (
              <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 240, color: 'var(--n-400)', fontFamily: 'var(--font-body)', fontSize: 13 }}>
                No boundary mapped for this plot.
              </div>
            )}
            <p style={{ fontFamily: 'var(--font-body)', fontSize: 11, color: 'var(--n-400)', textAlign: 'center', margin: '4px 0 8px' }}>
              Surveyed boundary dimensions shown to scale of the recorded plot polygon.
            </p>
          </div>

          {/* Summary / key facts */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ background: 'var(--surface)', border: '1px solid var(--n-100)', borderRadius: 14, padding: 18, boxShadow: 'var(--shadow-sm)' }}>
              <SectionLabel>At a Glance</SectionLabel>
              <div className="grid grid-cols-2 gap-2.5 mt-1">
                {plot.width_ft && plot.depth_ft && <SpecCard label="Dimensions" value={`${plot.width_ft}×${plot.depth_ft} ft`} />}
                {plot.area_sqft != null && <SpecCard label="Area" value={`${Number(plot.area_sqft).toLocaleString('en-IN')} sqft`} />}
                {plot.facing && <SpecCard label="Facing" value={plot.facing} />}
                {plot.phase_name && <SpecCard label="Phase" value={plot.phase_name} />}
                {plot.survey_number && <SpecCard label="Survey No." value={plot.survey_number} />}
                {plot.cost_per_sqft != null && <SpecCard label="Rate" value={`₹${Number(plot.cost_per_sqft).toLocaleString('en-IN')}/sqft`} />}
              </div>
              {plot.total_price != null && (
                <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--n-100)', display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                  <span style={{ fontFamily: 'var(--font-body)', fontSize: 13, color: 'var(--n-500)' }}>Plot price</span>
                  <span style={{ fontFamily: 'var(--font-display)', fontSize: 26, fontWeight: 700, color: 'var(--ink)' }}>{formatPrice(Number(plot.total_price))}</span>
                </div>
              )}
            </div>

            <Link
              href={`/book?project=${encodeURIComponent(project.slug)}&plot=${encodeURIComponent(plot.plot_identifier)}`}
              className="w-full"
              style={{ display: 'block', textAlign: 'center', background: 'var(--forest-deep)', color: '#fff', borderRadius: 8, cursor: 'pointer', fontFamily: 'var(--font-body)', fontWeight: 600, fontSize: 14, padding: '13px 16px', textDecoration: 'none', transition: 'background .2s' }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLElement).style.background = 'var(--forest-700)' }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLElement).style.background = 'var(--forest-deep)' }}
            >
              Book a Site Visit
            </Link>
            <div className="flex">
              <WhatsappShare
                plotIdentifier={plot.plot_identifier}
                widthFt={plot.width_ft}
                depthFt={plot.depth_ft}
                areaSqft={plot.area_sqft}
                facing={plot.facing}
                totalPrice={plot.total_price}
                projectSlug={project.slug}
                phaseOrder={null}
              />
            </div>
          </div>
        </div>

        {/* ── Tabs ── */}
        <div className="flex gap-1 mb-7" style={{ borderBottom: '1px solid var(--n-200)' }}>
          <TabButton active={tab === 'plot'} onClick={() => setTab('plot')}>Plot Details</TabButton>
          <TabButton active={tab === 'project'} onClick={() => setTab('project')}>About the Project</TabButton>
        </div>

        {/* ── Plot tab ── */}
        {tab === 'plot' && (
          <div key="plot" className="space-y-9" style={{ animation: 'pd-fade .3s ease both' }}>
            {plot.images.length > 0 && (
              <Panel title="Gallery">
                <Gallery images={plot.images.map((i) => ({ ...i, display_order: i.display_order ?? 0 }))} />
              </Panel>
            )}

            {plot.tour_360_url && <Tour360 tourUrl={plot.tour_360_url} />}

            {dimensionSides.length > 0 && (
              <Panel title="Site Dimensions">
                <div className="gap-2.5" style={{ display: 'grid', gridTemplateColumns: `repeat(${dimensionSides.length}, minmax(0, 1fr))` }}>
                  {dimensionSides.map((s) => (
                    <SpecCard key={s.key} label={s.label} value={`${formatFt(Number(dimension![s.key]))} ft`} />
                  ))}
                </div>
              </Panel>
            )}

            <Panel title="Pricing">
              <PlotPricing
                costPerSqft={plot.cost_per_sqft}
                totalPrice={plot.total_price}
                areaSqft={plot.area_sqft}
                charges={plot.charges.map((c) => ({
                  id: c.id,
                  label: c.label,
                  charge_type: c.charge_type,
                  value: Number(c.value),
                  display_order: c.display_order ?? 0,
                }))}
              />
            </Panel>

            {plot.boundaries_description && (
              <Panel title="Boundaries">
                <p style={{ fontFamily: 'var(--font-body)', fontSize: 14, color: 'var(--n-600)', lineHeight: 1.6, margin: 0 }}>
                  {plot.boundaries_description}
                </p>
              </Panel>
            )}

            {plot.documents.length > 0 && <DocumentList documents={plot.documents} />}
          </div>
        )}

        {/* ── Project tab ── */}
        {tab === 'project' && (
          <div key="project" className="space-y-9" style={{ animation: 'pd-fade .3s ease both' }}>
            {project.description && (
              <Panel title="Overview">
                <p style={{ fontFamily: 'var(--font-body)', fontSize: 15, color: 'var(--n-600)', lineHeight: 1.7, margin: 0, maxWidth: '65ch' }}>
                  {project.description}
                </p>
              </Panel>
            )}

            {projectMedia.length > 0 && (
              <Panel title="Project Gallery">
                <Gallery images={projectMedia} />
              </Panel>
            )}

            {(hasMap || landmarks.length > 0) && (
              <Panel title="Location & Surroundings">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                  {hasMap && (
                    <div className="flex flex-wrap items-center gap-3">
                      <span style={{ fontFamily: 'var(--font-body)', fontSize: 13, color: 'var(--n-500)' }}>
                        {Number(project.latitude).toFixed(5)}, {Number(project.longitude).toFixed(5)}
                      </span>
                      <Link
                        href={`/map?project=${project.slug}`}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '8px 14px', borderRadius: 8, border: '1px solid var(--n-200)', background: 'var(--surface)', color: 'var(--ink)', fontFamily: 'var(--font-body)', fontSize: 13, fontWeight: 500, textDecoration: 'none' }}
                      >
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6" /><line x1="8" y1="2" x2="8" y2="18" /><line x1="16" y1="6" x2="16" y2="22" /></svg>
                        View on map
                      </Link>
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${project.latitude},${project.longitude}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '8px 14px', borderRadius: 8, border: '1px solid var(--n-200)', background: 'var(--surface)', color: 'var(--ink)', fontFamily: 'var(--font-body)', fontSize: 13, fontWeight: 500, textDecoration: 'none' }}
                      >
                        Google Maps
                      </a>
                    </div>
                  )}
                  {landmarks.length > 0 && (
                    <div>
                      <div style={{ fontFamily: 'var(--font-body)', fontSize: 11, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--n-500)', marginBottom: 10 }}>
                        Nearby Landmarks
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {landmarks.map((l) => (
                          <span
                            key={l.id}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '7px 13px', borderRadius: 999, background: 'var(--n-50)', border: '1px solid var(--n-100)', fontFamily: 'var(--font-body)', fontSize: 13, color: 'var(--n-700)' }}
                          >
                            {l.icon && <span aria-hidden style={{ fontSize: 14, lineHeight: 1 }}>{l.icon}</span>}
                            {l.name}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </Panel>
            )}

            {docSections.length > 0 && (
              <Panel title="Documents & Media">
                <div className="space-y-7">
                  {docSections.map((section) => (
                    <div key={section.key}>
                      <div style={{ fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: 600, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--n-500)', marginBottom: 12 }}>
                        {section.title}
                      </div>
                      <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))' }}>
                        {section.items.map((d) => (
                          <a
                            key={d.id}
                            href={d.file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ display: 'flex', alignItems: 'flex-start', gap: 12, background: 'var(--surface)', border: '1px solid var(--n-100)', borderRadius: 12, padding: 14, textDecoration: 'none' }}
                          >
                            <span style={{ width: 38, height: 38, flexShrink: 0, borderRadius: 9, background: 'var(--n-50)', color: 'var(--forest-deep)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /></svg>
                            </span>
                            <span style={{ minWidth: 0 }}>
                              <span style={{ display: 'block', fontFamily: 'var(--font-body)', fontSize: 14, fontWeight: 600, color: 'var(--ink)', lineHeight: 1.3 }}>{d.title}</span>
                              {d.meta && <span style={{ display: 'block', fontFamily: 'var(--font-body)', fontSize: 12, color: 'var(--n-400)', marginTop: 3 }}>{d.meta}</span>}
                            </span>
                          </a>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </Panel>
            )}

            {/* Quick links to the full project surfaces */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <ProjectLinkCard href={`/${project.slug}`} title="Project Home" subtitle="Landing & overview" />
              <ProjectLinkCard href={`/${project.slug}/plan`} title="Site Plan" subtitle="Live plot availability" />
              <ProjectLinkCard href={`/${project.slug}/documents`} title="All Documents" subtitle="Approvals & media" />
            </div>

            {project.brochure_url && (
              <a
                href={project.brochure_url}
                target="_blank"
                rel="noopener noreferrer"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 9, padding: '12px 20px', borderRadius: 8, background: 'var(--forest-deep)', color: '#fff', fontFamily: 'var(--font-body)', fontSize: 14, fontWeight: 600, textDecoration: 'none' }}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" /></svg>
                Download Brochure
              </a>
            )}
          </div>
        )}
      </div>

      <style>{`@keyframes pd-fade { from { opacity: 0; transform: translateY(8px) } to { opacity: 1; transform: translateY(0) } }`}</style>
    </div>
  )
}

/* ── presentational helpers ── */

function formatPrice(amount: number): string {
  if (amount >= 10_000_000) return `₹${(amount / 10_000_000).toFixed(2)} Cr`
  if (amount >= 100_000) return `₹${(amount / 100_000).toFixed(2)} L`
  return `₹${amount.toLocaleString('en-IN')}`
}

function StatusBadge({ status, color }: { status: string; color: string }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, padding: '6px 13px', borderRadius: 999, background: `color-mix(in srgb, ${color} 14%, #fff)`, whiteSpace: 'nowrap' }}>
      <span style={{ width: 8, height: 8, borderRadius: '50%', background: color }} />
      <span style={{ fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: 600, color }}>{STATUS_LABEL[status] ?? status}</span>
    </span>
  )
}

function SpecCard({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ background: 'var(--n-50)', borderRadius: 9, padding: '11px 12px' }}>
      <div style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--n-500)', fontFamily: 'var(--font-body)', fontWeight: 600 }}>{label}</div>
      <div style={{ fontFamily: 'var(--font-body)', fontWeight: 600, fontSize: 14, marginTop: 4, color: 'var(--ink)' }}>{value}</div>
    </div>
  )
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontFamily: 'var(--font-body)', fontSize: 11, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--n-500)', marginBottom: 12 }}>
      {children}
    </div>
  )
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 style={{ fontFamily: 'var(--font-display)', fontSize: 20, fontWeight: 700, textTransform: 'uppercase', color: 'var(--ink)', marginBottom: 14 }}>{title}</h2>
      {children}
    </section>
  )
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      style={{
        appearance: 'none', background: 'none', border: 'none', cursor: 'pointer',
        padding: '11px 4px', marginRight: 22, marginBottom: -1,
        fontFamily: 'var(--font-body)', fontSize: 14, fontWeight: 600,
        color: active ? 'var(--ink)' : 'var(--n-400)',
        borderBottom: `2px solid ${active ? 'var(--forest-deep)' : 'transparent'}`,
        transition: 'color .15s',
      }}
    >
      {children}
    </button>
  )
}

function ProjectLinkCard({ href, title, subtitle }: { href: string; title: string; subtitle: string }) {
  return (
    <Link
      href={href}
      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, padding: '15px 16px', borderRadius: 12, border: '1px solid var(--n-100)', background: 'var(--surface)', textDecoration: 'none' }}
    >
      <span>
        <span style={{ display: 'block', fontFamily: 'var(--font-body)', fontSize: 14, fontWeight: 600, color: 'var(--ink)' }}>{title}</span>
        <span style={{ display: 'block', fontFamily: 'var(--font-body)', fontSize: 12, color: 'var(--n-400)', marginTop: 2 }}>{subtitle}</span>
      </span>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--n-400)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>
    </Link>
  )
}
