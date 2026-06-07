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
        { y: 0, opacity: 1, duration: 0.35, ease: 'power2.out' }
      )
    }
  }, [project])

  useEffect(() => {
    if (data?.phases?.[0]) {
      setActivePhaseId(data.phases[0].id)
    }
  }, [data])

  if (!project) return null

  const activePhase = data?.phases.find((ph) => ph.id === activePhaseId) ?? data?.phases[0]

  return (
    <div
      ref={sheetRef}
      className="absolute left-0 right-0 bottom-0 bg-white rounded-t-2xl shadow-2xl z-30 max-h-[70vh] flex flex-col"
      style={{ transform: 'translateY(100%)' }}
    >
      {/* Drag handle */}
      <div className="flex justify-center pt-3 pb-1">
        <div className="w-10 h-1 bg-neutral-200 rounded-full" />
      </div>

      {/* Header */}
      <div className="flex items-start justify-between px-5 pt-2 pb-3 border-b border-neutral-100">
        <div>
          <p className="text-xs text-neutral-400 tracking-wider uppercase mb-0.5">Project</p>
          <h2 className="text-base font-medium text-neutral-900">{project.name}</h2>
        </div>
        <button
          onClick={onClose}
          className="p-1.5 rounded-full text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition-colors"
          aria-label="Close"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
        {loading ? (
          <div className="space-y-3">
            {[1, 2].map((i) => (
              <div key={i} className="h-4 bg-neutral-100 rounded animate-pulse" />
            ))}
          </div>
        ) : (
          <>
            {/* Phase tabs */}
            {data && data.phases.length > 0 && (
              <div>
                <p className="text-xs text-neutral-400 tracking-wider uppercase mb-2">Phase</p>
                <div className="flex gap-2 flex-wrap">
                  {data.phases.map((phase) => (
                    <button
                      key={phase.id}
                      onClick={() => setActivePhaseId(phase.id)}
                      className={`text-xs px-3 py-1.5 rounded-full border transition-colors ${
                        activePhaseId === phase.id
                          ? 'bg-neutral-900 text-white border-neutral-900'
                          : 'text-neutral-600 border-neutral-200 hover:border-neutral-400'
                      }`}
                    >
                      {phase.name}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Stats */}
            {activePhase && (
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-neutral-50 rounded-lg p-3">
                  <p className="text-xs text-neutral-400 mb-1">Available</p>
                  <p className="text-lg font-medium text-neutral-900">
                    {activePhase.available_count}
                    <span className="text-xs text-neutral-400 ml-1">plots</span>
                  </p>
                </div>
                <div className="bg-neutral-50 rounded-lg p-3">
                  <p className="text-xs text-neutral-400 mb-1">Starting from</p>
                  <p className="text-sm font-medium text-neutral-900">
                    {activePhase.starting_price
                      ? formatPrice(activePhase.starting_price)
                      : '—'}
                  </p>
                </div>
              </div>
            )}

            {/* Landmarks */}
            {data && data.landmarks.length > 0 && (
              <div>
                <p className="text-xs text-neutral-400 tracking-wider uppercase mb-2">
                  Nearby landmarks
                </p>
                <div className="flex flex-wrap gap-2">
                  {data.landmarks.map((lm) => {
                    const isActive = activeLandmark?.id === lm.id
                    return (
                      <button
                        key={lm.id}
                        onClick={() => onLandmarkSelect(isActive ? null : lm)}
                        className={`text-xs px-3 py-1.5 rounded-full border transition-colors flex items-center gap-1.5 ${
                          isActive
                            ? 'bg-blue-600 text-white border-blue-600'
                            : 'text-neutral-600 border-neutral-200 hover:border-blue-300'
                        }`}
                      >
                        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                          <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                        </svg>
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
        <div className="px-5 py-4 border-t border-neutral-100">
          <Link
            href={`/project/${project.slug}`}
            className="block w-full text-center bg-neutral-900 text-white text-sm py-3 rounded-lg hover:bg-neutral-700 transition-colors"
          >
            View site plan
          </Link>
        </div>
      )}
    </div>
  )
}
