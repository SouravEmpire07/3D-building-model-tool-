'use client'

import { memo } from 'react'
import type { PlotStatus, SiteDimension } from '@/components/site-plan/types'

// Locked status colors (mirror FilterBar / CLAUDE.md) so the rendered shape
// reads the same colour it had as a polygon on the site plan.
const STATUS_STROKE: Record<PlotStatus, string> = {
  available: '#22c55e',
  booked: '#ef4444',
  sold: '#7f1d1d',
  blocked: '#9ca3af',
  negotiation: '#f59e0b',
}

interface Props {
  coordinates: [number, number][] | null
  dimension: SiteDimension | null
  status: PlotStatus
}

// Compass directions in SVG/screen space (y grows downward → north = up).
const DIM_META: { key: keyof SiteDimension; label: string; full: string; dir: [number, number] }[] = [
  { key: 'north_ft', label: 'N', full: 'North', dir: [0, -1] },
  { key: 'east_ft', label: 'E', full: 'East', dir: [1, 0] },
  { key: 'south_ft', label: 'S', full: 'South', dir: [0, 1] },
  { key: 'west_ft', label: 'W', full: 'West', dir: [-1, 0] },
]

function formatFt(v: number): string {
  // Whole feet only — decimals add noise on the diagram labels.
  return `${Math.round(v)}`
}

/**
 * Renders a plot's true polygon shape as a clean, brand-styled blueprint with the
 * surveyed side dimensions (North/South/East/West) written on the matching edges.
 *
 * Coordinate system (see CLAUDE.md): DB stores [[x, y], ...] where x = pixels from
 * the image left and y is a Leaflet CRS.Simple lat with y=0 at the IMAGE BOTTOM.
 * SVG y runs top-down, so we flip (y_svg = maxY - y) — which, after re-basing the
 * bounding box to the origin, also makes the image top render as "north up".
 */
function PlotShape({ coordinates, dimension, status }: Props) {
  if (!Array.isArray(coordinates) || coordinates.length < 3) return null

  const raw = coordinates
    .map(([x, y]) => [Number(x), Number(y)] as [number, number])
    .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y))
  if (raw.length < 3) return null

  const maxY = Math.max(...raw.map((p) => p[1]))
  const minX = Math.min(...raw.map((p) => p[0]))
  // Flip Y (north up) and re-base to origin.
  const flipped = raw.map(([x, y]) => [x - minX, maxY - y] as [number, number])

  const shapeW = Math.max(...flipped.map((p) => p[0])) || 1
  const shapeH = Math.max(...flipped.map((p) => p[1])) || 1

  // Scale the longer side to a fixed target, then pad for the outside labels.
  const TARGET = 300
  const scale = TARGET / Math.max(shapeW, shapeH)
  const PAD = 76
  const innerW = shapeW * scale
  const innerH = shapeH * scale
  const vbW = innerW + PAD * 2
  const vbH = innerH + PAD * 2

  const pts = flipped.map(([x, y]) => [PAD + x * scale, PAD + y * scale] as [number, number])

  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length

  // Per-edge midpoint + outward normal (midpoint relative to centroid).
  const edges = pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length]
    const mid: [number, number] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
    const nx = mid[0] - cx
    const ny = mid[1] - cy
    const len = Math.hypot(nx, ny) || 1
    return { i, mid, normal: [nx / len, ny / len] as [number, number] }
  })

  // Greedily match each surveyed dimension to the edge whose outward normal best
  // points in that compass direction (each edge used at most once).
  const present = DIM_META.filter((d) => dimension?.[d.key] != null)
  const combos: { dimIdx: number; edgeIdx: number; dot: number }[] = []
  present.forEach((d, di) => {
    edges.forEach((e) => {
      combos.push({ dimIdx: di, edgeIdx: e.i, dot: d.dir[0] * e.normal[0] + d.dir[1] * e.normal[1] })
    })
  })
  combos.sort((a, b) => b.dot - a.dot)
  const dimToEdge = new Map<number, number>()
  const usedEdges = new Set<number>()
  for (const c of combos) {
    if (dimToEdge.has(c.dimIdx) || usedEdges.has(c.edgeIdx)) continue
    dimToEdge.set(c.dimIdx, c.edgeIdx)
    usedEdges.add(c.edgeIdx)
  }

  const labels = present
    .map((d, di) => {
      const edgeIdx = dimToEdge.get(di)
      if (edgeIdx == null) return null
      const e = edges[edgeIdx]
      const OFF = 34
      return {
        full: d.full,
        text: `${formatFt(Number(dimension![d.key]))} ft`,
        x: e.mid[0] + e.normal[0] * OFF,
        y: e.mid[1] + e.normal[1] * OFF,
        anchorX: e.mid[0],
        anchorY: e.mid[1],
      }
    })
    .filter((l): l is NonNullable<typeof l> => l != null)

  const stroke = STATUS_STROKE[status] ?? STATUS_STROKE.blocked
  const pointsStr = pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')

  return (
    <svg
      viewBox={`0 0 ${vbW.toFixed(1)} ${vbH.toFixed(1)}`}
      width="100%"
      style={{ display: 'block', maxHeight: 460 }}
      role="img"
      aria-label="Plot shape with side dimensions"
    >
      <defs>
        <linearGradient id="plotshape-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity={0.22} />
          <stop offset="100%" stopColor={stroke} stopOpacity={0.07} />
        </linearGradient>
        <pattern id="plotshape-grid" width="22" height="22" patternUnits="userSpaceOnUse">
          <circle cx="1.1" cy="1.1" r="1.1" fill="var(--n-300)" fillOpacity={0.45} />
        </pattern>
      </defs>

      {/* Blueprint dot-grid backdrop */}
      <rect x="0" y="0" width={vbW} height={vbH} fill="url(#plotshape-grid)" />

      {/* Leader lines from each labelled edge midpoint to its label */}
      {labels.map((l, i) => (
        <line
          key={`lead-${i}`}
          x1={l.anchorX}
          y1={l.anchorY}
          x2={l.x}
          y2={l.y}
          stroke="var(--n-300)"
          strokeWidth={1}
          strokeDasharray="3 3"
        />
      ))}

      {/* The plot polygon */}
      <polygon
        points={pointsStr}
        fill="url(#plotshape-fill)"
        stroke={stroke}
        strokeWidth={2.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />

      {/* Vertices */}
      {pts.map((p, i) => (
        <circle key={`v-${i}`} cx={p[0]} cy={p[1]} r={3.4} fill="var(--surface)" stroke={stroke} strokeWidth={2} />
      ))}

      {/* Dimension labels (paint-order stroke = white halo for legibility) */}
      {labels.map((l, i) => (
        <g key={`lbl-${i}`} style={{ paintOrder: 'stroke' }} stroke="var(--surface)" strokeWidth={4} strokeLinejoin="round">
          <text
            x={l.x}
            y={l.y - 4}
            textAnchor="middle"
            fontSize={10}
            fontWeight={700}
            letterSpacing="0.14em"
            fill="var(--n-400)"
            style={{ fontFamily: 'var(--font-body)', textTransform: 'uppercase' }}
          >
            {l.full}
          </text>
          <text
            x={l.x}
            y={l.y + 11}
            textAnchor="middle"
            fontSize={14}
            fontWeight={700}
            fill="var(--ink)"
            style={{ fontFamily: 'var(--font-body)' }}
          >
            {l.text}
          </text>
        </g>
      ))}

      {/* Compass — N up */}
      <g transform={`translate(${(vbW - 30).toFixed(1)}, 30)`}>
        <circle r={19} fill="var(--surface)" stroke="var(--n-200)" strokeWidth={1} />
        <path d="M0,-11 L4.5,3 L0,0.5 L-4.5,3 Z" fill={stroke} />
        <text
          x="0"
          y="15"
          textAnchor="middle"
          fontSize={8}
          fontWeight={700}
          letterSpacing="0.1em"
          fill="var(--n-500)"
          style={{ fontFamily: 'var(--font-body)' }}
        >
          N
        </text>
      </g>
    </svg>
  )
}

export default memo(PlotShape)
