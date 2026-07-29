'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { createBrowserClient } from '@/lib/supabase/client'

// Production-grade cutout tool. Brush-based KEEP / REMOVE painting (like Pixlr):
// paint over what to remove (it turns red), switch to Keep to paint it back.
// Undo, adjustable brush, multiple strokes. Exports a SAME-DIMENSIONS transparent
// PNG (removed areas → alpha 0) so the single site-plan polygon mapping stays
// aligned on the map. The image is drawn at its NATURAL aspect — never stretched.

type Mode = 'remove' | 'keep'

interface Props {
  imageUrl: string
  companyId: string
  projectId: string
  onClose: () => void
  onSaved: (url: string | null) => void
  /** Toolbar heading. Defaults to the site-plan wording. */
  title?: string
  /** Storage destination override. Defaults to the project map-overlay path in
   *  the site-plans bucket. Fixed paths get cache-busted by uploadBlob. */
  uploadPath?: string
  bucket?: string
  /** When provided, called to persist the cutout URL (null = remove) instead of
   *  writing projects.map_overlay_image_url. Return an error string or null. */
  onPersist?: (url: string | null) => Promise<string | null>
}

const REMOVE_RGBA = 'rgba(220,38,38,1)' // solid; the canvas is shown at reduced opacity
const UNDO_LIMIT = 25

export default function ImageCutoutEditor({
  imageUrl,
  companyId,
  projectId,
  onClose,
  onSaved,
  title = 'Cut Out Map Overlay',
  uploadPath,
  bucket = 'site-plans',
  onPersist,
}: Props) {
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null)
  const [fit, setFit] = useState<{ w: number; h: number } | null>(null)
  const [mode, setMode] = useState<Mode>('remove')
  const [brush, setBrush] = useState(48) // radius, natural px
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [canUndo, setCanUndo] = useState(false)
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null)

  // A real <img> element (CORS-enabled) so EXIF orientation is applied exactly like
  // the public site viewer — used for measuring dimensions AND for export drawImage.
  const imgElRef = useRef<HTMLImageElement | null>(null)
  const overlayRef = useRef<HTMLCanvasElement | null>(null) // natural-res removal mask (red = remove)
  const areaRef = useRef<HTMLDivElement | null>(null)
  const drawingRef = useRef(false)
  const lastPtRef = useRef<{ x: number; y: number } | null>(null)
  const undoRef = useRef<ImageData[]>([])
  const modeRef = useRef<Mode>(mode)
  const brushRef = useRef(brush)
  useEffect(() => { modeRef.current = mode }, [mode])
  useEffect(() => { brushRef.current = brush }, [brush])

  // Image dimensions come from the <img> element's onLoad (naturalWidth/Height,
  // which the browser reports EXIF-ORIENTED) — see the hidden loader in the render.
  function onImgLoad(e: React.SyntheticEvent<HTMLImageElement>) {
    const el = e.currentTarget
    const w = el.naturalWidth
    const h = el.naturalHeight
    if (!w || !h) return
    imgElRef.current = el
    if (!overlayRef.current || overlayRef.current.width !== w || overlayRef.current.height !== h) {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      overlayRef.current = c
    }
    setNatural({ w, h })
  }

  // ── Fit the image into the available area at NATURAL aspect (no stretch) ──
  useEffect(() => {
    if (!natural) return
    const el = areaRef.current
    if (!el) return
    const compute = () => {
      const r = el.getBoundingClientRect()
      const pad = 24
      const availW = Math.max(1, r.width - pad * 2)
      const availH = Math.max(1, r.height - pad * 2)
      const scale = Math.min(availW / natural.w, availH / natural.h)
      setFit({ w: Math.round(natural.w * scale), h: Math.round(natural.h * scale) })
    }
    compute()
    const ro = new ResizeObserver(compute)
    ro.observe(el)
    return () => ro.disconnect()
  }, [natural])

  const toNatural = useCallback((clientX: number, clientY: number) => {
    // Measure the ON-SCREEN canvas (the offscreen mask has no layout → 0×0 rect).
    const view = document.getElementById('cutout-view') as HTMLCanvasElement | null
    const c = overlayRef.current
    if (!view || !c) return null
    const r = view.getBoundingClientRect()
    if (!r.width || !r.height) return null
    return {
      x: ((clientX - r.left) / r.width) * c.width,
      y: ((clientY - r.top) / r.height) * c.height,
    }
  }, [])

  const paintSegment = useCallback((from: { x: number; y: number }, to: { x: number; y: number }) => {
    const c = overlayRef.current
    if (!c) return
    const ctx = c.getContext('2d')
    if (!ctx) return
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = brushRef.current * 2
    if (modeRef.current === 'remove') {
      ctx.globalCompositeOperation = 'source-over'
      ctx.strokeStyle = REMOVE_RGBA
    } else {
      // Keep = erase the removal mask back to transparent.
      ctx.globalCompositeOperation = 'destination-out'
      ctx.strokeStyle = 'rgba(0,0,0,1)'
    }
    ctx.beginPath()
    ctx.moveTo(from.x, from.y)
    ctx.lineTo(to.x, to.y)
    ctx.stroke()
    // reflect the mask onto the visible overlay canvas
    const view = document.getElementById('cutout-view') as HTMLCanvasElement | null
    if (view) {
      const vctx = view.getContext('2d')
      if (vctx) {
        vctx.clearRect(0, 0, view.width, view.height)
        vctx.drawImage(c, 0, 0)
      }
    }
  }, [])

  function pushUndo() {
    const c = overlayRef.current
    if (!c) return
    const ctx = c.getContext('2d')
    if (!ctx) return
    undoRef.current.push(ctx.getImageData(0, 0, c.width, c.height))
    if (undoRef.current.length > UNDO_LIMIT) undoRef.current.shift()
    setCanUndo(true)
  }

  function repaintView() {
    const c = overlayRef.current
    const view = document.getElementById('cutout-view') as HTMLCanvasElement | null
    if (!c || !view) return
    const vctx = view.getContext('2d')
    if (!vctx) return
    vctx.clearRect(0, 0, view.width, view.height)
    vctx.drawImage(c, 0, 0)
  }

  function onPointerDown(e: React.PointerEvent) {
    const p = toNatural(e.clientX, e.clientY)
    if (!p) return
    try { (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId) } catch { /* no active pointer */ }
    pushUndo()
    drawingRef.current = true
    lastPtRef.current = p
    paintSegment(p, p)
    setDirty(true)
  }

  function onPointerMove(e: React.PointerEvent) {
    const p = toNatural(e.clientX, e.clientY)
    if (p) {
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
      setCursor({ x: e.clientX - r.left, y: e.clientY - r.top })
    }
    if (!drawingRef.current || !p) return
    const last = lastPtRef.current || p
    paintSegment(last, p)
    lastPtRef.current = p
  }

  function onPointerUp() {
    drawingRef.current = false
    lastPtRef.current = null
  }

  function undo() {
    const img = undoRef.current.pop()
    const c = overlayRef.current
    if (!img || !c) return
    c.getContext('2d')?.putImageData(img, 0, 0)
    setCanUndo(undoRef.current.length > 0)
    if (undoRef.current.length === 0) setDirty(false)
    repaintView()
  }

  function reset() {
    const c = overlayRef.current
    if (!c) return
    c.getContext('2d')?.clearRect(0, 0, c.width, c.height)
    undoRef.current = []
    setCanUndo(false)
    setDirty(false)
    repaintView()
  }

  async function uploadBlob(blob: Blob): Promise<string> {
    const path = uploadPath ?? `${companyId}/${projectId}/map-overlay.png`
    const res = await fetch('/api/storage/upload-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ bucket, path, content_type: 'image/png' }),
    })
    if (!res.ok) {
      const d = await res.json().catch(() => ({}))
      throw new Error(d.error === 'forbidden_path' ? 'Not allowed to write here.' : 'Could not get an upload URL.')
    }
    const { upload_url, public_url } = await res.json()
    const put = await fetch(upload_url, { method: 'PUT', headers: { 'Content-Type': 'image/png' }, body: blob })
    if (!put.ok) throw new Error('Upload to storage failed.')
    return `${public_url}?v=${Date.now()}`
  }

  async function handleSave() {
    const img = imgElRef.current
    const overlay = overlayRef.current
    if (!img || !overlay || !natural) return
    if (!dirty) { setError('Paint over the areas to remove first.'); return }
    setSaving(true)
    setError(null)
    try {
      const out = document.createElement('canvas')
      out.width = natural.w
      out.height = natural.h
      const ctx = out.getContext('2d')
      if (!ctx) throw new Error('Canvas not supported.')
      ctx.drawImage(img, 0, 0, natural.w, natural.h)
      // Erase everywhere the removal mask was painted → transparency.
      ctx.globalCompositeOperation = 'destination-out'
      ctx.drawImage(overlay, 0, 0)
      ctx.globalCompositeOperation = 'source-over'

      const blob = await new Promise<Blob | null>((r) => out.toBlob(r, 'image/png'))
      if (!blob) throw new Error('Could not export (the image may block cross-origin canvas export).')
      const url = await uploadBlob(blob)
      if (onPersist) {
        const errMsg = await onPersist(url)
        if (errMsg) throw new Error(errMsg)
      } else {
        const supabase = createBrowserClient()
        const { error: err } = await supabase.from('projects').update({ map_overlay_image_url: url }).eq('id', projectId)
        if (err) throw new Error(err.message)
      }
      onSaved(url)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed.')
    } finally {
      setSaving(false)
    }
  }

  async function handleRemoveOverlay() {
    setSaving(true)
    setError(null)
    try {
      if (onPersist) {
        const errMsg = await onPersist(null)
        if (errMsg) throw new Error(errMsg)
      } else {
        const supabase = createBrowserClient()
        const { error: err } = await supabase.from('projects').update({ map_overlay_image_url: null }).eq('id', projectId)
        if (err) throw new Error(err.message)
      }
      onSaved(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove the overlay.')
    } finally {
      setSaving(false)
    }
  }

  const modeBtn = (m: Mode, label: string): React.CSSProperties => ({
    padding: '7px 16px', borderRadius: 4, fontSize: 13, fontWeight: 600, cursor: 'pointer',
    border: `1px solid ${mode === m ? '#f59e0b' : '#374151'}`,
    background: mode === m ? '#f59e0b' : 'none',
    color: mode === m ? '#111827' : '#d1d5db',
  })
  const flatBtn: React.CSSProperties = {
    padding: '7px 12px', border: '1px solid #374151', borderRadius: 4, background: 'none',
    color: '#d1d5db', fontSize: 13, cursor: 'pointer',
  }

  // Brush ring radius in DISPLAY px (natural px scaled to fit).
  const ringR = fit && natural ? brush * (fit.w / natural.w) : brush

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 60, display: 'flex', flexDirection: 'column', background: 'rgba(0,0,0,0.94)' }}>
      {/* Toolbar */}
      <div style={{
        position: 'relative', zIndex: 2, display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap',
        padding: '12px 20px', background: '#111827', color: '#fff', flexShrink: 0,
      }}>
        <div style={{ flexShrink: 0 }}>
          <p style={{ fontSize: 14, fontWeight: 600, margin: 0 }}>{title}</p>
          <p style={{ fontSize: 12, color: '#9ca3af', margin: '3px 0 0' }}>
            Paint over what to REMOVE (shows red). Switch to Keep to paint it back. Removed areas become transparent on the map.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
          <button type="button" style={modeBtn('remove', 'Remove')} onClick={() => setMode('remove')}>🧽 Remove</button>
          <button type="button" style={modeBtn('keep', 'Keep')} onClick={() => setMode('keep')}>↩ Keep</button>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 6 }}>
            <span style={{ fontSize: 12, color: '#9ca3af' }}>Brush</span>
            <input type="range" min={8} max={200} step={2} value={brush} onChange={(e) => setBrush(+e.target.value)} style={{ accentColor: '#f59e0b', width: 120, cursor: 'pointer' }} />
            <span style={{ fontSize: 12, color: '#f59e0b', fontFamily: 'monospace', width: 34, textAlign: 'right' }}>{brush}</span>
          </div>

          <button type="button" style={{ ...flatBtn, opacity: canUndo ? 1 : 0.4, cursor: canUndo ? 'pointer' : 'not-allowed' }} disabled={!canUndo} onClick={undo}>↶ Undo</button>
          <button type="button" style={flatBtn} onClick={reset}>Reset</button>
          <button type="button" style={{ ...flatBtn, border: '1px solid #7f1d1d', color: '#fca5a5' }} disabled={saving} onClick={handleRemoveOverlay}>Remove overlay</button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
          {error && <span style={{ fontSize: 12, color: '#f87171', maxWidth: 280 }}>{error}</span>}
          <button type="button" onClick={onClose} disabled={saving} style={{ padding: '7px 16px', border: '1px solid #374151', borderRadius: 4, background: 'none', color: '#d1d5db', fontSize: 13, cursor: 'pointer' }}>Cancel</button>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving || !dirty}
            style={{
              padding: '7px 16px', border: 'none', borderRadius: 4,
              background: dirty ? '#22c55e' : '#374151', color: '#fff', fontSize: 13, fontWeight: 600,
              cursor: saving || !dirty ? 'not-allowed' : 'pointer', opacity: saving ? 0.6 : 1,
            }}
          >
            {saving ? 'Saving…' : 'Save Cutout'}
          </button>
        </div>
      </div>

      {/* Hidden loader: reports EXIF-oriented naturalWidth/Height and is the CORS
          source for export drawImage (matches how the site viewer renders). */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={imgElRef} src={imageUrl} crossOrigin="anonymous" alt="" onLoad={onImgLoad} onError={() => setError('Could not load the image for editing.')} style={{ display: 'none' }} />

      {/* Canvas area */}
      <div ref={areaRef} style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {!natural ? (
          <span style={{ color: '#9ca3af', fontSize: 13 }}>{error ?? 'Loading image…'}</span>
        ) : fit ? (
          <div
            style={{ position: 'relative', width: fit.w, height: fit.h, boxShadow: '0 0 0 1px #374151', backgroundImage: 'repeating-conic-gradient(#2b2b2b 0% 25%, #222 0% 50%)', backgroundSize: '24px 24px' }}
            onPointerLeave={() => setCursor(null)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={imageUrl} alt="Site plan" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', pointerEvents: 'none', userSelect: 'none' }} />
            <canvas
              id="cutout-view"
              width={natural.w}
              height={natural.h}
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0.5, touchAction: 'none', cursor: 'none' }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
            />
            {/* Brush ring cursor */}
            {cursor && (
              <div style={{
                position: 'absolute', left: cursor.x, top: cursor.y, width: ringR * 2, height: ringR * 2,
                marginLeft: -ringR, marginTop: -ringR, borderRadius: '50%',
                border: `2px solid ${mode === 'remove' ? '#f87171' : '#4ade80'}`,
                boxShadow: '0 0 0 1px rgba(0,0,0,0.5)', pointerEvents: 'none',
              }} />
            )}
          </div>
        ) : null}
      </div>
    </div>
  )
}
