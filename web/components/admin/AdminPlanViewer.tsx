'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import FilterBar, {
  STATUS_COLOR,
  STATUS_LABEL,
  areaBucketKey,
  sortAreaBuckets,
  priceScale,
  type StatusCounts,
} from '@/components/site-plan/FilterBar'
import { normalizePolygon, polygonCentroid, roundedPolygonPath } from '@/components/site-plan/geometry'
import { dimensionKey, type SitePlanPlot } from '@/components/site-plan/types'
import { UNASSIGNED_FILL } from '@/lib/landlords'
import type { Tables } from '@/types/database'

type Landlord = Tables<'landlords'>

// Internal admin twin of the public SitePlanViewer: same coordinate space,
// polygon rounding and filters, but polygons are COLOURED BY OWNERSHIP
// (landlord) — striped when a plot has multiple landlords — and the plot
// status is written as text on the polygon. Utility tool: flat view (no
// tilt/intro animation), performance over aesthetics.

interface Props {
  projectId: string
  imageUrl: string
  imgW: number
  imgH: number
  plots: SitePlanPlot[]
  /** plot_id -> landlord ids (multi-owner supported) */
  ownersByPlot: Record<string, string[]>
  landlords: Landlord[]
}

type Point = { x: number; y: number }
type Transform = { scale: number; x: number; y: number }

const PLOT_CORNER_RADIUS = 13
const FIT_PADDING = 40
const STRIPE_W = 12

export default function AdminPlanViewer({
  projectId,
  imageUrl,
  imgW,
  imgH,
  plots,
  ownersByPlot,
  landlords,
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{ pointerId: number; start: Point; origin: Point } | null>(null)
  const pointersRef = useRef<Map<number, Point>>(new Map())
  const pinchRef = useRef<{ startDist: number; startMid: Point; origin: Transform } | null>(null)
  const tapRef = useRef<{ x: number; y: number; moved: boolean } | null>(null)

  // Same trick as the public viewer: trust the image's NATURAL dimensions over
  // the stored ones so a replaced file never renders stretched.
  const [naturalDims, setNaturalDims] = useState<{ w: number; h: number } | null>(null)
  const imageW = Math.max(naturalDims?.w || imgW || 1, 1)
  const imageH = Math.max(naturalDims?.h || imgH || 1, 1)

  const [viewport, setViewport] = useState<{ w: number; h: number }>({ w: 0, h: 0 })
  const [transform, setTransform] = useState<Transform>({ scale: 1, x: 0, y: 0 })
  const fittedDimsRef = useRef('')

  const [hoveredId, setHoveredId] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const [activePhase, setActivePhase] = useState('all')
  const [activeStatus, setActiveStatus] = useState('all')
  const [activeSize, setActiveSize] = useState('all')
  const [activeArea, setActiveArea] = useState('all')
  const [activeFacing, setActiveFacing] = useState('all')
  const [priceRange, setPriceRange] = useState<[number, number]>([0, Infinity])
  // 'all' | 'none' (unassigned) | landlord id
  const [activeLandlord, setActiveLandlord] = useState('all')

  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const measure = () => setViewport({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const fitScale = useMemo(() => {
    if (!viewport.w || !viewport.h) return 1
    return Math.min(
      (viewport.w - FIT_PADDING * 2) / imageW,
      (viewport.h - FIT_PADDING * 2) / imageH,
    )
  }, [imageW, imageH, viewport.w, viewport.h])

  const minScale = fitScale
  const maxScale = Math.max(fitScale * 8, fitScale + 0.01)

  const clampTransform = useCallback(
    (t: Transform): Transform => {
      const scale = Math.min(Math.max(t.scale, minScale), maxScale)
      const w = imageW * scale
      const h = imageH * scale
      let x = t.x
      let y = t.y
      if (w <= viewport.w) x = (viewport.w - w) / 2
      else x = Math.min(0, Math.max(viewport.w - w, x))
      if (h <= viewport.h) y = (viewport.h - h) / 2
      else y = Math.min(0, Math.max(viewport.h - h, y))
      return { scale, x, y }
    },
    [imageW, imageH, minScale, maxScale, viewport.w, viewport.h],
  )

  // Centre at fit once the viewport is measured — and again if the image's
  // natural dimensions arrive different from the stored ones.
  useEffect(() => {
    if (!viewport.w || !viewport.h) return
    const key = `${imageW}x${imageH}`
    if (fittedDimsRef.current === key) return
    fittedDimsRef.current = key
    setTransform(clampTransform({ scale: fitScale, x: 0, y: 0 }))
  }, [clampTransform, fitScale, imageW, imageH, viewport.w, viewport.h])

  // Wheel zoom toward the cursor (manual listener — needs preventDefault).
  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const cx = e.clientX - rect.left
      const cy = e.clientY - rect.top
      setTransform((t) => {
        const scale = Math.min(Math.max(t.scale * Math.exp(-e.deltaY * 0.0016), minScale), maxScale)
        const k = scale / t.scale
        return clampTransform({ scale, x: cx - (cx - t.x) * k, y: cy - (cy - t.y) * k })
      })
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [clampTransform, minScale, maxScale])

  const zoomBy = useCallback(
    (factor: number) => {
      setTransform((t) => {
        const scale = Math.min(Math.max(t.scale * factor, minScale), maxScale)
        const k = scale / t.scale
        const cx = viewport.w / 2
        const cy = viewport.h / 2
        return clampTransform({ scale, x: cx - (cx - t.x) * k, y: cy - (cy - t.y) * k })
      })
    },
    [clampTransform, minScale, maxScale, viewport.w, viewport.h],
  )

  function handlePointerDown(e: React.PointerEvent) {
    const el = rootRef.current
    if (!el) return
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    el.setPointerCapture(e.pointerId)

    if (pointersRef.current.size === 2) {
      const [a, b] = [...pointersRef.current.values()]
      pinchRef.current = {
        startDist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        startMid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        origin: transform,
      }
      dragRef.current = null
      tapRef.current = null
      return
    }

    dragRef.current = {
      pointerId: e.pointerId,
      start: { x: e.clientX, y: e.clientY },
      origin: { x: transform.x, y: transform.y },
    }
    tapRef.current = { x: e.clientX, y: e.clientY, moved: false }
  }

  function handlePointerMove(e: React.PointerEvent) {
    if (!pointersRef.current.has(e.pointerId)) return
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY })

    const pinch = pinchRef.current
    if (pinch && pointersRef.current.size >= 2) {
      const el = rootRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      const [a, b] = [...pointersRef.current.values()]
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
      const scale = Math.min(Math.max(pinch.origin.scale * (dist / pinch.startDist), minScale), maxScale)
      const k = scale / pinch.origin.scale
      const ox = pinch.startMid.x - rect.left
      const oy = pinch.startMid.y - rect.top
      setTransform(
        clampTransform({
          scale,
          x: ox - (ox - pinch.origin.x) * k + (mid.x - pinch.startMid.x),
          y: oy - (oy - pinch.origin.y) * k + (mid.y - pinch.startMid.y),
        }),
      )
      return
    }

    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    const dx = e.clientX - drag.start.x
    const dy = e.clientY - drag.start.y
    if (tapRef.current && Math.hypot(dx, dy) > 5) tapRef.current.moved = true
    setTransform((t) => clampTransform({ scale: t.scale, x: drag.origin.x + dx, y: drag.origin.y + dy }))
  }

  function handlePointerUp(e: React.PointerEvent) {
    pointersRef.current.delete(e.pointerId)
    if (pointersRef.current.size < 2) pinchRef.current = null

    const tap = tapRef.current
    if (tap && !tap.moved && dragRef.current?.pointerId === e.pointerId) {
      // Flat plane → the browser's own hit-test is exact.
      const hit = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest?.('[data-plot-id]')
        ?.getAttribute('data-plot-id')
      setSelectedId(hit ?? null)
    }
    if (dragRef.current?.pointerId === e.pointerId) dragRef.current = null
    tapRef.current = null
  }

  const landlordById = useMemo(() => {
    const m: Record<string, Landlord> = {}
    for (const l of landlords) m[l.id] = l
    return m
  }, [landlords])

  const {
    shapes,
    phases,
    sizes,
    areaBuckets,
    facings,
    maxPrice,
    counts,
    stripeCombos,
  } = useMemo(() => {
    const phaseSet = new Set<string>()
    const sizeSet = new Set<string>()
    const areaBucketSet = new Set<string>()
    const facingSet = new Set<string>()
    let maxPrice = 0
    const counts: StatusCounts = { available: 0, booked: 0, sold: 0, blocked: 0, negotiation: 0, total: 0 }
    // Unique multi-owner colour combos → one striped <pattern> each.
    const stripeCombos = new Map<string, string[]>()

    const shapes = plots.flatMap((plot) => {
      const coords = normalizePolygon(plot.polygon_coordinates, imageW, imageH)
      if (!coords) return []

      counts.total++
      counts[plot.status]++

      const phase = plot.phase_name?.trim() || null
      const dim = dimensionKey(plot.width_ft, plot.depth_ft)
      const areaBucket = areaBucketKey(plot.area_sqft)
      if (phase) phaseSet.add(phase)
      if (dim) sizeSet.add(dim)
      if (areaBucket) areaBucketSet.add(areaBucket)
      if (plot.facing) facingSet.add(plot.facing)
      if (plot.total_price != null) maxPrice = Math.max(maxPrice, plot.total_price)

      const owners = ownersByPlot[plot.id] ?? []
      const ownerColors = owners
        .map((id) => landlordById[id]?.color)
        .filter((c): c is string => !!c)

      let fill: string
      let comboKey: string | null = null
      if (ownerColors.length === 0) fill = UNASSIGNED_FILL
      else if (ownerColors.length === 1) fill = ownerColors[0]
      else {
        comboKey = [...ownerColors].sort().join('+')
        stripeCombos.set(comboKey, [...ownerColors].sort())
        fill = '' // resolved to the pattern url at render time
      }

      const [cx, cy] = polygonCentroid(coords)
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
      for (const [x, y] of coords) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
      const minSide = Math.min(maxX - minX, maxY - minY)
      const idSize = Math.min(Math.max(minSide * 0.24, 10), 30)
      const statusSize = Math.min(Math.max(minSide * 0.17, 8), 21)

      return [{
        plot,
        path: roundedPolygonPath(coords, PLOT_CORNER_RADIUS),
        cx,
        cy,
        idSize,
        statusSize,
        phase,
        dimension: dim,
        areaBucket,
        owners,
        fill,
        comboKey,
      }]
    })

    return {
      shapes,
      phases: [...phaseSet].sort(),
      sizes: [...sizeSet].sort(),
      areaBuckets: sortAreaBuckets([...areaBucketSet]),
      facings: [...facingSet],
      maxPrice,
      counts,
      stripeCombos,
    }
  }, [plots, imageW, imageH, ownersByPlot, landlordById])

  const comboIndex = useMemo(() => {
    const m = new Map<string, number>()
    let i = 0
    for (const key of stripeCombos.keys()) m.set(key, i++)
    return m
  }, [stripeCombos])

  const { ceil: priceCeil, step: priceStep } = priceScale(maxPrice)

  const isVisible = useCallback(
    (s: (typeof shapes)[number]) => {
      if (activePhase !== 'all' && s.phase !== activePhase) return false
      if (activeStatus !== 'all' && s.plot.status !== activeStatus) return false
      if (activeSize !== 'all' && s.dimension !== activeSize) return false
      if (activeArea !== 'all' && s.areaBucket !== activeArea) return false
      if (activeFacing !== 'all' && s.plot.facing !== activeFacing) return false
      if (priceCeil > 0 && (priceRange[0] > 0 || priceRange[1] < priceCeil)) {
        const price = s.plot.total_price
        if (price == null) return false
        const hi = Number.isFinite(priceRange[1]) ? priceRange[1] : priceCeil
        if (price < priceRange[0] || price > hi) return false
      }
      if (activeLandlord === 'none') return s.owners.length === 0
      if (activeLandlord !== 'all') return s.owners.includes(activeLandlord)
      return true
    },
    [activePhase, activeStatus, activeSize, activeArea, activeFacing, priceRange, priceCeil, activeLandlord],
  )

  const landlordCounts = useMemo(() => {
    const m: Record<string, number> = {}
    let unassigned = 0
    for (const s of shapes) {
      if (s.owners.length === 0) unassigned++
      for (const id of s.owners) m[id] = (m[id] ?? 0) + 1
    }
    return { byId: m, unassigned }
  }, [shapes])

  const selectedShape = selectedId ? shapes.find((s) => s.plot.id === selectedId) ?? null : null

  return (
    <div
      ref={rootRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      className="relative w-full h-full overflow-hidden rounded-lg border border-gray-200 bg-gray-100 select-none"
      style={{ touchAction: 'none' }}
    >
      {/* Plan + polygons */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: imageW,
          height: imageH,
          transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
          transformOrigin: '0 0',
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageUrl}
          alt="Site plan"
          draggable={false}
          onLoad={(e) => {
            const el = e.currentTarget
            if (el.naturalWidth && el.naturalHeight) {
              setNaturalDims({ w: el.naturalWidth, h: el.naturalHeight })
            }
          }}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
        />
        <svg
          viewBox={`0 0 ${imageW} ${imageH}`}
          width={imageW}
          height={imageH}
          style={{ position: 'absolute', inset: 0, overflow: 'visible' }}
        >
          <defs>
            {[...stripeCombos.entries()].map(([key, colors]) => (
              <pattern
                key={key}
                id={`own-${comboIndex.get(key)}`}
                patternUnits="userSpaceOnUse"
                width={colors.length * STRIPE_W}
                height={STRIPE_W}
                patternTransform="rotate(45)"
              >
                {colors.map((c, j) => (
                  <rect key={j} x={j * STRIPE_W} y={0} width={STRIPE_W} height={STRIPE_W} fill={c} />
                ))}
              </pattern>
            ))}
          </defs>

          {shapes.map((s) => {
            const visible = isVisible(s)
            const fill = s.comboKey != null ? `url(#own-${comboIndex.get(s.comboKey)})` : s.fill
            return (
              <path
                key={s.plot.id}
                d={s.path}
                data-plot-id={s.plot.id}
                fill={fill}
                fillOpacity={visible ? 0.62 : 0.07}
                stroke={visible ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.25)'}
                strokeWidth={1.5}
                strokeLinejoin="round"
                onPointerEnter={() => setHoveredId(s.plot.id)}
                onPointerLeave={() => setHoveredId((h) => (h === s.plot.id ? null : h))}
                style={{ cursor: visible ? 'pointer' : 'default' }}
              />
            )
          })}

          {/* Highlight outline above every fill */}
          {shapes
            .filter((s) => s.plot.id === hoveredId || s.plot.id === selectedId)
            .map((s) => (
              <path
                key={`hl-${s.plot.id}`}
                d={s.path}
                fill="none"
                stroke={s.plot.id === selectedId ? '#16130F' : 'rgba(22,19,15,0.7)'}
                strokeWidth={s.plot.id === selectedId ? 3 : 2}
                strokeLinejoin="round"
                style={{ pointerEvents: 'none' }}
              />
            ))}

          {/* Identifier + status-in-words labels */}
          {shapes.filter(isVisible).map((s) => (
            <g key={`lbl-${s.plot.id}`} style={{ pointerEvents: 'none' }}>
              <text
                x={s.cx}
                y={s.cy - s.statusSize * 0.45}
                textAnchor="middle"
                fontSize={s.idSize}
                fontWeight={700}
                fill="#fff"
                stroke="rgba(22,19,15,0.6)"
                strokeWidth={s.idSize / 8}
                paintOrder="stroke"
                style={{ fontFamily: 'var(--font-body)' }}
              >
                {s.plot.plot_identifier}
              </text>
              <text
                x={s.cx}
                y={s.cy + s.statusSize * 0.85}
                textAnchor="middle"
                fontSize={s.statusSize}
                fontWeight={600}
                fill="#fff"
                stroke="rgba(22,19,15,0.55)"
                strokeWidth={s.statusSize / 8}
                paintOrder="stroke"
                style={{ fontFamily: 'var(--font-body)', letterSpacing: '0.04em' }}
              >
                {STATUS_LABEL[s.plot.status]}
              </text>
            </g>
          ))}
        </svg>
      </div>

      {/* Filters + status legend (shared with the public viewer) */}
      <FilterBar
        phases={phases}
        sizes={sizes}
        areas={areaBuckets}
        facings={facings}
        activePhase={activePhase}
        activeStatus={activeStatus}
        activeSize={activeSize}
        activeArea={activeArea}
        activeFacing={activeFacing}
        priceCeil={priceCeil}
        priceStep={priceStep}
        priceRange={priceRange}
        onPhaseChange={setActivePhase}
        onStatusChange={setActiveStatus}
        onSizeChange={setActiveSize}
        onAreaChange={setActiveArea}
        onFacingChange={setActiveFacing}
        onPriceRangeChange={setPriceRange}
        counts={counts}
      />

      {/* Ownership legend / filter */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-3 left-3 z-10 max-w-[70%] flex flex-wrap items-center gap-1.5 px-3 py-2 bg-white/95 border border-gray-200 rounded-lg shadow-md"
      >
        <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mr-1">
          Owners
        </span>
        <LegendChip
          label="All"
          count={counts.total}
          active={activeLandlord === 'all'}
          onClick={() => setActiveLandlord('all')}
        />
        {landlords.map((l) => (
          <LegendChip
            key={l.id}
            label={l.name}
            color={l.color}
            count={landlordCounts.byId[l.id] ?? 0}
            active={activeLandlord === l.id}
            onClick={() => setActiveLandlord((v) => (v === l.id ? 'all' : l.id))}
          />
        ))}
        <LegendChip
          label="Unassigned"
          color={UNASSIGNED_FILL}
          count={landlordCounts.unassigned}
          active={activeLandlord === 'none'}
          onClick={() => setActiveLandlord((v) => (v === 'none' ? 'all' : 'none'))}
        />
      </div>

      {/* Zoom controls */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-3 right-3 z-10 flex flex-col gap-1"
      >
        <ZoomButton label="Zoom in" onClick={() => zoomBy(1.4)}>+</ZoomButton>
        <ZoomButton label="Zoom out" onClick={() => zoomBy(1 / 1.4)}>−</ZoomButton>
        <ZoomButton
          label="Reset view"
          onClick={() => setTransform(clampTransform({ scale: fitScale, x: 0, y: 0 }))}
        >
          ⤢
        </ZoomButton>
      </div>

      {/* Selected plot card */}
      {selectedShape && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute top-16 right-3 z-10 w-64 bg-white border border-gray-200 rounded-lg shadow-lg p-4"
        >
          <div className="flex items-start justify-between mb-2">
            <div>
              <p className="text-sm font-semibold text-gray-900">
                Plot {selectedShape.plot.plot_identifier}
              </p>
              {selectedShape.phase && (
                <p className="text-xs text-gray-400">{selectedShape.phase}</p>
              )}
            </div>
            <button
              onClick={() => setSelectedId(null)}
              aria-label="Close"
              className="text-gray-400 hover:text-gray-700 text-sm"
            >
              ✕
            </button>
          </div>

          <span
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium text-white mb-3"
            style={{ background: STATUS_COLOR[selectedShape.plot.status] }}
          >
            {STATUS_LABEL[selectedShape.plot.status]}
          </span>

          <dl className="space-y-1 text-xs text-gray-600 mb-3">
            {selectedShape.plot.area_sqft != null && (
              <div className="flex justify-between">
                <dt className="text-gray-400">Area</dt>
                <dd>{Math.round(Number(selectedShape.plot.area_sqft)).toLocaleString('en-IN')} sqft</dd>
              </div>
            )}
            {selectedShape.dimension && (
              <div className="flex justify-between">
                <dt className="text-gray-400">Size</dt>
                <dd>{selectedShape.dimension.replace('x', ' × ')} ft</dd>
              </div>
            )}
            {selectedShape.plot.facing && (
              <div className="flex justify-between">
                <dt className="text-gray-400">Facing</dt>
                <dd>{selectedShape.plot.facing}</dd>
              </div>
            )}
            {selectedShape.plot.total_price != null && (
              <div className="flex justify-between">
                <dt className="text-gray-400">Price</dt>
                <dd>₹ {Number(selectedShape.plot.total_price).toLocaleString('en-IN', { maximumFractionDigits: 0 })}</dd>
              </div>
            )}
          </dl>

          <div className="mb-3">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400 mb-1">
              Owners
            </p>
            {selectedShape.owners.length === 0 ? (
              <p className="text-xs text-gray-400">No landlord assigned.</p>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {selectedShape.owners.map((id) => {
                  const l = landlordById[id]
                  if (!l) return null
                  return (
                    <span
                      key={id}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-gray-200 text-xs text-gray-700"
                    >
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: l.color }} />
                      {l.name}
                    </span>
                  )
                })}
              </div>
            )}
          </div>

          <Link
            href={`/admin/projects/${projectId}/plots/${selectedShape.plot.id}`}
            className="block text-center px-3 py-1.5 text-xs font-medium text-white bg-gray-900 rounded-md hover:bg-gray-800 transition-colors"
          >
            Edit plot →
          </Link>
        </div>
      )}
    </div>
  )
}

function LegendChip({
  label,
  color,
  count,
  active,
  onClick,
}: {
  label: string
  color?: string
  count: number
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-full border text-xs transition-colors ${
        active
          ? 'border-gray-900 bg-gray-900 text-white'
          : 'border-gray-200 bg-white text-gray-700 hover:border-gray-400'
      }`}
    >
      {color && <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: color }} />}
      {label}
      <b>{count}</b>
    </button>
  )
}

function ZoomButton({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className="w-9 h-9 flex items-center justify-center bg-white border border-gray-200 rounded-md shadow-md text-gray-700 text-lg leading-none hover:bg-gray-50 transition-colors"
    >
      {children}
    </button>
  )
}
