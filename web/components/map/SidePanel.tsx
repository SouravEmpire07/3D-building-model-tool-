'use client'

import { useEffect, useRef } from 'react'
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

const Skeleton = ({ h = 56 }: { h?: number }) => (
  <div style={{
    height: h,
    borderRadius: 6,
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

  if (!project) return null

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
          width: 312,
          maxWidth: '92vw',
          background: 'var(--surface)',
          boxShadow: 'var(--shadow-lg)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          zIndex: 30,
          transform: 'translateX(100%)',
          pointerEvents: 'auto',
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
              <span style={{ fontFamily: 'var(--font-display)', fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--n-500)' }}>
                {project.name}
              </span>
            </div>
          )}
          <button
            onClick={onClose}
            aria-label="Close"
            style={{
              position: 'absolute', top: 10, right: 10,
              width: 29, height: 29, borderRadius: '50%', border: 'none',
              background: 'color-mix(in srgb, var(--paper) 88%, transparent)',
              cursor: 'pointer', fontSize: 14, color: 'var(--ink)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            ✕
          </button>
        </div>

        {/* Scrollable body */}
        <div style={{ flex: 1, overflowY: 'auto' }}>
          {/* Project lockup */}
          <div style={{ padding: '16px 26px 0' }}>
            <div style={{
              fontFamily: 'var(--font-body)',
              fontSize: 10,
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
              fontSize: 'var(--t-h2)',
              lineHeight: 0.96,
              textTransform: 'uppercase',
              margin: '3px 0 6px',
              color: 'var(--ink)',
            }}>
              {project.name}
            </h2>
          </div>

          {loading ? (
            <div style={{ padding: '16px 26px', display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Skeleton /><Skeleton />
              </div>
              <Skeleton h={11} />
              <div style={{ display: 'flex', gap: 6 }}>
                <Skeleton h={26} /><Skeleton h={26} /><Skeleton h={26} />
              </div>
            </div>
          ) : (
            <>
              {/* Stats */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, padding: '16px 26px 0' }}>
                <div style={{ background: 'var(--n-50)', borderRadius: 6, padding: 10 }}>
                  <div style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>Available</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, marginTop: 5, color: 'var(--ink)' }}>
                    {data?.availableCount ?? 0}{' '}
                    <small style={{ fontSize: 11, fontWeight: 500, color: 'var(--n-500)' }}>plots</small>
                  </div>
                </div>
                <div style={{ background: 'var(--n-50)', borderRadius: 6, padding: 10 }}>
                  <div style={{ fontSize: 10, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--n-500)', fontFamily: 'var(--font-body)' }}>Starting price</div>
                  <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 'var(--t-h3)', lineHeight: 1, marginTop: 5, color: 'var(--ink)' }}>
                    {data?.startingPrice ? formatPrice(data.startingPrice) : '—'}
                  </div>
                </div>
              </div>

              {/* Landmarks */}
              {data && data.landmarks.length > 0 && (
                <div style={{ padding: '16px 26px 0' }}>
                  <div style={{ fontSize: 10, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--n-500)', fontFamily: 'var(--font-body)', marginBottom: 8 }}>
                    Nearby · tap for route
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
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
                            fontSize: 11,
                            fontWeight: 500,
                            padding: '5px 10px',
                            borderRadius: 999,
                            border: `1px solid ${isActive ? 'var(--forest-green)' : 'var(--n-300)'}`,
                            background: isActive ? 'var(--forest-green)' : 'var(--surface)',
                            color: isActive ? '#fff' : 'var(--n-600)',
                            cursor: 'pointer',
                            transition: 'all .15s',
                          }}
                        >
                          {lm.name}{dist ? <span style={{ opacity: 0.65, marginLeft: 5 }}>· {dist}</span> : null}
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
            padding: '16px 26px',
            borderTop: '1px solid var(--n-100)',
            display: 'flex',
            gap: 10,
            flexShrink: 0,
          }}>
            <button
              onClick={() => window.dispatchEvent(new CustomEvent('open-entry-popup'))}
              style={{
                flex: 1,
                padding: '10px 12px',
                background: 'transparent',
                color: 'var(--ink)',
                border: '1px solid var(--n-300)',
                borderRadius: 4,
                fontFamily: 'var(--font-body)',
                fontWeight: 500,
                fontSize: 12,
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
                padding: '10px 12px',
                background: 'var(--forest-deep)',
                color: '#fff',
                border: 'none',
                borderRadius: 4,
                fontFamily: 'var(--font-body)',
                fontWeight: 500,
                fontSize: 12,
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
