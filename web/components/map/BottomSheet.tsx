'use client'

import { useEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'
import Link from 'next/link'
import type { MapProject, PanelData, Landmark } from './MaplibreMap'

interface Props {
  project: MapProject | null
  data: PanelData | null
  loading: boolean
  activeLandmark: Landmark | null
  onClose: () => void
  onLandmarkSelect: (landmark: Landmark | null) => void
}

function formatPrice(price: number) {
  if (price >= 10000000) return `₹${(price / 10000000).toFixed(1)} Cr`
  if (price >= 100000) return `₹${(price / 100000).toFixed(1)} L`
  return `₹${price.toLocaleString('en-IN')}`
}

export default function BottomSheet({
  project,
  data,
  loading,
  activeLandmark,
  onClose,
  onLandmarkSelect,
}: Props) {
  const sheetRef = useRef<HTMLDivElement>(null)
  const [activePhaseId, setActivePhaseId] = useState<string | null>(null)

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

  useEffect(() => {
    if (data?.phases?.[0]) setActivePhaseId(data.phases[0].id)
  }, [data])

  if (!project) return null

  const activePhase = data?.phases.find((ph) => ph.id === activePhaseId) ?? data?.phases[0]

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
      }}
    >
      {/* Drag handle */}
      <div style={{ display: 'flex', justifyContent: 'center', padding: '12px 0 4px' }}>
        <div style={{ width: 40, height: 4, background: 'var(--n-200)', borderRadius: 999 }} />
      </div>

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
            {/* Phase tabs */}
            {data && data.phases.length > 0 && (
              <div style={{ display: 'flex', gap: 4, borderBottom: '1px solid var(--n-100)', marginBottom: 16 }}>
                {data.phases.map((phase) => {
                  const isActive = activePhaseId === phase.id
                  return (
                    <button
                      key={phase.id}
                      onClick={() => setActivePhaseId(phase.id)}
                      style={{
                        fontFamily: 'var(--font-body)',
                        fontWeight: 500,
                        fontSize: 13,
                        background: 'none',
                        border: 'none',
                        padding: '8px 12px',
                        cursor: 'pointer',
                        color: isActive ? 'var(--forest-green)' : 'var(--n-500)',
                        borderBottom: `2px solid ${isActive ? 'var(--forest-green)' : 'transparent'}`,
                        marginBottom: -1,
                      }}
                    >
                      {phase.name}
                    </button>
                  )
                })}
              </div>
            )}

            {/* Stats */}
            {activePhase && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 16 }}>
                <div style={{ background: 'var(--n-50)', borderRadius: 8, padding: 13 }}>
                  <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>Available</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, marginTop: 4, color: 'var(--ink)' }}>
                    {activePhase.available_count} <small style={{ fontSize: 12, color: 'var(--n-500)' }}>plots</small>
                  </div>
                </div>
                <div style={{ background: 'var(--n-50)', borderRadius: 8, padding: 13 }}>
                  <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>Starting price</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, marginTop: 4, color: 'var(--ink)' }}>
                    {activePhase.starting_price ? formatPrice(activePhase.starting_price) : '—'}
                  </div>
                </div>
              </div>
            )}

            {/* Landmarks */}
            {data && data.landmarks.length > 0 && (
              <div>
                <div style={{ fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--n-500)', fontFamily: 'var(--font-body)', marginBottom: 8 }}>
                  Nearby landmarks
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {data.landmarks.map((lm) => {
                    const isActive = activeLandmark?.id === lm.id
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
                        {lm.name}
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
          <Link
            href={`/project/${project.slug}`}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '100%',
              padding: '13px 24px',
              background: 'var(--forest-deep)',
              color: '#fff',
              border: 'none',
              borderRadius: 4,
              fontFamily: 'var(--font-body)',
              fontWeight: 500,
              fontSize: 14,
              textDecoration: 'none',
            }}
          >
            View site plan ›
          </Link>
        </div>
      )}
    </div>
  )
}
