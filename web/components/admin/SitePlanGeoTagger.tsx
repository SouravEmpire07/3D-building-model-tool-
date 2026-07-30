'use client'

import dynamic from 'next/dynamic'
import { useState } from 'react'
import { createBrowserClient } from '@/lib/supabase/client'

const GeoTagModal = dynamic(() => import('./SitePlanGeoTagModal'), { ssr: false })

interface Props {
  projectId: string
  companyId: string
  sitePlanImageUrl: string | null
  mapOverlayImageUrl?: string | null
  projectLat: number | null
  projectLng: number | null
  initialGeoBounds: number[][] | null
}

export default function SitePlanGeoTagger({
  projectId,
  companyId,
  sitePlanImageUrl,
  mapOverlayImageUrl,
  projectLat,
  projectLng,
  initialGeoBounds,
}: Props) {
  const [geoBounds, setGeoBounds] = useState<number[][] | null>(initialGeoBounds)
  const [isOpen, setIsOpen] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  function showToast(msg: string) {
    setToast(msg)
    setTimeout(() => setToast(null), 3000)
  }

  async function handleClear() {
    setClearing(true)
    setError(null)
    const supabase = createBrowserClient()
    const { error: err } = await supabase
      .from('projects')
      .update({ geo_bounds: null })
      .eq('id', projectId)

    if (err) {
      setError(err.message)
      setClearing(false)
      return
    }

    setGeoBounds(null)
    setClearing(false)
    showToast('Georeferencing cleared')
  }

  return (
    <>
      <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: 24, marginTop: 8 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
          <div>
            <p style={{ fontSize: 14, fontWeight: 500, color: '#374151', margin: '0 0 4px' }}>
              Map Georeferencing
            </p>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span style={{
                width: 8, height: 8, borderRadius: '50%',
                background: geoBounds ? '#22c55e' : '#9ca3af',
                display: 'inline-block', flexShrink: 0,
              }} />
              <span style={{ fontSize: 12, color: '#6b7280' }}>
                {geoBounds
                  ? 'Georeferenced — site plan will appear on the public map at high zoom. Decorators are placed in the same editor.'
                  : sitePlanImageUrl
                    ? 'Not georeferenced — click Pin to Map to position the site plan and its decorators'
                    : 'Upload a site plan image above and save before pinning to map'}
              </span>
            </div>
            {error && <p style={{ fontSize: 12, color: '#dc2626', marginTop: 6 }}>{error}</p>}
          </div>

          <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
            {geoBounds && (
              <button
                type="button"
                onClick={handleClear}
                disabled={clearing}
                style={{
                  padding: '6px 14px', border: '1px solid #fca5a5', borderRadius: 4,
                  background: 'none', color: '#dc2626', fontSize: 13,
                  cursor: clearing ? 'not-allowed' : 'pointer', opacity: clearing ? 0.6 : 1,
                }}
              >
                {clearing ? 'Clearing…' : 'Clear'}
              </button>
            )}
            <button
              type="button"
              onClick={() => sitePlanImageUrl && setIsOpen(true)}
              disabled={!sitePlanImageUrl}
              title={!sitePlanImageUrl ? 'Upload a site plan image first, then save the form' : undefined}
              style={{
                padding: '6px 14px', border: 'none', borderRadius: 4,
                background: sitePlanImageUrl ? '#111827' : '#d1d5db',
                color: sitePlanImageUrl ? '#fff' : '#9ca3af',
                fontSize: 13, fontWeight: 500,
                cursor: sitePlanImageUrl ? 'pointer' : 'not-allowed',
              }}
            >
              {geoBounds ? 'Re-pin to Map' : 'Pin to Map'}
            </button>
          </div>
        </div>
      </div>

      {isOpen && (
        <GeoTagModal
          projectId={projectId}
          companyId={companyId}
          sitePlanImageUrl={sitePlanImageUrl}
          mapOverlayImageUrl={mapOverlayImageUrl}
          projectLat={projectLat}
          projectLng={projectLng}
          initialGeoBounds={geoBounds}
          onClose={() => setIsOpen(false)}
          onSaved={(bounds) => {
            setGeoBounds(bounds)
            setIsOpen(false)
            showToast('Georeferencing saved')
          }}
        />
      )}

      {toast && (
        <div style={{
          position: 'fixed', bottom: 24, right: 24, zIndex: 100,
          padding: '10px 16px', background: '#111827', color: '#fff',
          borderRadius: 6, fontSize: 13, boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
        }}>
          {toast}
        </div>
      )}
    </>
  )
}
