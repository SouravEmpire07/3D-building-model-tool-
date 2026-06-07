'use client'

import { useEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'
import Image from 'next/image'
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

const Skeleton = ({ h = 74 }: { h?: number }) => (
  <div style={{
    height: h,
    borderRadius: 8,
    background: 'linear-gradient(90deg, var(--n-50), var(--n-100), var(--n-50))',
    backgroundSize: '200% 100%',
    animation: 'shimmer 1.3s infinite',
  }} />
)

export default function SidePanel({
  project,
  data,
  loading,
  activeLandmark,
  onClose,
  onLandmarkSelect,
}: Props) {
  const panelRef = useRef<HTMLDivElement>(null)
  const [activePhaseId, setActivePhaseId] = useState<string | null>(null)

  useEffect(() => {
    if (!panelRef.current) return
    if (project) {
      gsap.fromTo(
        panelRef.current,
        { x: '100%', opacity: 0 },
        { x: 0, opacity: 1, duration: 0.32, ease: 'power2.out' }
      )
    }
  }, [project])

  useEffect(() => {
    if (data?.phases?.[0]) setActivePhaseId(data.phases[0].id)
  }, [data])

  if (!project) return null

  const activePhase = data?.phases.find((ph) => ph.id === activePhaseId) ?? data?.phases[0]

  return (
    <>
      <style>{`@keyframes shimmer { 0%{background-position:200% 0} 100%{background-position:-200% 0} }`}</style>
      <div
        ref={panelRef}
        style={{
          position: 'absolute',
          right: 0,
          top: 0,
          bottom: 0,
          width: 416,
          maxWidth: '92vw',
          background: 'var(--surface)',
          boxShadow: 'var(--shadow-lg)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          zIndex: 30,
          transform: 'translateX(100%)',
        }}
      >
        {/* Hero image */}
        <div style={{ position: 'relative', aspectRatio: '1.618', flexShrink: 0, background: 'var(--n-100)' }}>
          {project.thumbnail_url ? (
            <Image
              src={project.thumbnail_url}
              alt={project.name}
              fill
              style={{ objectFit: 'cover' }}
              unoptimized
            />
          ) : (
            <div style={{ width: '100%', height: '100%', background: 'var(--n-100)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <span style={{ fontFamily: 'var(--font-display)', fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--n-500)' }}>
                {project.name}
              </span>
            </div>
          )}
          <button
            onClick={onClose}
            aria-label="Close"
            style={{
              position: 'absolute', top: 14, right: 14,
              width: 38, height: 38, borderRadius: '50%', border: 'none',
              background: 'color-mix(in srgb, var(--paper) 88%, transparent)',
              cursor: 'pointer', fontSize: 18, color: 'var(--ink)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            ✕
          </button>
        </div>

        {/* Scrollable body */}
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {/* Project lockup */}
          <div style={{ padding: '21px 34px 0' }}>
            <div style={{
              fontFamily: 'var(--font-body)',
              fontSize: 11,
              letterSpacing: '0.22em',
              textTransform: 'uppercase',
              color: 'var(--indian-red)',
              fontWeight: 700,
            }}>
              By Nava
            </div>
            <h2 style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: 'var(--t-h1)',
              lineHeight: 0.96,
              textTransform: 'uppercase',
              margin: '4px 0 8px',
              color: 'var(--ink)',
            }}>
              {project.name}
            </h2>
          </div>

          {loading ? (
            <div style={{ padding: '21px 34px', display: 'flex', flexDirection: 'column', gap: 13 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 13 }}>
                <Skeleton /><Skeleton />
              </div>
              <Skeleton h={14} />
              <div style={{ display: 'flex', gap: 8 }}>
                <Skeleton h={34} /><Skeleton h={34} /><Skeleton h={34} />
              </div>
            </div>
          ) : (
            <>
              {/* Phase tabs */}
              {data && data.phases.length > 0 && (
                <div style={{ display: 'flex', gap: 4, borderBottom: '1px solid var(--n-100)', padding: '16px 34px 0', marginTop: 8 }}>
                  {data.phases.map((phase) => {
                    const isActive = activePhaseId === phase.id
                    return (
                      <button
                        key={phase.id}
                        onClick={() => setActivePhaseId(phase.id)}
                        style={{
                          fontFamily: 'var(--font-body)',
                          fontWeight: 500,
                          fontSize: 14,
                          background: 'none',
                          border: 'none',
                          padding: '10px 14px',
                          cursor: 'pointer',
                          color: isActive ? 'var(--forest-green)' : 'var(--n-500)',
                          borderBottom: `2px solid ${isActive ? 'var(--forest-green)' : 'transparent'}`,
                          marginBottom: -1,
                          transition: 'color .15s',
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
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 13, padding: '21px 34px 0' }}>
                  <div style={{ background: 'var(--n-50)', borderRadius: 8, padding: 13 }}>
                    <div style={{ fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>Available</div>
                    <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h2)', lineHeight: 1, marginTop: 6, color: 'var(--ink)' }}>
                      {activePhase.available_count}{' '}
                      <small style={{ fontSize: 14, fontWeight: 500, color: 'var(--n-500)' }}>plots</small>
                    </div>
                  </div>
                  <div style={{ background: 'var(--n-50)', borderRadius: 8, padding: 13 }}>
                    <div style={{ fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>Starting price</div>
                    <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h2)', lineHeight: 1, marginTop: 6, color: 'var(--ink)' }}>
                      {activePhase.starting_price ? formatPrice(activePhase.starting_price) : '—'}
                    </div>
                  </div>
                </div>
              )}

              {/* Landmarks */}
              {data && data.landmarks.length > 0 && (
                <div style={{ padding: '21px 34px 0' }}>
                  <div style={{ fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--n-500)', fontFamily: 'var(--font-body)', marginBottom: 10 }}>
                    Nearby landmarks · tap for route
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
                            fontSize: 13,
                            fontWeight: 500,
                            padding: '7px 13px',
                            borderRadius: 999,
                            border: `1px solid ${isActive ? 'var(--forest-green)' : 'var(--n-300)'}`,
                            background: isActive ? 'var(--forest-green)' : 'var(--surface)',
                            color: isActive ? '#fff' : 'var(--n-600)',
                            cursor: 'pointer',
                            transition: 'all .15s',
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

        {/* Footer CTA */}
        {!loading && (
          <div style={{
            padding: '21px 34px',
            borderTop: '1px solid var(--n-100)',
            display: 'flex',
            gap: 13,
            flexShrink: 0,
          }}>
            <button
              onClick={() => window.dispatchEvent(new CustomEvent('open-entry-popup'))}
              style={{
                flex: 1,
                padding: '13px 16px',
                background: 'transparent',
                color: 'var(--ink)',
                border: '1px solid var(--n-300)',
                borderRadius: 4,
                fontFamily: 'var(--font-body)',
                fontWeight: 500,
                fontSize: 14,
                cursor: 'pointer',
                transition: 'border-color .15s',
              }}
            >
              Book visit
            </button>
            <Link
              href={`/project/${project.slug}`}
              style={{
                flex: 1.618,
                padding: '13px 16px',
                background: 'var(--forest-deep)',
                color: '#fff',
                border: 'none',
                borderRadius: 4,
                fontFamily: 'var(--font-body)',
                fontWeight: 500,
                fontSize: 14,
                cursor: 'pointer',
                textDecoration: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transition: 'background .18s',
              }}
            >
              View site plan ›
            </Link>
          </div>
        )}
      </div>
    </>
  )
}
