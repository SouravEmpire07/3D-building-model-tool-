'use client'

import { useEffect, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { gsap } from 'gsap'
import type { MapProject, PanelData, Landmark, SelectedPlot } from './MaplibreMap'

const DIMENSION_SIDES: { key: 'north_ft' | 'east_ft' | 'south_ft' | 'west_ft'; label: string }[] = [
  { key: 'north_ft', label: 'N' },
  { key: 'east_ft', label: 'E' },
  { key: 'south_ft', label: 'S' },
  { key: 'west_ft', label: 'W' },
]

interface Props {
  project: MapProject | null
  data: PanelData | null
  loading: boolean
  activeLandmark: Landmark | null
  selectedPlot: SelectedPlot | null
  onClose: () => void
  onLandmarkSelect: (landmark: Landmark | null) => void
  onPlotBack: () => void
  onViewSitePlan: () => void
}

function formatPrice(price: number) {
  if (price >= 10000000) return `₹${(price / 10000000).toFixed(1)} Cr`
  if (price >= 100000) return `₹${(price / 100000).toFixed(1)} L`
  return `₹${price.toLocaleString('en-IN')}`
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371
  const dLat = (lat2 - lat1) * Math.PI / 180
  const dLng = (lng2 - lng1) * Math.PI / 180
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function formatDist(km: number) {
  return km < 1 ? `${Math.round(km * 1000)}m` : `${km.toFixed(1)}km`
}

const STATUS_COLOR: Record<string, string> = {
  available: '#22c55e',
  booked: '#ef4444',
  blocked: '#9ca3af',
}
const STATUS_LABEL: Record<string, string> = {
  available: 'Available',
  booked: 'Booked',
  blocked: 'Blocked',
}

export default function BottomSheet({
  project,
  data,
  loading,
  activeLandmark,
  selectedPlot,
  onClose,
  onLandmarkSelect,
  onPlotBack,
  onViewSitePlan,
}: Props) {
  const sheetRef = useRef<HTMLDivElement>(null)
  const router = useRouter()

  useEffect(() => {
    if (!sheetRef.current) return
    if (project) {
      gsap.fromTo(
        sheetRef.current,
        { y: '100%', opacity: 0 },
        { y: 0, opacity: 1, duration: 0.32, ease: 'power2.out' }
      )
    }
  }, [project])

  // Re-animate sheet when switching to plot view
  useEffect(() => {
    if (!sheetRef.current || !selectedPlot) return
    gsap.fromTo(
      sheetRef.current,
      { y: 30, opacity: 0.6 },
      { y: 0, opacity: 1, duration: 0.2, ease: 'power2.out' }
    )
  }, [selectedPlot])

  if (!project) return null

  return (
    <div
      ref={sheetRef}
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        background: 'var(--surface)',
        borderRadius: '8px 8px 0 0',
        boxShadow: 'var(--shadow-lg)',
        zIndex: 30,
        maxHeight: '70vh',
        display: 'flex',
        flexDirection: 'column',
        transform: 'translateY(100%)',
        pointerEvents: 'auto',
      }}
    >
      {/* Drag handle */}
      <div style={{ display: 'flex', justifyContent: 'center', padding: '12px 0 4px' }}>
        <div style={{ width: 40, height: 4, background: 'var(--n-200)', borderRadius: 999 }} />
      </div>

      {selectedPlot ? (
        /* ── Plot detail view ──────────────────────────────── */
        <>
          {/* Header */}
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', padding: '8px 21px 12px', borderBottom: '1px solid var(--n-100)' }}>
            <div>
              <button
                onClick={onPlotBack}
                style={{
                  display: 'flex', alignItems: 'center', gap: 5,
                  background: 'none', border: 'none', padding: 0,
                  fontFamily: 'var(--font-body)', fontSize: 11,
                  letterSpacing: '0.08em', textTransform: 'uppercase',
                  color: 'var(--n-500)', cursor: 'pointer', marginBottom: 6,
                }}
              >
                ← {project.name}
              </button>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{
                  width: 8, height: 8, borderRadius: '50%', flexShrink: 0,
                  background: STATUS_COLOR[selectedPlot.status] ?? '#9ca3af',
                }} />
                <span style={{
                  fontFamily: 'var(--font-body)', fontSize: 11,
                  letterSpacing: '0.1em', textTransform: 'uppercase',
                  color: STATUS_COLOR[selectedPlot.status] ?? '#9ca3af',
                  fontWeight: 600,
                }}>
                  {STATUS_LABEL[selectedPlot.status] ?? selectedPlot.status}
                </span>
                {selectedPlot.phaseName && (
                  <span style={{
                    fontFamily: 'var(--font-body)', fontSize: 10,
                    padding: '2px 8px', borderRadius: 999,
                    background: 'var(--n-100)', color: 'var(--n-500)',
                    letterSpacing: '0.06em',
                  }}>
                    {selectedPlot.phaseName}
                  </span>
                )}
              </div>
              <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, textTransform: 'uppercase', margin: '4px 0 0', color: 'var(--ink)' }}>
                Plot {selectedPlot.identifier}
              </h2>
            </div>
            <button
              onClick={onClose}
              aria-label="Close"
              style={{ padding: '6px', borderRadius: '50%', border: 'none', background: 'none', color: 'var(--n-400)', cursor: 'pointer' }}
            >
              <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          {/* Stats */}
          <div style={{ padding: '16px 21px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            {selectedPlot.widthFt && selectedPlot.depthFt && (
              <div style={{ background: 'var(--n-50)', borderRadius: 8, padding: 13, gridColumn: '1 / -1' }}>
                <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>Dimensions</div>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, marginTop: 4, color: 'var(--ink)' }}>
                  {selectedPlot.widthFt}×{selectedPlot.depthFt} <small style={{ fontSize: 11, color: 'var(--n-500)' }}>ft</small>
                </div>
              </div>
            )}
            <div style={{ background: 'var(--n-50)', borderRadius: 8, padding: 13 }}>
              <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>Area</div>
              <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, marginTop: 4, color: 'var(--ink)' }}>
                {selectedPlot.areaSqft
                  ? <>{selectedPlot.areaSqft.toLocaleString('en-IN')} <small style={{ fontSize: 11, color: 'var(--n-500)' }}>sqft</small></>
                  : '—'}
              </div>
            </div>
            <div style={{ background: 'var(--n-50)', borderRadius: 8, padding: 13 }}>
              <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>Price</div>
              <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, marginTop: 4, color: 'var(--ink)' }}>
                {selectedPlot.totalPrice ? formatPrice(selectedPlot.totalPrice) : '—'}
              </div>
            </div>
            {selectedPlot.facing && (
              <div style={{ background: 'var(--n-50)', borderRadius: 8, padding: 13, gridColumn: '1 / -1' }}>
                <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>Facing</div>
                <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, marginTop: 4, color: 'var(--ink)' }}>
                  {selectedPlot.facing}
                </div>
              </div>
            )}
            {selectedPlot.siteDimension && DIMENSION_SIDES.some((s) => selectedPlot.siteDimension?.[s.key] != null) && (
              <div style={{ gridColumn: '1 / -1' }}>
                <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--n-500)', fontFamily: 'var(--font-body)', marginBottom: 6 }}>Site dimension (ft)</div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
                  {DIMENSION_SIDES.filter((s) => selectedPlot.siteDimension?.[s.key] != null).map((s) => (
                    <div key={s.key} style={{ background: 'var(--n-50)', borderRadius: 8, padding: '8px 4px', textAlign: 'center' }}>
                      <div style={{ fontSize: 10, color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>{s.label}</div>
                      <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 14, color: 'var(--ink)' }}>{selectedPlot.siteDimension![s.key]}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* CTA */}
          <div style={{ padding: '0 21px 21px', flexShrink: 0 }}>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                onClick={() => router.push(`/book?project=${encodeURIComponent(project.slug)}`)}
                style={{
                  flex: 1, padding: '13px 12px',
                  background: 'transparent', color: 'var(--ink)',
                  border: '1px solid var(--n-300)', borderRadius: 4,
                  fontFamily: 'var(--font-body)', fontWeight: 500, fontSize: 14, cursor: 'pointer',
                }}
              >
                Book visit
              </button>
              <button
                onClick={onViewSitePlan}
                style={{
                  flex: 1.618, display: 'flex', alignItems: 'center', justifyContent: 'center',
                  padding: '13px 12px', background: 'var(--forest-deep)', color: '#fff',
                  border: 'none', borderRadius: 4, fontFamily: 'var(--font-body)',
                  fontWeight: 500, fontSize: 14, cursor: 'pointer',
                }}
              >
                View site plan ›
              </button>
            </div>
          </div>
        </>
      ) : (
        /* ── Project view ──────────────────────────────────── */
        <>
          {/* Header */}
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', padding: '8px 21px 12px', borderBottom: '1px solid var(--n-100)' }}>
            <div>
              <div style={{ fontSize: 11, letterSpacing: '0.22em', textTransform: 'uppercase', color: 'var(--indian-red)', fontWeight: 700, fontFamily: 'var(--font-body)' }}>
                By Nava
              </div>
              <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, textTransform: 'uppercase', margin: '2px 0 0', color: 'var(--ink)' }}>
                {project.name}
              </h2>
            </div>
            <button
              onClick={onClose}
              aria-label="Close"
              style={{ padding: '6px', borderRadius: '50%', border: 'none', background: 'none', color: 'var(--n-400)', cursor: 'pointer' }}
            >
              <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', padding: '16px 21px' }}>
            {loading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {[1, 2].map((i) => (
                  <div key={i} style={{ height: 16, borderRadius: 4, background: 'var(--n-100)', animation: 'pulse 1.5s infinite' }} />
                ))}
              </div>
            ) : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
                  <div style={{ background: 'var(--n-50)', borderRadius: 8, padding: 13 }}>
                    <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>Available</div>
                    <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, marginTop: 4, color: 'var(--ink)' }}>
                      {data?.availableCount ?? 0} <small style={{ fontSize: 12, color: 'var(--n-500)' }}>plots</small>
                    </div>
                  </div>
                  <div style={{ background: 'var(--n-50)', borderRadius: 8, padding: 13 }}>
                    <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>Starting price</div>
                    <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, marginTop: 4, color: 'var(--ink)' }}>
                      {data?.startingPrice ? formatPrice(data.startingPrice) : '—'}
                    </div>
                  </div>
                </div>

                {project.brochure_url && (
                  <a
                    href={project.brochure_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                      padding: '12px', marginBottom: 16,
                      background: 'var(--n-50)', color: 'var(--ink)',
                      border: '1px solid var(--n-200)', borderRadius: 4,
                      fontFamily: 'var(--font-body)', fontWeight: 500, fontSize: 14,
                      textDecoration: 'none',
                    }}
                  >
                    <svg width="16" height="16" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.8}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                    </svg>
                    View brochure
                  </a>
                )}

                {data && data.landmarks.length > 0 && (
                  <div>
                    <div style={{ fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--n-500)', fontFamily: 'var(--font-body)', marginBottom: 8 }}>
                      Nearby landmarks · tap for route
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {data.landmarks.map((lm) => {
                        const isActive = activeLandmark?.id === lm.id
                        const dist = project?.latitude && project?.longitude
                          ? formatDist(haversineKm(project.latitude, project.longitude, lm.latitude, lm.longitude))
                          : null
                        return (
                          <button
                            key={lm.id}
                            onClick={() => onLandmarkSelect(isActive ? null : lm)}
                            style={{
                              fontFamily: 'var(--font-body)',
                              fontSize: 12,
                              fontWeight: 500,
                              padding: '6px 12px',
                              borderRadius: 999,
                              border: `1px solid ${isActive ? 'var(--forest-green)' : 'var(--n-300)'}`,
                              background: isActive ? 'var(--forest-green)' : 'var(--surface)',
                              color: isActive ? '#fff' : 'var(--n-600)',
                              cursor: 'pointer',
                            }}
                          >
                            {lm.name}{dist ? <span style={{ opacity: 0.7, marginLeft: 5 }}>— {dist}</span> : null}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* CTA */}
          {!loading && (
            <div style={{ padding: '16px 21px', borderTop: '1px solid var(--n-100)', flexShrink: 0 }}>
              <button
                onClick={onViewSitePlan}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  width: '100%', padding: '13px 24px',
                  background: 'var(--forest-deep)', color: '#fff',
                  border: 'none', borderRadius: 4,
                  fontFamily: 'var(--font-body)', fontWeight: 500, fontSize: 14, cursor: 'pointer',
                }}
              >
                View site plan ›
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
