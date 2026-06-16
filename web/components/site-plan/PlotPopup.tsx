'use client'

import { useEffect, useState, memo } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { STATUS_COLOR, STATUS_LABEL } from './FilterBar'
import { PlotSpecGrid, type Spec } from '@/components/plot/PlotSpecGrid'
import PlotPricingLive from '@/components/plot/PlotPricingLive'
import type { SitePlanPlot } from './types'

interface Props {
  plot: SitePlanPlot
  projectName: string
  projectSlug: string
  onClose: () => void
  onBook: () => void
}

// A quick-glance card: identity + the four specs that drive a decision, then
// routes to the full plot page for gallery, pricing breakdown, site dimensions,
// 360 tour and documents. Kept intentionally light (no data fetch on open).
function PlotPopup({ plot, projectName, projectSlug, onClose, onBook }: Props) {
  const [mounted, setMounted] = useState(false)
  const [isMobile, setIsMobile] = useState(false)

  useEffect(() => { setMounted(true) }, [])

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const update = () => setIsMobile(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const statusColor = STATUS_COLOR[plot.status] ?? '#9ca3af'

  const specs: Spec[] = []
  if (plot.width_ft && plot.depth_ft) specs.push({ label: 'Dimensions', value: `${plot.width_ft}×${plot.depth_ft} ft` })
  if (plot.area_sqft != null) specs.push({ label: 'Area', value: `${Number(plot.area_sqft).toLocaleString('en-IN')} sqft` })
  if (plot.facing) specs.push({ label: 'Facing', value: plot.facing })

  if (!mounted) return null

  // Portal to <body> so the popup escapes the viewer's perspective/3D context.
  // React events bubble through the React tree even when portalled, so guard
  // pointer/wheel from reaching the viewer's pan/zoom handlers.
  const stop = (e: React.SyntheticEvent) => e.stopPropagation()

  return createPortal(
    <>
      <style>{`
        @keyframes pp-rise { from { opacity:0; transform: translateY(14px) scale(.98) } to { opacity:1; transform:none } }
        @keyframes pp-slide { from { transform: translateY(100%) } to { transform: translateY(0) } }
      `}</style>

      <div
        onClick={onClose}
        onPointerDown={stop}
        onWheel={stop}
        style={{
          position: 'fixed', inset: 0, zIndex: 9000,
          display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center',
          padding: isMobile ? 0 : 16,
          background: 'rgba(22,19,15,0.42)', backdropFilter: 'blur(2px)',
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Plot ${plot.plot_identifier}`}
          onClick={stop}
          onPointerDown={stop}
          onWheel={stop}
          style={{
            width: isMobile ? '100%' : 'min(380px, 100%)',
            maxHeight: 'calc(100dvh - 32px)', overflowY: 'auto',
            background: 'var(--surface)',
            borderRadius: isMobile ? '16px 16px 0 0' : 14,
            boxShadow: 'var(--shadow-lg)',
            animation: `${isMobile ? 'pp-slide' : 'pp-rise'} .28s cubic-bezier(0.16,1,0.3,1) both`,
          }}
        >
          <div style={{ padding: isMobile ? '20px 20px calc(20px + env(safe-area-inset-bottom))' : '20px', display: 'flex', flexDirection: 'column', gap: 16 }}>
            {/* Identity */}
            <div style={{ position: 'relative', paddingRight: 34 }}>
              <button
                onClick={onClose}
                aria-label="Close"
                style={{
                  position: 'absolute', top: -2, right: -2, width: 30, height: 30, borderRadius: '50%',
                  border: 'none', background: 'var(--n-100)', color: 'var(--n-600)', cursor: 'pointer', fontSize: 14,
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}
              >
                ✕
              </button>
              <div style={{ fontFamily: 'var(--font-body)', fontSize: 10.5, letterSpacing: '0.18em', textTransform: 'uppercase', color: 'var(--indian-red)', fontWeight: 700 }}>
                {projectName}
              </div>
              <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'clamp(22px, 6vw, 28px)', textTransform: 'uppercase', lineHeight: 1, color: 'var(--ink)', margin: '3px 0 0' }}>
                Plot {plot.plot_identifier}
              </h2>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7, marginTop: 10, padding: '5px 11px', borderRadius: 999, background: `color-mix(in srgb, ${statusColor} 14%, #fff)` }}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: statusColor }} />
                <span style={{ fontFamily: 'var(--font-body)', fontSize: 12, fontWeight: 600, color: statusColor }}>{STATUS_LABEL[plot.status] ?? plot.status}</span>
              </div>
            </div>

            <PlotSpecGrid specs={specs} />

            {plot.total_price != null && (
              <PlotPricingLive
                plotId={plot.id}
                totalPrice={Number(plot.total_price)}
                areaSqft={plot.area_sqft != null ? Number(plot.area_sqft) : null}
                costPerSqft={plot.cost_per_sqft != null ? Number(plot.cost_per_sqft) : null}
              />
            )}

            {/* Actions */}
            <div style={{ display: 'flex', gap: 10 }}>
              <Link
                href={`/project/${projectSlug}/plot/${encodeURIComponent(plot.plot_identifier)}`}
                style={{
                  flex: 1, textAlign: 'center', padding: '12px', borderRadius: 8,
                  background: 'transparent', color: 'var(--ink)', border: '1px solid var(--n-300)',
                  fontFamily: 'var(--font-body)', fontWeight: 500, fontSize: 14, textDecoration: 'none',
                }}
              >
                Full details ›
              </Link>
              <button
                onClick={onBook}
                style={{
                  flex: 1.4, padding: '12px', borderRadius: 8, border: 'none',
                  background: 'var(--forest-deep)', color: '#fff', cursor: 'pointer',
                  fontFamily: 'var(--font-body)', fontWeight: 500, fontSize: 14,
                }}
              >
                Book this plot
              </button>
            </div>
          </div>
        </div>
      </div>
    </>,
    document.body
  )
}

export default memo(PlotPopup)
