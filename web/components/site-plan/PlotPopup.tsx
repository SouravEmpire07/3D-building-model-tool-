'use client'

import { useEffect, useState, memo, useRef } from 'react'
import Link from 'next/link'
import { createBrowserClient } from '@/lib/supabase/client'
import Gallery from '@/components/plot/Gallery'
import PricingBreakdown from '@/components/plot/PricingBreakdown'
import DocumentList from '@/components/plot/DocumentList'
import Tour360 from '@/components/plot/Tour360'
import { STATUS_COLOR, STATUS_LABEL } from './FilterBar'
import type { SitePlanPlot, SiteDimension } from './types'

interface Props {
  plot: SitePlanPlot
  projectName: string
  projectSlug: string
  onClose: () => void
  onBook: () => void
}

interface PlotImage { id: string; image_url: string; display_order: number | null }
interface PlotDoc { id: string; display_name: string; file_url: string }
interface PlotCharge { id: string; label: string; charge_type: 'percentage' | 'flat'; value: number; display_order: number | null }

const DIMENSION_SIDES: { key: keyof SiteDimension; label: string }[] = [
  { key: 'north_ft', label: 'North' },
  { key: 'east_ft', label: 'East' },
  { key: 'south_ft', label: 'South' },
  { key: 'west_ft', label: 'West' },
]

function PlotPopup({ plot, projectName, projectSlug, onClose, onBook }: Props) {
  const cardRef = useRef<HTMLDivElement>(null)
  const [cardTop, setCardTop] = useState('50%')
  const [images, setImages] = useState<PlotImage[]>([])
  const [documents, setDocuments] = useState<PlotDoc[]>([])
  const [charges, setCharges] = useState<PlotCharge[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    const supabase = createBrowserClient()
    setLoading(true)
    Promise.all([
      supabase.from('plot_images').select('id, image_url, display_order').eq('plot_id', plot.id),
      supabase.from('plot_documents').select('id, display_name, file_url').eq('plot_id', plot.id),
      supabase.from('plot_charges').select('id, label, charge_type, value, display_order').eq('plot_id', plot.id),
    ]).then(([imgRes, docRes, chRes]) => {
      if (cancelled) return
      setImages(((imgRes.data ?? []) as PlotImage[]).sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)))
      setDocuments((docRes.data ?? []) as PlotDoc[])
      setCharges(((chRes.data ?? []) as PlotCharge[]).sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)))
      setLoading(false)
    })
    return () => { cancelled = true }
  }, [plot.id])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    const adjustPosition = () => {
      if (!cardRef.current) return
      const rect = cardRef.current.getBoundingClientRect()
      const parentRect = cardRef.current.parentElement?.getBoundingClientRect()
      if (!parentRect) return

      const padding = 16
      let top = '50%'

      if (rect.height > 0) {
        const cardTop = rect.top - parentRect.top
        const cardBottom = cardTop + rect.height

        if (cardBottom + padding > parentRect.height) {
          const newTop = Math.max(padding, parentRect.height - rect.height - padding)
          top = `${newTop}px`
        }
      }

      setCardTop(top)
    }

    const timer = setTimeout(adjustPosition, 0)
    window.addEventListener('resize', adjustPosition)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('resize', adjustPosition)
    }
  }, [images, documents, charges, loading])

  const dimension = plot.site_dimension ?? null
  const dimensionSides = DIMENSION_SIDES.filter((s) => dimension?.[s.key] != null)
  const statusColor = STATUS_COLOR[plot.status] ?? '#9ca3af'

  return (
    <>
      <style>{`@keyframes pp-rise { from { opacity:0; transform: translateY(16px) } to { opacity:1; transform: translateY(0) } }`}</style>
      {/* Scrim */}
      <div
        onClick={onClose}
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          position: 'absolute', inset: 0, zIndex: 50,
          background: 'rgba(22,19,15,0.42)', backdropFilter: 'blur(2px)',
        }}
      />
      {/* Card */}
      <div
        ref={cardRef}
        role="dialog"
        aria-modal="true"
        onPointerDown={(e) => e.stopPropagation()}
        style={{
          position: 'absolute', zIndex: 51,
          top: cardTop, left: '50%', transform: cardTop === '50%' ? 'translate(-50%, -50%)' : 'translate(-50%, 0)',
          width: 'min(460px, 94vw)', maxHeight: '90vh', overflowY: 'auto',
          background: 'var(--surface)', borderRadius: 14, boxShadow: 'var(--shadow-lg)',
          animation: 'pp-rise .26s cubic-bezier(0.16,1,0.3,1) both',
        }}
      >
        {/* Header */}
        <div style={{ padding: '18px 22px 0', position: 'sticky', top: 0, background: 'var(--surface)', zIndex: 2 }}>
          <button
            onClick={onClose}
            aria-label="Close"
            style={{
              position: 'absolute', top: 14, right: 14, width: 30, height: 30, borderRadius: '50%',
              border: 'none', background: 'var(--n-100)', color: 'var(--ink)', cursor: 'pointer', fontSize: 15,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            ✕
          </button>
          <div style={{ fontFamily: 'var(--font-body)', fontSize: 10, letterSpacing: '0.18em', textTransform: 'uppercase', color: 'var(--indian-red)', fontWeight: 700 }}>
            {projectName}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 4 }}>
            <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'clamp(22px, 5vw, 28px)', textTransform: 'uppercase', lineHeight: 1, color: 'var(--ink)', margin: 0 }}>
              Plot {plot.plot_identifier}
            </h2>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, marginTop: 10, padding: '5px 12px', borderRadius: 999, background: `color-mix(in srgb, ${statusColor} 14%, #fff)` }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: statusColor }} />
            <span style={{ fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: 600, color: statusColor }}>{STATUS_LABEL[plot.status] ?? plot.status}</span>
          </div>
        </div>

        <div style={{ padding: '16px 22px 22px', display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Gallery */}
          {images.length > 0 && (
            <Gallery images={images.map((i) => ({ ...i, display_order: i.display_order ?? 0 }))} />
          )}

          {/* Key specs */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {plot.width_ft && plot.depth_ft && <SpecCard label="Dimensions" value={`${plot.width_ft}×${plot.depth_ft} ft`} />}
            {plot.area_sqft != null && <SpecCard label="Area" value={`${Number(plot.area_sqft).toLocaleString('en-IN')} sqft`} />}
            {plot.facing && <SpecCard label="Facing" value={plot.facing} />}
            {plot.survey_number && <SpecCard label="Survey No." value={plot.survey_number} />}
          </div>

          {/* Site dimension (N/E/S/W) */}
          {dimensionSides.length > 0 && (
            <div>
              <SectionTitle>Site Dimension</SectionTitle>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 8 }}>
                {dimensionSides.map((s) => (
                  <SpecCard key={s.key} label={s.label} value={`${dimension![s.key]} ft`} />
                ))}
              </div>
            </div>
          )}

          {/* Boundaries */}
          {plot.boundaries_description && (
            <div>
              <SectionTitle>Boundaries</SectionTitle>
              <p style={{ fontFamily: 'var(--font-body)', fontSize: 13, color: 'var(--n-600)', lineHeight: 1.55, margin: 0 }}>
                {plot.boundaries_description}
              </p>
            </div>
          )}

          {/* Pricing */}
          <PricingBreakdown
            costPerSqft={plot.cost_per_sqft}
            totalPrice={plot.total_price}
            areaSqft={plot.area_sqft}
            charges={charges.map((c) => ({
              id: c.id,
              label: c.label,
              charge_type: c.charge_type,
              value: Number(c.value),
              display_order: c.display_order ?? 0,
            }))}
          />

          {/* 360 tour */}
          {plot.tour_360_url && <Tour360 tourUrl={plot.tour_360_url} />}

          {/* Documents */}
          {documents.length > 0 && (
            <div>
              <SectionTitle>Documents</SectionTitle>
              <DocumentList documents={documents} />
            </div>
          )}

          {loading && (
            <div style={{ fontFamily: 'var(--font-body)', fontSize: 12, color: 'var(--n-400)' }}>Loading details…</div>
          )}

          {/* Actions */}
          <div style={{ display: 'flex', gap: 10, paddingTop: 4 }}>
            <Link
              href={`/project/${projectSlug}/plot/${encodeURIComponent(plot.plot_identifier)}`}
              style={{
                flex: 1, textAlign: 'center', padding: '11px 12px', borderRadius: 6,
                background: 'transparent', color: 'var(--ink)', border: '1px solid var(--n-300)',
                fontFamily: 'var(--font-body)', fontWeight: 500, fontSize: 13, textDecoration: 'none',
              }}
            >
              Open full page
            </Link>
            <button
              onClick={onBook}
              style={{
                flex: 1.4, padding: '11px 12px', borderRadius: 6, border: 'none',
                background: 'var(--forest-deep)', color: '#fff', cursor: 'pointer',
                fontFamily: 'var(--font-body)', fontWeight: 500, fontSize: 13,
              }}
            >
              Book this plot →
            </button>
          </div>
        </div>
      </div>
    </>
  )
}

export default memo(PlotPopup)

function SpecCard({ label, value }: { label: string; value: string }) {
  return (
    <div style={{ background: 'var(--n-50)', borderRadius: 8, padding: 10 }}>
      <div style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--n-500)', fontFamily: 'var(--font-body)', fontWeight: 600 }}>{label}</div>
      <div style={{ fontFamily: 'var(--font-body)', fontWeight: 600, fontSize: 14, marginTop: 4, color: 'var(--ink)' }}>{value}</div>
    </div>
  )
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ fontFamily: 'var(--font-body)', fontSize: 11, fontWeight: 600, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--n-500)', marginBottom: 8 }}>
      {children}
    </div>
  )
}
