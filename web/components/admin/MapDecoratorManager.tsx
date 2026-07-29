'use client'

import dynamic from 'next/dynamic'
import { useCallback, useEffect, useRef, useState } from 'react'
import { createBrowserClient } from '@/lib/supabase/client'

const GeoTagModal = dynamic(() => import('./SitePlanGeoTagModal'), { ssr: false })

interface Decorator {
  id: string
  name: string | null
  /** Untouched original — the cutout editor always re-edits from this. */
  image_url: string
  /** Transparent-PNG cutout shown on maps when present. */
  cutout_image_url: string | null
  geo_bounds: number[][] | null
  display_order: number
}

interface Props {
  projectId: string
  /** Owning company — namespaces uploads for tenant isolation. */
  companyId: string
  projectLat: number | null
  projectLng: number | null
}

export default function MapDecoratorManager({ projectId, companyId, projectLat, projectLng }: Props) {
  const [decorators, setDecorators] = useState<Decorator[]>([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<Decorator | null>(null)
  // The pinned site plan, shown as a read-only reference while placing decorators.
  const [sitePlanRef, setSitePlanRef] = useState<{ imageUrl: string; geoBounds: number[][] } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const refreshSitePlanRef = useCallback(async () => {
    const supabase = createBrowserClient()
    const { data } = await supabase
      .from('projects')
      .select('site_plan_image_url, map_overlay_image_url, geo_bounds')
      .eq('id', projectId)
      .single()
    // Prefer the cutout — that's what the public map shows.
    const imageUrl = data?.map_overlay_image_url || data?.site_plan_image_url
    const geoBounds = Array.isArray(data?.geo_bounds) ? (data.geo_bounds as number[][]) : null
    setSitePlanRef(imageUrl && geoBounds && geoBounds.length >= 4 ? { imageUrl, geoBounds } : null)
  }, [projectId])

  useEffect(() => {
    let cancelled = false
    async function load() {
      const supabase = createBrowserClient()
      const { data } = await supabase
        .from('map_decorators')
        .select('id, name, image_url, cutout_image_url, geo_bounds, display_order')
        .eq('project_id', projectId)
        .order('display_order', { ascending: true })
      if (cancelled) return
      setDecorators(
        (data ?? []).map((d) => ({
          ...d,
          geo_bounds: Array.isArray(d.geo_bounds) ? (d.geo_bounds as number[][]) : null,
        }))
      )
      setLoading(false)
    }
    load()
    refreshSitePlanRef()
    return () => { cancelled = true }
  }, [projectId, refreshSitePlanRef])

  // Re-read the pin before opening the placement modal — the site plan may have
  // been (re-)pinned in this same session via the geo-tagger above.
  function openPlacement(deco: Decorator) {
    refreshSitePlanRef()
    setEditing(deco)
  }

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setError(null)
    setUploading(true)
    try {
      const ext = (file.name.split('.').pop() || 'png').toLowerCase()
      const fileId = crypto.randomUUID()
      const path = `${companyId}/${projectId}/decorators/${fileId}.${ext}`

      const res = await fetch('/api/storage/upload-url', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bucket: 'project-media', path, content_type: file.type }),
        credentials: 'include',
      })
      if (!res.ok) throw new Error('Failed to get upload URL')
      const { upload_url, public_url } = await res.json()

      const put = await fetch(upload_url, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
      })
      if (!put.ok) throw new Error('Upload to storage failed')

      const supabase = createBrowserClient()
      const { data, error: err } = await supabase
        .from('map_decorators')
        .insert({
          project_id: projectId,
          name: file.name,
          image_url: public_url,
          display_order: decorators.length,
        })
        .select('id, name, image_url, cutout_image_url, geo_bounds, display_order')
        .single()
      if (err || !data) throw new Error(err?.message || 'Could not save decorator')

      const deco: Decorator = { ...data, geo_bounds: null }
      setDecorators((prev) => [...prev, deco])
      openPlacement(deco) // open the placement modal immediately
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed')
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  async function handleDelete(deco: Decorator) {
    if (!confirm(`Delete decorator "${deco.name || 'untitled'}"? This cannot be undone.`)) return
    const supabase = createBrowserClient()
    const { error: err } = await supabase.from('map_decorators').delete().eq('id', deco.id)
    if (err) { setError(err.message); return }
    setDecorators((prev) => prev.filter((d) => d.id !== deco.id))
  }

  return (
    <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: 24, marginTop: 8 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div>
          <p style={{ fontSize: 14, fontWeight: 500, color: '#374151', margin: '0 0 4px' }}>
            Map Decorators
          </p>
          <p style={{ fontSize: 12, color: '#6b7280', margin: 0, maxWidth: 460 }}>
            Overlay extra images (gardens, trees, landscaping) on the satellite map. They render
            beneath the site plan and behind the plot polygons on the public map.
          </p>
        </div>

        <button
          type="button"
          onClick={() => !uploading && inputRef.current?.click()}
          disabled={uploading}
          style={{
            padding: '6px 14px', border: 'none', borderRadius: 4,
            background: uploading ? '#d1d5db' : '#111827',
            color: '#fff', fontSize: 13, fontWeight: 500, flexShrink: 0,
            cursor: uploading ? 'not-allowed' : 'pointer',
          }}
        >
          {uploading ? 'Uploading…' : '+ Add Decorator'}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          style={{ display: 'none' }}
          disabled={uploading}
        />
      </div>

      {error && <p style={{ fontSize: 12, color: '#dc2626', marginTop: 8 }}>{error}</p>}

      {loading ? (
        <p style={{ fontSize: 12, color: '#9ca3af', marginTop: 12 }}>Loading…</p>
      ) : decorators.length === 0 ? (
        <p style={{ fontSize: 12, color: '#9ca3af', marginTop: 12 }}>No decorators yet.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 14 }}>
          {decorators.map((deco) => (
            <div
              key={deco.id}
              style={{
                display: 'flex', alignItems: 'center', gap: 12,
                padding: 8, border: '1px solid #e5e7eb', borderRadius: 6, background: '#fff',
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={deco.image_url}
                alt=""
                style={{
                  width: 48, height: 48, objectFit: 'contain', flexShrink: 0,
                  borderRadius: 4, background: '#f3f4f6',
                }}
              />
              <div style={{ flex: 1, minWidth: 0 }}>
                <p style={{ fontSize: 13, color: '#111827', margin: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {deco.name || 'Decorator'}
                </p>
                <div style={{ display: 'flex', alignItems: 'center', gap: 5, marginTop: 3 }}>
                  <span style={{
                    width: 7, height: 7, borderRadius: '50%',
                    background: deco.geo_bounds ? '#22c55e' : '#f59e0b', flexShrink: 0,
                  }} />
                  <span style={{ fontSize: 11, color: '#6b7280' }}>
                    {deco.geo_bounds ? 'Placed on map' : 'Not placed — click Position'}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openPlacement(deco)}
                style={{
                  padding: '5px 12px', border: '1px solid #d1d5db', borderRadius: 4,
                  background: 'none', color: '#374151', fontSize: 12, cursor: 'pointer', flexShrink: 0,
                }}
              >
                {deco.geo_bounds ? 'Re-position' : 'Position'}
              </button>
              <button
                type="button"
                onClick={() => handleDelete(deco)}
                style={{
                  padding: '5px 12px', border: '1px solid #fca5a5', borderRadius: 4,
                  background: 'none', color: '#dc2626', fontSize: 12, cursor: 'pointer', flexShrink: 0,
                }}
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      )}

      {editing && (
        <GeoTagModal
          projectId={projectId}
          companyId={companyId}
          sitePlanImageUrl={editing.image_url}
          mapOverlayImageUrl={editing.cutout_image_url}
          projectLat={projectLat}
          projectLng={projectLng}
          initialGeoBounds={editing.geo_bounds}
          referenceOverlay={sitePlanRef}
          cutoutOptions={{
            title: 'Cut Out Decorator',
            uploadPath: `${companyId}/${projectId}/decorators/${editing.id}-cutout.png`,
            bucket: 'project-media',
            onPersist: async (url) => {
              const supabase = createBrowserClient()
              const { error: err } = await supabase
                .from('map_decorators')
                .update({ cutout_image_url: url })
                .eq('id', editing.id)
              if (err) return err.message
              setDecorators((prev) =>
                prev.map((d) => (d.id === editing.id ? { ...d, cutout_image_url: url } : d))
              )
              setEditing((prev) => (prev ? { ...prev, cutout_image_url: url } : prev))
              return null
            },
          }}
          title="Place Map Decorator"
          onPersist={async (bounds) => {
            const supabase = createBrowserClient()
            const { error: err } = await supabase
              .from('map_decorators')
              .update({ geo_bounds: bounds })
              .eq('id', editing.id)
            return err ? err.message : null
          }}
          onClose={() => setEditing(null)}
          onSaved={(bounds) => {
            setDecorators((prev) =>
              prev.map((d) => (d.id === editing.id ? { ...d, geo_bounds: bounds } : d))
            )
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}
