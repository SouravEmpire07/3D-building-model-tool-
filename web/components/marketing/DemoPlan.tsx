'use client'

import { useEffect, useRef, useState } from 'react'
import PlanSvg from './PlanSvg'
import {
  HERO_FLIPS, PARCELS, PLAN_W, PLAN_H, STATUS_COLOR, STATUS_LABEL, plotMeta,
  type PlanStatus,
} from './plan-data'

/**
 * The drawing the visitor can touch. The sheet furniture (boundary, roads,
 * park) stays SVG; every parcel is an HTML card positioned over it so it can
 * do what SVG can't: flip in 3D on hover to show its facts on its back face,
 * and open a centred detail card on click. Once on screen the board also
 * starts selling itself — a plot changes status every few seconds.
 */
export default function DemoPlan() {
  const [statuses, setStatuses] = useState<Partial<Record<number, PlanStatus>>>({})
  const [pulse, setPulse] = useState<{ n: number; seq: number } | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const boardRef = useRef<HTMLDivElement>(null)

  // Live status flips, started only once the drawing is on screen.
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const el = boardRef.current
    if (!el) return
    let timer: ReturnType<typeof setInterval> | null = null
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || timer) return
        let i = 0
        timer = setInterval(() => {
          const flip = HERO_FLIPS[(i + 3) % HERO_FLIPS.length]
          setStatuses((prev) => ({ ...prev, [flip.n]: flip.to }))
          setPulse({ n: flip.n, seq: i })
          i++
        }, 3600)
        io.disconnect()
      },
      { threshold: 0.4 },
    )
    io.observe(el)
    return () => {
      io.disconnect()
      if (timer) clearInterval(timer)
    }
  }, [])

  // Escape closes the detail card.
  useEffect(() => {
    if (selected === null) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelected(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [selected])

  const pct = (v: number, total: number) => `${(v / total) * 100}%`
  const sel = selected !== null ? PARCELS.find((p) => p.n === selected) : null
  const selStatus: PlanStatus | null = sel ? (statuses[sel.n] ?? sel.status) : null
  const selMeta = sel ? plotMeta(sel.n) : null

  return (
    <>
      <div className="mk-demo-frame">
        <div className="mk-board" ref={boardRef}>
          <PlanSvg theme="light" parcels={false} />
          {PARCELS.map((p, i) => {
            const status = statuses[p.n] ?? p.status
            const c = STATUS_COLOR[status]
            const meta = plotMeta(p.n)
            return (
              <button
                key={p.n}
                type="button"
                className="mk-card"
                style={{
                  left: pct(p.x, PLAN_W), top: pct(p.y, PLAN_H),
                  width: pct(p.w, PLAN_W), height: pct(p.h, PLAN_H),
                  ['--pi' as string]: i,
                }}
                onClick={() => setSelected(p.n)}
                aria-label={`Plot ${p.n}, ${STATUS_LABEL[status]} — view details`}
              >
                <span className="mk-card-inner">
                  <span
                    className="mk-card-front"
                    style={{ background: `color-mix(in srgb, ${c} ${status === 'available' ? 13 : 24}%, transparent)`, borderColor: status === 'available' ? 'var(--line)' : c }}
                  >
                    {p.n}
                  </span>
                  <span className="mk-card-back">
                    <b>PLOT {p.n}</b>
                    <span>{meta.dims} · {meta.facing}</span>
                    <span>{meta.price}</span>
                    <i style={{ color: c }}>{STATUS_LABEL[status]}</i>
                  </span>
                </span>
                {pulse?.n === p.n && (
                  <span key={pulse.seq} className="mk-card-ping" style={{ borderColor: c }} />
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* centred detail card */}
      {sel && selStatus && selMeta && (
        <div className="mk-modal-backdrop" onClick={() => setSelected(null)}>
          <div className="mk-modal" role="dialog" aria-label={`Plot ${sel.n} details`} onClick={(e) => e.stopPropagation()}>
            <div className="mk-modal-head">
              <span className="mk-modal-n">PLOT {sel.n}</span>
              <span className="mk-modal-status" style={{ color: STATUS_COLOR[selStatus] }}>
                <i className="mk-dot" style={{ background: STATUS_COLOR[selStatus] }} />
                {STATUS_LABEL[selStatus]}
              </span>
              <button type="button" className="mk-modal-x" onClick={() => setSelected(null)} aria-label="Close">×</button>
            </div>
            <dl className="mk-modal-rows">
              <div><dt>Dimensions</dt><dd>{selMeta.dims} ft</dd></div>
              <div><dt>Area</dt><dd>{selMeta.areaSqft.toLocaleString('en-IN')} sq ft</dd></div>
              <div><dt>Facing</dt><dd>{selMeta.facing}{selMeta.corner ? ' · Corner site' : ''}</dd></div>
              <div><dt>Rate</dt><dd>₹{selMeta.rate.toLocaleString('en-IN')} / sq ft</dd></div>
              <div className="mk-modal-price"><dt>Price</dt><dd>{selMeta.price}</dd></div>
            </dl>
            <a className="mk-btn mk-btn--pine mk-modal-cta" href="https://demo.xploresft.com">
              Open the full demo
            </a>
          </div>
        </div>
      )}
    </>
  )
}
