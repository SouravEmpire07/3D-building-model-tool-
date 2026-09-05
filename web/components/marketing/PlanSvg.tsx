import type { CSSProperties } from 'react'
import {
  PARCELS, PARK, ROADS, PLAN_W, PLAN_H, STATUS_COLOR,
  type PlanStatus,
} from './plan-data'

/**
 * The survey drawing itself, in either ink-on-pine (hero) or ink-on-paper
 * (demo) rendering. Pure SVG — no images, no map library — so the marketing
 * page's centrepiece costs a few KB and stays crisp at any size.
 */
export default function PlanSvg({
  theme,
  statuses,
  pulse,
  parcels = true,
}: {
  theme: 'dark' | 'light'
  /** Current status per plot number (overrides the base data when present). */
  statuses?: Partial<Record<number, PlanStatus>>
  /** Ping animation around a plot that just changed status (seq retriggers it). */
  pulse?: { n: number; seq: number } | null
  /** false → sheet furniture only (boundary, roads, park, arrow, scale); the
      demo board overlays its own interactive HTML plot cards instead. */
  parcels?: boolean
}) {
  const dark = theme === 'dark'
  const line = dark ? 'rgba(251,250,247,0.22)' : '#C7CDC2'
  const lineSoft = dark ? 'rgba(251,250,247,0.1)' : '#E0E2DA'
  const num = dark ? 'rgba(251,250,247,0.28)' : '#8B968E'
  const road = dark ? 'rgba(251,250,247,0.03)' : '#EFEDE5'
  const park = dark ? 'rgba(34,197,94,0.08)' : 'rgba(34,197,94,0.12)'

  const numStyle: CSSProperties = {
    fontFamily: 'var(--font-m)',
    fontSize: 12,
    fill: num,
    userSelect: 'none',
  }

  return (
    <svg viewBox={`0 0 ${PLAN_W} ${PLAN_H}`} role="img" aria-label="Site plan of a plotted development with live plot statuses">
      <defs>
        <pattern id={`mk-hatch-${theme}`} width="8" height="8" patternTransform="rotate(45)" patternUnits="userSpaceOnUse">
          <line x1="0" y1="0" x2="0" y2="8" stroke={dark ? 'rgba(34,197,94,0.25)' : 'rgba(34,197,94,0.3)'} strokeWidth="1" />
        </pattern>
      </defs>

      {/* layout boundary — encloses all bands (content ends at y=622).
          pathLength=1 lets CSS draw it in with a single dash animation. */}
      <rect x="40" y="40" width={PLAN_W - 80} height={PLAN_H - 48} fill="none" stroke={line} strokeWidth="1.5" pathLength={1} className="mk-plan-frame" />

      {/* roads */}
      {ROADS.map((r) => (
        <g key={r.y}>
          <rect x="42" y={r.y} width={PLAN_W - 84} height={r.h} fill={road} />
          <line x1="56" y1={r.y + r.h / 2} x2={PLAN_W - 56} y2={r.y + r.h / 2} stroke={lineSoft} strokeWidth="1" strokeDasharray="10 8" />
        </g>
      ))}

      {/* park */}
      <g>
        <rect x={PARK.x} y={PARK.y} width={PARK.w} height={PARK.h} fill={park} stroke={line} strokeWidth="1" />
        <rect x={PARK.x} y={PARK.y} width={PARK.w} height={PARK.h} fill={`url(#mk-hatch-${theme})`} />
        <text x={PARK.x + PARK.w / 2} y={PARK.y + PARK.h / 2 + 4} textAnchor="middle" style={{ ...numStyle, letterSpacing: '0.2em' }}>
          PARK
        </text>
      </g>

      {/* parcels */}
      {parcels && PARCELS.map((p, i) => {
        const status = statuses?.[p.n] ?? p.status
        const c = STATUS_COLOR[status]
        // Survey aesthetic: lines first. Available parcels stay near-empty;
        // only sold/booked/negotiation carry a visible wash of their colour.
        const baseOpacity = status === 'available' ? (dark ? 0.04 : 0.14) : (dark ? 0.16 : 0.24)
        return (
          <g key={p.n} className="mk-parcel" style={{ '--pi': i } as CSSProperties}>
            <rect
              x={p.x} y={p.y} width={p.w} height={p.h}
              fill={c}
              fillOpacity={baseOpacity}
              stroke={status === 'available' ? line : c}
              strokeOpacity={status === 'available' ? 1 : dark ? 0.55 : 0.65}
              strokeWidth={1}
            />
            <text x={p.x + p.w / 2} y={p.y + p.h / 2 + 4} textAnchor="middle" style={numStyle} pointerEvents="none">
              {p.n}
            </text>
          </g>
        )
      })}

      {/* status-change ping: an expanding stroke around the plot that just flipped */}
      {parcels && pulse && (() => {
        const p = PARCELS.find((x) => x.n === pulse.n)
        if (!p) return null
        const c = STATUS_COLOR[statuses?.[p.n] ?? p.status]
        return (
          <rect
            key={pulse.seq}
            className="mk-pulse"
            x={p.x - 3} y={p.y - 3} width={p.w + 6} height={p.h + 6}
            fill="none" stroke={c} pointerEvents="none"
          />
        )
      })()}

      {/* north arrow + scale bar — the drawing's credentials, kept in the
          sheet margins so they never sit on a parcel */}
      <g style={numStyle}>
        <circle cx={PLAN_W - 21} cy={80} r="13" fill="none" stroke={line} strokeWidth="1" />
        <path d={`M ${PLAN_W - 21} 72 l 4 11 -4 -3 -4 3 z`} fill={num} />
        <text x={PLAN_W - 21} y={110} textAnchor="middle" style={{ ...numStyle, fontSize: 10 }}>N</text>
      </g>
      <g>
        <line x1="64" y1="52" x2="164" y2="52" stroke={line} strokeWidth="1" />
        <line x1="64" y1="47" x2="64" y2="57" stroke={line} strokeWidth="1" />
        <line x1="164" y1="47" x2="164" y2="57" stroke={line} strokeWidth="1" />
        <text x="176" y="56" style={{ ...numStyle, fontSize: 10 }}>100 FT</text>
      </g>
    </svg>
  )
}
