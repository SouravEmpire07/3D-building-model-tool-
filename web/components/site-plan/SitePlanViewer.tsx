'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createBrowserClient } from '@/lib/supabase/client'
import FilterBar, { STATUS_COLOR, type StatusCounts } from './FilterBar'
import PlotPopup from './PlotPopup'
import { dimensionKey, type PlotStatus, type SitePlanPlot, type SitePlanProject } from './types'

interface Props {
  project: SitePlanProject
  plots: SitePlanPlot[]
  logoDark?: string
  logoWhite?: string
  xsquaredLogo?: string | null
}

type Point = { x: number; y: number }
type Size = { w: number; h: number }
type Transform = { scale: number; x: number; y: number; pitch: number; bearing: number }
type DragState =
  | { mode: 'pan'; pointerId: number; start: Point; origin: Point }
  | { mode: 'angle'; pointerId: number; start: Point; pitch: number; bearing: number }

const SOFT_BG = '#F0ECE3'
const VIEW_PADDING = 42
const VIEW_PADDING_MOBILE = 20
const MIN_IMAGE_SIZE = 1
const MAX_ZOOM_MULTIPLIER = 6

export default function SitePlanViewer({
  project,
  plots,
  logoDark = '/logo-ink.png',
  xsquaredLogo = null,
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const tooltipRef = useRef<HTMLDivElement>(null)
  const router = useRouter()
  const [isMobile, setIsMobile] = useState(false)

  const imageW = Math.max(project.imgW || MIN_IMAGE_SIZE, MIN_IMAGE_SIZE)
  const imageH = Math.max(project.imgH || MIN_IMAGE_SIZE, MIN_IMAGE_SIZE)

  const [viewport, setViewport] = useState<Size>({ w: 0, h: 0 })
  const [transform, setTransform] = useState<Transform>({ scale: 1, x: 0, y: 0, pitch: 0, bearing: 0 })
  const [ready, setReady] = useState(false)
  const [showHint, setShowHint] = useState(true)
  const [activePhase, setActivePhase] = useState('all')
  const [activeStatus, setActiveStatus] = useState('all')
  const [activeSize, setActiveSize] = useState('all')
  const [activeFacing, setActiveFacing] = useState('all')
  const [hoveredPlotId, setHoveredPlotId] = useState<string | null>(null)
  const [selectedPlot, setSelectedPlot] = useState<SitePlanPlot | null>(null)

  // Detect mobile on mount
  useEffect(() => {
    setIsMobile(window.innerWidth < 768)
    const handleResize = () => setIsMobile(window.innerWidth < 768)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  const [statusById, setStatusById] = useState<Record<string, PlotStatus>>(() => {
    const m: Record<string, PlotStatus> = {}
    for (const p of plots) m[p.id] = p.status
    return m
  })

  // Use smaller padding on mobile, add bottom padding for drawer
  const padding = isMobile ? 12 : VIEW_PADDING

  const fitScale = useMemo(() => {
    if (!viewport.w || !viewport.h) return 1
    return Math.min(
      (viewport.w - padding * 2) / imageW,
      (viewport.h - padding * 2) / imageH
    )
  }, [imageH, imageW, viewport.h, viewport.w, padding])

  const minScale = Math.max(fitScale * 0.85, 0.05)
  const defaultScale = fitScale
  const maxScale = Math.max(defaultScale * MAX_ZOOM_MULTIPLIER, defaultScale + 0.01)

  const clampTransform = useCallback((next: Transform): Transform => {
    if (!viewport.w || !viewport.h) return next

    const scale = Math.min(Math.max(next.scale, minScale), maxScale)
    const scaledW = imageW * scale
    const scaledH = imageH * scale

    let x = next.x
    let y = next.y

    if (scaledW <= viewport.w) {
      x = (viewport.w - scaledW) / 2
    } else {
      x = Math.min(0, Math.max(viewport.w - scaledW, x))
    }

    if (scaledH <= viewport.h) {
      y = (viewport.h - scaledH) / 2
    } else {
      y = Math.min(0, Math.max(viewport.h - scaledH, y))
    }

    return { ...next, scale, x, y }
  }, [imageH, imageW, maxScale, minScale, viewport.h, viewport.w])

  const resetView = useCallback(() => {
    setTransform(clampTransform({ scale: defaultScale, x: 0, y: 0, pitch: 30, bearing: 0 }))
  }, [clampTransform, defaultScale])

  useEffect(() => {
    const el = viewportRef.current
    if (!el) return

    const updateSize = () => {
      const rect = el.getBoundingClientRect()
      setViewport({ w: rect.width, h: rect.height })
    }

    updateSize()
    const observer = new ResizeObserver(updateSize)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!viewport.w || !viewport.h) return
    setTransform(clampTransform({ scale: defaultScale, x: 0, y: 0, pitch: 30, bearing: 0 }))
    setReady(true)
  }, [clampTransform, defaultScale, viewport.h, viewport.w])

  const plotItems = useMemo(() => {
    const phaseSet = new Set<string>()
    const sizeSet = new Set<string>()
    const facingSet = new Set<string>()

    const items = plots.flatMap((plot) => {
      const coords = normalizePolygon(plot.polygon_coordinates, imageW, imageH)
      if (!coords) return []

      const phase = plot.phase_name?.trim() || null
      const dim = dimensionKey(plot.width_ft, plot.depth_ft)
      if (phase) phaseSet.add(phase)
      if (dim) sizeSet.add(dim)
      if (plot.facing) facingSet.add(plot.facing)

      return [{
        plot,
        points: coords.map(([x, y]) => `${x},${y}`).join(' '),
        phase,
        dimension: dim,
      }]
    })

    return {
      items,
      phases: [...phaseSet].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
      sizes: [...sizeSet].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })),
      facings: [...facingSet],
    }
  }, [imageH, imageW, plots])

  const counts: StatusCounts = useMemo(() => {
    const c = { available: 0, booked: 0, blocked: 0, total: 0 }
    for (const p of plots) {
      const s = statusById[p.id] ?? p.status
      c[s]++
      c.total++
    }
    return c
  }, [plots, statusById])

  const plotById = useMemo(() => {
    const m = new Map<string, SitePlanPlot>()
    for (const p of plots) m.set(p.id, p)
    return m
  }, [plots])

  const selectedPlotWithStatus = selectedPlot
    ? { ...selectedPlot, status: statusById[selectedPlot.id] ?? selectedPlot.status }
    : null

  useEffect(() => {
    const supabase = createBrowserClient()
    const channel = supabase
      .channel(`siteplan-${project.id}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'plots', filter: `project_id=eq.${project.id}` },
        (payload) => {
          const row = payload.new as { id: string; status: PlotStatus }
          if (!row?.id) return
          setStatusById((prev) => (prev[row.id] === row.status ? prev : { ...prev, [row.id]: row.status }))
        }
      )
      .subscribe()

    return () => {
      channel.unsubscribe()
      supabase.removeChannel(channel)
    }
  }, [project.id])

  useEffect(() => {
    if (!showHint) return
    const t = setTimeout(() => setShowHint(false), 5000)
    return () => clearTimeout(t)
  }, [showHint])

  function handleWheel(e: React.WheelEvent<HTMLDivElement>) {
    e.preventDefault()
    e.stopPropagation()
    setShowHint(false)

    const rect = e.currentTarget.getBoundingClientRect()
    const cursor = { x: e.clientX - rect.left, y: e.clientY - rect.top }
    const zoomFactor = Math.exp(-e.deltaY * 0.0012)
    const nextScale = Math.min(Math.max(transform.scale * zoomFactor, minScale), maxScale)
    const imagePoint = {
      x: (cursor.x - transform.x) / transform.scale,
      y: (cursor.y - transform.y) / transform.scale,
    }

    setTransform(clampTransform({
      scale: nextScale,
      x: cursor.x - imagePoint.x * nextScale,
      y: cursor.y - imagePoint.y * nextScale,
      pitch: transform.pitch,
      bearing: transform.bearing,
    }))
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 && e.button !== 2) return
    setShowHint(false)
    e.currentTarget.setPointerCapture(e.pointerId)
    if (e.button === 2) {
      dragRef.current = {
        mode: 'angle',
        pointerId: e.pointerId,
        start: { x: e.clientX, y: e.clientY },
        pitch: transform.pitch,
        bearing: transform.bearing,
      }
    } else {
      dragRef.current = {
        mode: 'pan',
        pointerId: e.pointerId,
        start: { x: e.clientX, y: e.clientY },
        origin: { x: transform.x, y: transform.y },
      }
    }
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return

    if (drag.mode === 'angle') {
      const dx = e.clientX - drag.start.x
      const dy = e.clientY - drag.start.y
      setTransform((current) => ({
        ...current,
        pitch: Math.min(62, Math.max(0, drag.pitch - dy * 0.22)),
        bearing: drag.bearing + dx * 0.22,
      }))
      return
    }

    setTransform((current) => clampTransform({
      ...current,
      x: drag.origin.x + e.clientX - drag.start.x,
      y: drag.origin.y + e.clientY - drag.start.y,
    }))
  }

  function endDrag(e: React.PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (drag?.pointerId === e.pointerId) dragRef.current = null
  }

  function zoomBy(multiplier: number) {
    if (!viewport.w || !viewport.h) return
    const center = { x: viewport.w / 2, y: viewport.h / 2 }
    const nextScale = Math.min(Math.max(transform.scale * multiplier, minScale), maxScale)
    const imagePoint = {
      x: (center.x - transform.x) / transform.scale,
      y: (center.y - transform.y) / transform.scale,
    }
    setTransform(clampTransform({
      scale: nextScale,
      x: center.x - imagePoint.x * nextScale,
      y: center.y - imagePoint.y * nextScale,
      pitch: transform.pitch,
      bearing: transform.bearing,
    }))
  }

  function handleShare() {
    const url = typeof window !== 'undefined' ? window.location.href : ''
    if (navigator.share) { navigator.share({ title: `${project.name} - Site Plan`, url }).catch(() => {}) }
    else if (navigator.clipboard) { navigator.clipboard.writeText(url).catch(() => {}) }
  }

  function showTooltip(e: React.PointerEvent<SVGPolygonElement>, plot: SitePlanPlot) {
    setHoveredPlotId(plot.id)
    const tip = tooltipRef.current
    if (!tip || !viewportRef.current) return
    const dim = plot.width_ft && plot.depth_ft ? ` - ${plot.width_ft}x${plot.depth_ft}` : ''
    tip.innerHTML = `<b>Plot ${plot.plot_identifier}</b>${dim}`
    tip.style.opacity = '1'
    const rect = viewportRef.current.getBoundingClientRect()
    tip.style.left = `${e.clientX - rect.left}px`
    tip.style.top = `${e.clientY - rect.top - 14}px`
  }

  function hideTooltip() {
    setHoveredPlotId(null)
    if (tooltipRef.current) tooltipRef.current.style.opacity = '0'
  }

  return (
    <div className="flex flex-col h-full">
      <div
        style={{
          height: isMobile ? 56 : 68, flexShrink: 0, display: 'flex', alignItems: 'center',
          justifyContent: 'space-between', padding: isMobile ? '0 12px' : '0 24px',
          background: 'var(--paper)', borderBottom: '1px solid var(--n-100)', zIndex: 40,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 8 : 16, minWidth: 0, flex: 1 }}>
          <Link href={`/project/${project.slug}`} style={{ display: 'flex', alignItems: 'center', gap: 8, textDecoration: 'none', flexShrink: 0 }}>
            <Image src={logoDark} alt="Logo" height={isMobile ? 20 : 28} width={isMobile ? 50 : 70} style={{ height: isMobile ? 20 : 28, width: 'auto' }} unoptimized />
            {xsquaredLogo && !isMobile && (
              <Image src={xsquaredLogo} alt="" height={20} width={70} style={{ height: 20, width: 'auto', borderLeft: '1px solid var(--n-300)', paddingLeft: 8 }} unoptimized />
            )}
          </Link>
          {!isMobile && (
            <div style={{ borderLeft: '1px solid var(--n-200)', paddingLeft: 16, minWidth: 0 }}>
              <div style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 16, textTransform: 'uppercase', lineHeight: 1, color: 'var(--ink)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {project.name}
              </div>
              <div style={{ fontFamily: 'var(--font-body)', fontSize: 11, color: 'var(--n-500)', textTransform: 'uppercase', marginTop: 2 }}>
                Site Plan - Live availability
              </div>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 4 : 8 }}>
          <button onClick={handleShare} aria-label="Share" style={{ ...iconBtnStyle, width: isMobile ? 32 : 36, height: isMobile ? 32 : 36 }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4" /></svg>
          </button>
          {!isMobile && (
            <>
              <Link href={`/project/${project.slug}/documents`} style={ghostBtnStyle}>Documents</Link>
              <Link href={`/map?project=${project.slug}`} style={ghostBtnStyle}>Map view</Link>
            </>
          )}
          <Link href={`/book?project=${project.slug}`} style={{ ...primaryBtnStyle, padding: isMobile ? '8px 12px' : '9px 18px', fontSize: isMobile ? 12 : 13 }}>
            {isMobile ? 'Visit' : 'Schedule visit'}
          </Link>
        </div>
      </div>

      <div
        ref={viewportRef}
        className="flex-1 relative overflow-hidden"
        data-lenis-prevent
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={resetView}
        onContextMenu={(e) => e.preventDefault()}
        style={{
          background: SOFT_BG,
          touchAction: 'none',
          cursor: dragRef.current?.mode === 'angle' ? 'grabbing' : dragRef.current ? 'grabbing' : 'grab',
          perspective: 1400,
        }}
      >
        <div
          style={{
            position: 'absolute',
            width: imageW * transform.scale,
            height: imageH * transform.scale,
            transformOrigin: '0 0',
            transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
            transformStyle: 'preserve-3d',
          }}
        >
          <div
            style={{
              position: 'absolute',
              inset: 0,
              width: imageW,
              height: imageH,
              transformOrigin: '0 0',
              transform: `scale(${transform.scale})`,
              transformStyle: 'preserve-3d',
            }}
          >
            <div
              style={{
                position: 'absolute',
                inset: 0,
                width: imageW,
                height: imageH,
                transformOrigin: '50% 50%',
                transform: `rotateX(${transform.pitch}deg) rotateZ(${transform.bearing}deg)`,
                transformStyle: 'preserve-3d',
              }}
            >
              {project.imageUrl ? (
                <img
                  src={project.imageUrl}
                  alt={`${project.name} site plan`}
                  draggable={false}
                  style={{ position: 'absolute', inset: 0, width: imageW, height: imageH, userSelect: 'none', pointerEvents: 'none' }}
                />
              ) : (
                <div style={{ position: 'absolute', inset: 0, background: 'var(--surface)', border: '1px solid var(--n-200)' }} />
              )}

              <svg
                width={imageW}
                height={imageH}
                viewBox={`0 0 ${imageW} ${imageH}`}
                style={{ position: 'absolute', inset: 0, overflow: 'visible' }}
              >
                {plotItems.items.map(({ plot, points, phase, dimension }) => {
                  const status = statusById[plot.id] ?? plot.status
                  const matches =
                    (activePhase === 'all' || phase === activePhase) &&
                    (activeStatus === 'all' || status === activeStatus) &&
                    (activeSize === 'all' || dimension === activeSize) &&
                    (activeFacing === 'all' || plot.facing === activeFacing)
                  const hovered = hoveredPlotId === plot.id
                  const fill = STATUS_COLOR[status] ?? STATUS_COLOR.blocked

                  return (
                    <polygon
                      key={plot.id}
                      points={points}
                      fill={fill}
                      fillOpacity={matches ? (hovered ? 0.64 : 0.42) : 0.05}
                      stroke={fill}
                      strokeOpacity={matches ? 0.95 : 0.14}
                      strokeWidth={Math.max(1.5 / transform.scale, 0.8)}
                      vectorEffect="non-scaling-stroke"
                      style={{ cursor: 'pointer', transition: 'fill-opacity .12s, stroke-opacity .12s' }}
                      onPointerDown={(e) => e.stopPropagation()}
                      onPointerMove={(e) => showTooltip(e, plot)}
                      onPointerLeave={hideTooltip}
                      onClick={(e) => {
                        e.stopPropagation()
                        setSelectedPlot(plot)
                      }}
                    />
                  )
                })}
              </svg>
            </div>
          </div>
        </div>

        <div
          ref={tooltipRef}
          style={{
            position: 'absolute', transform: 'translate(-50%, -100%)', pointerEvents: 'none',
            background: 'var(--ink)', color: 'var(--paper)', padding: '5px 9px', borderRadius: 6,
            fontFamily: 'var(--font-body)', fontSize: 12, whiteSpace: 'nowrap', opacity: 0,
            transition: 'opacity .1s', zIndex: 20, boxShadow: 'var(--shadow-md)',
          }}
        />

        {ready && (
          <FilterBar
            phases={plotItems.phases}
            sizes={plotItems.sizes}
            facings={plotItems.facings}
            activePhase={activePhase}
            activeStatus={activeStatus}
            activeSize={activeSize}
            activeFacing={activeFacing}
            onPhaseChange={setActivePhase}
            onStatusChange={setActiveStatus}
            onSizeChange={setActiveSize}
            onFacingChange={setActiveFacing}
            counts={counts}
          />
        )}

        <div style={{ position: 'absolute', right: 16, bottom: 16, zIndex: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button onClick={() => zoomBy(1.2)} aria-label="Zoom in" style={viewerControlStyle}>+</button>
          <button onClick={() => zoomBy(1 / 1.2)} aria-label="Zoom out" style={viewerControlStyle}>-</button>
          <button onClick={resetView} aria-label="Reset view" style={viewerControlStyle}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 3v6h6" /></svg>
          </button>
        </div>

        {showHint && ready && (
          <div
            style={{
              position: 'absolute', left: '50%', bottom: 18, transform: 'translateX(-50%)', zIndex: 15,
              display: 'flex', alignItems: 'center', gap: 8, padding: '7px 14px',
              background: 'rgba(22,19,15,0.82)', color: 'var(--paper)', borderRadius: 999,
              fontFamily: 'var(--font-body)', fontSize: 12, pointerEvents: 'none',
              boxShadow: 'var(--shadow-md)',
            }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M5 9l-3 3 3 3" /><path d="M9 5l3-3 3 3" /><path d="M15 19l-3 3-3-3" /><path d="M19 9l3 3-3 3" /><path d="M2 12h20" /><path d="M12 2v20" /></svg>
            Left-drag to pan - right-drag to tilt/rotate - scroll to zoom
          </div>
        )}

        {selectedPlotWithStatus && (
          <PlotPopup
            plot={selectedPlotWithStatus}
            projectName={project.name}
            projectSlug={project.slug}
            onClose={() => setSelectedPlot(null)}
            onBook={() => router.push(`/book?project=${project.slug}`)}
          />
        )}
      </div>
    </div>
  )
}

function normalizePolygon(coords: [number, number][] | null, imageW: number, imageH: number): [number, number][] | null {
  if (!Array.isArray(coords) || coords.length < 3) return null

  const normalized: [number, number][] = []
  for (const coord of coords) {
    if (!Array.isArray(coord) || coord.length < 2) return null
    const x = Number(coord[0])
    // DB stores lat from Leaflet CRS.Simple where lat=0 is image bottom and
    // lat=imageH is image top. SVG y-axis runs top-to-bottom, so we flip.
    const y = Number(coord[1])
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    normalized.push([
      Math.min(Math.max(x, 0), imageW),
      Math.min(Math.max(imageH - y, 0), imageH),
    ])
  }

  return normalized
}

const iconBtnStyle: React.CSSProperties = {
  width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center',
  borderRadius: 8, border: '1px solid var(--n-200)', background: 'var(--surface)',
  color: 'var(--ink)', cursor: 'pointer',
}

const ghostBtnStyle: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', padding: '9px 16px', borderRadius: 8,
  border: '1px solid var(--n-200)', background: 'var(--surface)', color: 'var(--ink)',
  fontFamily: 'var(--font-body)', fontSize: 13, fontWeight: 500, textDecoration: 'none', whiteSpace: 'nowrap',
}

const primaryBtnStyle: React.CSSProperties = {
  display: 'inline-flex', alignItems: 'center', padding: '9px 18px', borderRadius: 8,
  border: 'none', background: 'var(--forest-deep)', color: '#fff',
  fontFamily: 'var(--font-body)', fontSize: 13, fontWeight: 500, textDecoration: 'none', whiteSpace: 'nowrap',
}

const viewerControlStyle: React.CSSProperties = {
  width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center',
  borderRadius: 8, border: '1px solid var(--n-200)', background: 'rgba(246,243,237,0.94)',
  color: 'var(--ink)', cursor: 'pointer', boxShadow: 'var(--shadow-md)',
  fontFamily: 'var(--font-body)', fontSize: 18, fontWeight: 600,
}
