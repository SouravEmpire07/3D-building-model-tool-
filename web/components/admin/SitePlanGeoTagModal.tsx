'use client'

import { useEffect, useRef, useState } from 'react'
import maplibregl from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { createBrowserClient } from '@/lib/supabase/client'
import ImageCutoutEditor from './ImageCutoutEditor'

type Corner = 'nw' | 'ne' | 'se' | 'sw'

interface OverlayRect {
  left: number
  top: number
  width: number
  height: number
}

interface Props {
  projectId: string
  sitePlanImageUrl: string | null
  /** Owning company — needed to namespace the cutout upload. */
  companyId: string
  /** Current map-overlay cutout (if any). Shown while pinning; the pin uses it. */
  mapOverlayImageUrl?: string | null
  projectLat: number | null
  projectLng: number | null
  initialGeoBounds: number[][] | null
  onClose: () => void
  onSaved: (bounds: number[][]) => void
  /** Heading shown in the modal toolbar. Defaults to the site-plan wording. */
  title?: string
  /** When provided, the modal calls this to persist the bounds instead of
   *  updating projects.geo_bounds. Return an error string, or null on success. */
  onPersist?: (bounds: number[][]) => Promise<string | null>
  /** Read-only geo-anchored raster (e.g. the already-pinned site plan) drawn on
   *  the map for reference while placing something else, exactly at its saved
   *  bounds. Moves with the map, not draggable. */
  referenceOverlay?: { imageUrl: string; geoBounds: number[][] } | null
  /** Where "Edit Image" uploads and persists its cutout. Omit for the default:
   *  the project map-overlay path + projects.map_overlay_image_url. Decorators
   *  MUST pass this or the cutout would clobber the project's overlay. */
  cutoutOptions?: {
    title?: string
    uploadPath: string
    bucket: string
    onPersist: (url: string | null) => Promise<string | null>
  }
}

export default function SitePlanGeoTagModal({
  projectId,
  sitePlanImageUrl,
  companyId,
  mapOverlayImageUrl,
  projectLat,
  projectLng,
  initialGeoBounds,
  onClose,
  onSaved,
  title = 'Georeference Site Plan',
  onPersist,
  referenceOverlay = null,
  cutoutOptions,
}: Props) {
  // The image shown while pinning: the cutout overlay if one exists, else the
  // full site plan. "Edit Image" opens the cutout editor (which edits from the
  // ORIGINAL site plan and writes map_overlay_image_url directly).
  const [overlayUrl, setOverlayUrl] = useState<string | null>(mapOverlayImageUrl || sitePlanImageUrl)
  const [editorOpen, setEditorOpen] = useState(false)
  const mapContainerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<maplibregl.Map | null>(null)
  const [overlayRect, setOverlayRect] = useState<OverlayRect>({ left: 0, top: 0, width: 320, height: 320 })
  const [rotation, setRotation] = useState(0)
  // Transient alignment aid: fade the pinned image so the admin can line it up
  // against the satellite while placing it. NOT persisted — the public map shows
  // the overlay at full (100%) opacity.
  const [pinOpacity, setPinOpacity] = useState(0.72)
  const [mapReady, setMapReady] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    if (!mapContainerRef.current) return

    const center: [number, number] = [projectLng ?? 77.5946, projectLat ?? 12.9716]

    const map = new maplibregl.Map({
      container: mapContainerRef.current,
      style: '/api/map/esri-style',
      center,
      zoom: 15,
      dragRotate: true,
      pitchWithRotate: true,
    })

    map.addControl(new maplibregl.NavigationControl({ showCompass: true, visualizePitch: true }), 'top-right')
    mapRef.current = map

    map.on('load', () => {
      if (initialGeoBounds && initialGeoBounds.length >= 4) {
        const bounds = new maplibregl.LngLatBounds()
        initialGeoBounds.slice(0, 4).forEach(([lng, lat]) => bounds.extend([lng, lat] as [number, number]))
        map.fitBounds(bounds, { padding: 140, duration: 0 })
      }
      setMapReady(true)
    })

    return () => {
      map.remove()
      mapRef.current = null
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Reference raster (the pinned site plan) — geo-anchored so it pans/zooms with
  // the map. May arrive after map load (it's fetched fresh), hence its own effect.
  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map || !referenceOverlay) return
    const gb = referenceOverlay.geoBounds
    if (!Array.isArray(gb) || gb.length < 4) return
    const coords = [
      [gb[0][0], gb[0][1]],
      [gb[1][0], gb[1][1]],
      [gb[2][0], gb[2][1]],
      [gb[3][0], gb[3][1]],
    ] as [[number, number], [number, number], [number, number], [number, number]]

    const existing = map.getSource('reference-overlay') as maplibregl.ImageSource | undefined
    if (existing) {
      existing.updateImage({ url: referenceOverlay.imageUrl, coordinates: coords })
      return
    }
    map.addSource('reference-overlay', {
      type: 'image',
      url: referenceOverlay.imageUrl,
      coordinates: coords,
    })
    map.addLayer({
      id: 'reference-overlay',
      type: 'raster',
      source: 'reference-overlay',
      paint: { 'raster-opacity': 0.85, 'raster-fade-duration': 0 },
    })
    // Nothing being re-positioned yet: land the camera on the pinned site plan
    // instead of the bare project coordinates.
    if (!initialGeoBounds || initialGeoBounds.length < 4) {
      const b = new maplibregl.LngLatBounds()
      coords.forEach((c) => b.extend(c))
      map.fitBounds(b, { padding: 140, duration: 0 })
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady, referenceOverlay])

  useEffect(() => {
    if (!mapReady || !mapContainerRef.current) return
    const map = mapRef.current
    if (!map) return

    const W = mapContainerRef.current.clientWidth
    const H = mapContainerRef.current.clientHeight

    if (initialGeoBounds && initialGeoBounds.length >= 4) {
      const [nw, ne, , sw] = initialGeoBounds
      const pNW = map.project([nw[0], nw[1]] as [number, number])
      const pNE = map.project([ne[0], ne[1]] as [number, number])
      const pSW = map.project([sw[0], sw[1]] as [number, number])

      const width = Math.sqrt((pNE.x - pNW.x) ** 2 + (pNE.y - pNW.y) ** 2)
      const height = Math.sqrt((pSW.x - pNW.x) ** 2 + (pSW.y - pNW.y) ** 2)
      const cx = (pNW.x + pNE.x) / 2 + (pSW.x - pNW.x) / 2
      const cy = (pNW.y + pNE.y) / 2 + (pSW.y - pNW.y) / 2
      const rot = Math.atan2(pNE.y - pNW.y, pNE.x - pNW.x) * (180 / Math.PI)

      setOverlayRect({ left: cx - width / 2, top: cy - height / 2, width, height })
      setRotation(rot)
    } else {
      const size = Math.min(W, H) * 0.48
      setOverlayRect({ left: (W - size) / 2, top: (H - size) / 2, width: size, height: size })
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapReady])

  function onOverlayMouseDown(e: React.MouseEvent<HTMLDivElement>) {
    e.preventDefault()
    mapRef.current?.dragPan.disable()

    const startX = e.clientX
    const startY = e.clientY
    const startLeft = overlayRect.left
    const startTop = overlayRect.top

    const onMove = (ev: MouseEvent) => {
      setOverlayRect(prev => ({
        ...prev,
        left: startLeft + (ev.clientX - startX),
        top: startTop + (ev.clientY - startY),
      }))
    }
    const onUp = () => {
      mapRef.current?.dragPan.enable()
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  function onHandleMouseDown(e: React.MouseEvent, corner: Corner) {
    e.preventDefault()
    e.stopPropagation()
    mapRef.current?.dragPan.disable()

    const MIN = 80
    const startX = e.clientX
    const startY = e.clientY
    const s = { ...overlayRect }
    const rad = -(rotation * Math.PI) / 180

    const onMove = (ev: MouseEvent) => {
      const dxScreen = ev.clientX - startX
      const dyScreen = ev.clientY - startY
      // transform screen delta into overlay local space (inverse rotation)
      const dx = dxScreen * Math.cos(rad) - dyScreen * Math.sin(rad)
      const dy = dxScreen * Math.sin(rad) + dyScreen * Math.cos(rad)

      let { left, top, width, height } = s

      if (corner === 'nw') {
        const w = Math.max(MIN, s.width - dx)
        const h = Math.max(MIN, s.height - dy)
        left = s.left + (s.width - w)
        top = s.top + (s.height - h)
        width = w; height = h
      } else if (corner === 'ne') {
        const h = Math.max(MIN, s.height - dy)
        top = s.top + (s.height - h)
        width = Math.max(MIN, s.width + dx)
        height = h
      } else if (corner === 'se') {
        width = Math.max(MIN, s.width + dx)
        height = Math.max(MIN, s.height + dy)
      } else {
        const w = Math.max(MIN, s.width - dx)
        left = s.left + (s.width - w)
        width = w
        height = Math.max(MIN, s.height + dy)
      }

      setOverlayRect({ left, top, width, height })
    }
    const onUp = () => {
      mapRef.current?.dragPan.enable()
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  function onRotateHandleMouseDown(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    mapRef.current?.dragPan.disable()

    const container = mapContainerRef.current
    if (!container) return
    const rect = container.getBoundingClientRect()

    const cx = rect.left + overlayRect.left + overlayRect.width / 2
    const cy = rect.top + overlayRect.top + overlayRect.height / 2

    const startAngle = Math.atan2(e.clientY - cy, e.clientX - cx) * (180 / Math.PI)
    const startRotation = rotation

    const onMove = (ev: MouseEvent) => {
      const currentAngle = Math.atan2(ev.clientY - cy, ev.clientX - cx) * (180 / Math.PI)
      setRotation(startRotation + (currentAngle - startAngle))
    }
    const onUp = () => {
      mapRef.current?.dragPan.enable()
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
  }

  function rotatePoint(px: number, py: number, cx: number, cy: number, deg: number) {
    const rad = (deg * Math.PI) / 180
    return {
      x: cx + (px - cx) * Math.cos(rad) - (py - cy) * Math.sin(rad),
      y: cy + (px - cx) * Math.sin(rad) + (py - cy) * Math.cos(rad),
    }
  }

  async function handleConfirm() {
    const map = mapRef.current
    if (!map) return
    setSaving(true)
    setError(null)

    const { left, top, width, height } = overlayRect
    const cx = left + width / 2
    const cy = top + height / 2

    const rNW = rotatePoint(left, top, cx, cy, rotation)
    const rNE = rotatePoint(left + width, top, cx, cy, rotation)
    const rSE = rotatePoint(left + width, top + height, cx, cy, rotation)
    const rSW = rotatePoint(left, top + height, cx, cy, rotation)

    const nw = map.unproject([rNW.x, rNW.y])
    const ne = map.unproject([rNE.x, rNE.y])
    const se = map.unproject([rSE.x, rSE.y])
    const sw = map.unproject([rSW.x, rSW.y])

    const geoBounds = [
      [nw.lng, nw.lat],
      [ne.lng, ne.lat],
      [se.lng, se.lat],
      [sw.lng, sw.lat],
    ]

    if (onPersist) {
      const errMsg = await onPersist(geoBounds)
      if (errMsg) {
        setError(errMsg)
        setSaving(false)
        return
      }
      onSaved(geoBounds)
      return
    }

    const supabase = createBrowserClient()
    const { error: err } = await supabase
      .from('projects')
      .update({ geo_bounds: geoBounds })
      .eq('id', projectId)

    if (err) {
      setError(err.message)
      setSaving(false)
      return
    }

    onSaved(geoBounds)
  }

  const handleStyle: React.CSSProperties = {
    position: 'absolute',
    width: 14,
    height: 14,
    background: '#f59e0b',
    border: '2px solid #fff',
    borderRadius: 2,
    zIndex: 10,
  }

  const displayRotation = ((rotation % 360) + 360) % 360
  const displayRotationSigned = rotation > 180 ? rotation - 360 : rotation < -180 ? rotation + 360 : rotation

  return (
    <div style={{
      position: 'fixed', inset: 0, zIndex: 50,
      display: 'flex', flexDirection: 'column',
      background: 'rgba(0,0,0,0.88)',
    }}>
      {/* Header — position:relative + zIndex so the toolbar always paints ABOVE the
          map area (which is position:relative and would otherwise composite over it). */}
      <div style={{
        position: 'relative', zIndex: 20,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '12px 20px', background: '#111827', color: '#fff', flexShrink: 0,
        gap: 12, flexWrap: 'wrap',
      }}>
        <div style={{ flexShrink: 0 }}>
          <p style={{ fontSize: 14, fontWeight: 600, margin: 0 }}>{title}</p>
          <p style={{ fontSize: 12, color: '#9ca3af', margin: '3px 0 0' }}>
            Drag to move · Corner handles to resize · Rotation handle to rotate · Right-click drag to rotate/tilt map
          </p>
        </div>

        {/* Rotation control */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, maxWidth: 340 }}>
          <span style={{ fontSize: 12, color: '#9ca3af', flexShrink: 0 }}>Rotation</span>
          <input
            type="range"
            min={-180}
            max={180}
            step={0.5}
            value={displayRotationSigned}
            onChange={(e) => setRotation(parseFloat(e.target.value))}
            style={{ flex: 1, accentColor: '#f59e0b', cursor: 'pointer' }}
          />
          <span style={{
            fontSize: 12, color: '#f59e0b', fontFamily: 'monospace',
            minWidth: 52, textAlign: 'right', flexShrink: 0,
          }}>
            {Math.round(displayRotation)}°
          </span>
          <button
            type="button"
            onClick={() => setRotation(0)}
            style={{
              padding: '3px 8px', border: '1px solid #374151', borderRadius: 3,
              background: 'none', color: '#9ca3af', fontSize: 11, cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            Reset
          </button>
        </div>

        {/* Opacity control — alignment aid only (public map shows 100%) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, maxWidth: 260 }}>
          <span style={{ fontSize: 12, color: '#9ca3af', flexShrink: 0 }}>Opacity</span>
          <input
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={pinOpacity}
            onChange={(e) => setPinOpacity(parseFloat(e.target.value))}
            style={{ flex: 1, accentColor: '#f59e0b', cursor: 'pointer' }}
            title="Fade the image to align it — the live map always shows it at 100%"
          />
          <span style={{
            fontSize: 12, color: '#f59e0b', fontFamily: 'monospace',
            minWidth: 40, textAlign: 'right', flexShrink: 0,
          }}>
            {Math.round(pinOpacity * 100)}%
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
          {error && <span style={{ fontSize: 12, color: '#f87171' }}>{error}</span>}
          <button
            type="button"
            onClick={() => sitePlanImageUrl && setEditorOpen(true)}
            disabled={saving || !sitePlanImageUrl}
            title="Crop or cut out the image so only it shows on the map"
            style={{
              padding: '7px 14px', border: '1px solid #f59e0b', borderRadius: 4,
              background: 'none', color: '#fbbf24', fontSize: 13, fontWeight: 500,
              cursor: sitePlanImageUrl ? 'pointer' : 'not-allowed',
            }}
          >
            ✂️ Edit Image
          </button>
          <button
            onClick={onClose}
            disabled={saving}
            style={{
              padding: '7px 16px', border: '1px solid #374151', borderRadius: 4,
              background: 'none', color: '#d1d5db', fontSize: 13, cursor: 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleConfirm}
            disabled={saving}
            style={{
              padding: '7px 16px', border: 'none', borderRadius: 4,
              background: '#22c55e', color: '#fff', fontSize: 13, fontWeight: 600,
              cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.6 : 1,
            }}
          >
            {saving ? 'Saving…' : 'Confirm Placement'}
          </button>
        </div>
      </div>

      {/* Map + overlay */}
      <div style={{ position: 'relative', flex: 1 }}>
        <div ref={mapContainerRef} style={{ position: 'absolute', inset: 0 }} />

        {mapReady && (
          <div
            onMouseDown={onOverlayMouseDown}
            style={{
              position: 'absolute',
              left: overlayRect.left,
              top: overlayRect.top,
              width: overlayRect.width,
              height: overlayRect.height,
              transform: `rotate(${rotation}deg)`,
              transformOrigin: 'center center',
              cursor: 'move',
              border: '2px solid #f59e0b',
              boxSizing: 'border-box',
              userSelect: 'none',
            }}
          >
            {overlayUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={overlayUrl}
                alt="Site plan"
                draggable={false}
                style={{
                  width: '100%', height: '100%', objectFit: 'fill',
                  opacity: pinOpacity, display: 'block', pointerEvents: 'none',
                  userSelect: 'none',
                }}
              />
            )}

            {/* Rotation handle — top center */}
            <div
              onMouseDown={onRotateHandleMouseDown}
              title="Drag to rotate"
              style={{
                position: 'absolute',
                top: -36,
                left: '50%',
                transform: 'translateX(-50%)',
                width: 20,
                height: 20,
                background: '#f59e0b',
                border: '2px solid #fff',
                borderRadius: '50%',
                cursor: 'grab',
                zIndex: 10,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {/* stem line */}
              <div style={{
                position: 'absolute',
                bottom: -16,
                left: '50%',
                transform: 'translateX(-50%)',
                width: 2,
                height: 14,
                background: '#f59e0b',
              }} />
              {/* rotation icon */}
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#111" strokeWidth="2.5" strokeLinecap="round">
                <path d="M21 12a9 9 0 1 1-9-9" />
                <polyline points="21 3 21 9 15 9" />
              </svg>
            </div>

            {/* NW handle */}
            <div onMouseDown={(e) => onHandleMouseDown(e, 'nw')}
              style={{ ...handleStyle, top: -7, left: -7, cursor: 'nwse-resize' }} />
            {/* NE handle */}
            <div onMouseDown={(e) => onHandleMouseDown(e, 'ne')}
              style={{ ...handleStyle, top: -7, right: -7, cursor: 'nesw-resize' }} />
            {/* SE handle */}
            <div onMouseDown={(e) => onHandleMouseDown(e, 'se')}
              style={{ ...handleStyle, bottom: -7, right: -7, cursor: 'nwse-resize' }} />
            {/* SW handle */}
            <div onMouseDown={(e) => onHandleMouseDown(e, 'sw')}
              style={{ ...handleStyle, bottom: -7, left: -7, cursor: 'nesw-resize' }} />
          </div>
        )}
      </div>

      {editorOpen && sitePlanImageUrl && (
        <ImageCutoutEditor
          imageUrl={sitePlanImageUrl}
          companyId={companyId}
          projectId={projectId}
          title={cutoutOptions?.title}
          uploadPath={cutoutOptions?.uploadPath}
          bucket={cutoutOptions?.bucket}
          onPersist={cutoutOptions?.onPersist}
          onClose={() => setEditorOpen(false)}
          onSaved={(url) => {
            setOverlayUrl(url || sitePlanImageUrl)
            setEditorOpen(false)
          }}
        />
      )}
    </div>
  )
}
