'use client'

import { useEffect, useState } from 'react'
import PlanSvg from './PlanSvg'
import { HERO_FLIPS, type PlanStatus } from './plan-data'

/**
 * The hero's ambient life: every few seconds one plot quietly changes status,
 * the way a layout sells in real life. Plot 42 is in the rotation on purpose —
 * the section below asks about it. Respects prefers-reduced-motion.
 */
export default function PlanHero() {
  const [statuses, setStatuses] = useState<Partial<Record<number, PlanStatus>>>({})
  const [pulse, setPulse] = useState<{ n: number; seq: number } | null>(null)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let i = 0
    const t = setInterval(() => {
      const flip = HERO_FLIPS[i % HERO_FLIPS.length]
      setStatuses((prev) => ({ ...prev, [flip.n]: flip.to }))
      setPulse({ n: flip.n, seq: i })
      i++
    }, 4200)
    return () => clearInterval(t)
  }, [])

  return (
    <div className="mk-hero-plan" aria-hidden="true">
      <PlanSvg theme="dark" statuses={statuses} pulse={pulse} />
    </div>
  )
}
