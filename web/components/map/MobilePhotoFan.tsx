'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import { gsap } from 'gsap'

interface Props {
  /** Image URLs, shown as a fanned, swipeable, auto-sliding cyclic deck. */
  photos: string[]
}

// How many cards are on-stage at once. With more photos than this, the extras
// stay off-stage and slide in/out as the deck cycles — that's what makes the
// loop feel infinite instead of jumping a card across the whole fan on wrap.
const MAX_WINDOW = 5

// Auto-advance interval (ms). Disabled when the user prefers reduced motion.
const AUTOPLAY_MS = 3500

// Horizontal fan spread shrinks on narrow phones so the outer cards don't clip.
function spreadMult(width: number) {
  if (width < 340) return 0.32
  if (width < 380) return 0.4
  if (width < 430) return 0.44
  return 0.48
}

// Symmetric fan geometry for a window of `slotCount` cards. distance runs
// -1..1 across the visible slots; everything is mirrored around the centre.
function slotConfig(slotCount: number, slot: number) {
  const center = slotCount >> 1
  const distance = slotCount > 1 ? (slot - center) / center : 0
  const abs = Math.abs(distance)
  return {
    rot: distance * 15,
    scale: 1 - 0.16 * abs * abs,
    x: distance * 22, // base rem, multiplied by spreadMult at render time
    y: abs * abs * 3, // base rem — fan curves gently downward at the edges
    zIndex: 20 - Math.round(Math.abs(slot - center) * 2),
  }
}

export default function MobilePhotoFan({ photos }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)
  const isAnimating = useRef(false)
  const hasEntered = useRef(false)
  const directionRef = useRef<'left' | 'right' | null>(null)
  const prevVisible = useRef<Set<number>>(new Set())
  const dragStart = useRef<{ x: number; y: number } | null>(null)

  const total = photos.length
  const cyclic = total > 1
  const slotCount = Math.min(total, MAX_WINDOW)
  const half = slotCount >> 1
  // Start with the hero (photos[0]) in the centre slot.
  const [centerIndex, setCenterIndex] = useState(0)

  const visibleMapFor = useCallback(
    (center: number) => {
      const map = new Map<number, number>()
      for (let slot = 0; slot < slotCount; slot++) {
        const idx = (((center + slot - half) % total) + total) % total
        map.set(idx, slot)
      }
      return map
    },
    [slotCount, half, total]
  )

  // Advance the deck one step in either direction (autoplay + swipe).
  const cycle = useCallback(
    (direction: 'left' | 'right') => {
      if (isAnimating.current || !cyclic) return
      isAnimating.current = true
      directionRef.current = direction
      setCenterIndex((prev) =>
        direction === 'right' ? (prev + 1) % total : (prev - 1 + total) % total
      )
    },
    [total, cyclic]
  )

  // Bring an arbitrary on-stage card to the centre (tap-to-focus). The card's
  // current slot tells us how far and which way the fan should shift.
  const goTo = useCallback(
    (idx: number) => {
      if (isAnimating.current || !cyclic || idx === centerIndex) return
      const slot = visibleMapFor(centerIndex).get(idx)
      if (slot === undefined) return
      directionRef.current = slot - half >= 0 ? 'right' : 'left'
      isAnimating.current = true
      setCenterIndex(idx)
    },
    [centerIndex, cyclic, visibleMapFor, half]
  )

  useEffect(() => {
    const container = containerRef.current
    if (!container || !total) return

    const cards = Array.from(container.querySelectorAll<HTMLElement>('.mpf-card'))
    if (!cards.length) return

    const visibleMap = visibleMapFor(centerIndex)
    const previouslyVisible = prevVisible.current
    const direction = directionRef.current
    const isFirstMount = !hasEntered.current
    const mult = spreadMult(window.innerWidth)
    const config = (slot: number) => slotConfig(slotCount, slot)

    if (isFirstMount) isAnimating.current = true

    let completed = 0
    const visibleCount = visibleMap.size
    const onDone = () => {
      if (++completed >= visibleCount) {
        isAnimating.current = false
        if (isFirstMount) hasEntered.current = true
      }
    }

    cards.forEach((card, cardIndex) => {
      const slot = visibleMap.get(cardIndex)
      const wasVisible = previouslyVisible.has(cardIndex)
      // Only on-stage cards are tappable, so document.elementFromPoint never
      // returns a transparent off-stage card stacked at the centre.
      card.style.pointerEvents = slot !== undefined ? 'auto' : 'none'

      if (slot !== undefined) {
        const { x, y, rot, scale, zIndex } = config(slot)
        const target = {
          x: `${x * mult}rem`,
          y: `${y}rem`,
          rotation: rot,
          scale,
          opacity: 1,
          zIndex,
        }

        if (isFirstMount) {
          gsap.set(card, { x: 0, y: '6rem', rotation: 0, scale: 0.5, opacity: 0 })
          gsap.to(card, { ...target, duration: 1, ease: 'elastic.out(1.05,.78)', delay: 0.15 + slot * 0.05, onComplete: onDone })
        } else if (!wasVisible) {
          const enterX = direction === 'right' ? 22 : -22
          gsap.set(card, { x: `${enterX}rem`, y: `${y}rem`, rotation: direction === 'right' ? 24 : -24, scale: 0.5, opacity: 0 })
          gsap.to(card, { ...target, duration: 0.55, ease: 'power2.out', onComplete: onDone })
        } else {
          gsap.to(card, { ...target, duration: 0.5, ease: 'power2.out', onComplete: onDone })
        }
      } else if (wasVisible) {
        const exitX = direction === 'right' ? -22 : 22
        gsap.to(card, { x: `${exitX}rem`, opacity: 0, scale: 0.5, rotation: direction === 'right' ? -24 : 24, duration: 0.4, ease: 'power2.in', zIndex: 0 })
      } else if (isFirstMount) {
        gsap.set(card, { opacity: 0, scale: 0.3, x: 0, y: 0, zIndex: 0 })
      }
    })

    prevVisible.current = new Set(visibleMap.keys())
  }, [centerIndex, total, slotCount, visibleMapFor])

  // Auto-slide. Re-arms on every centre change, so a manual swipe/tap resets
  // the timer rather than fighting the user. Honours reduced-motion.
  useEffect(() => {
    if (!cyclic) return
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
    const id = window.setTimeout(() => cycle('right'), AUTOPLAY_MS)
    return () => clearTimeout(id)
  }, [centerIndex, cyclic, cycle])

  // Re-spread on resize/orientation change without re-running the entrance.
  useEffect(() => {
    const onResize = () => {
      if (isAnimating.current) return
      const container = containerRef.current
      if (!container) return
      const mult = spreadMult(window.innerWidth)
      const visibleMap = visibleMapFor(centerIndex)
      container.querySelectorAll<HTMLElement>('.mpf-card').forEach((card, idx) => {
        const slot = visibleMap.get(idx)
        if (slot === undefined) return
        const { x, y, rot, scale } = slotConfig(slotCount, slot)
        gsap.to(card, { x: `${x * mult}rem`, y: `${y}rem`, rotation: rot, scale, duration: 0.4, ease: 'power2.out', overwrite: 'auto' })
      })
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [centerIndex, slotCount, visibleMapFor])

  if (!total) return null

  // One pointer path covers touch, mouse and pen. Capture keeps the up event on
  // the fan if the finger drifts past its edge mid-swipe.
  const onPointerDown = (e: React.PointerEvent) => {
    dragStart.current = { x: e.clientX, y: e.clientY }
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch {}
  }
  const onPointerUp = (e: React.PointerEvent) => {
    const start = dragStart.current
    dragStart.current = null
    if (!start) return
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    if (Math.abs(dx) > 38 && Math.abs(dx) > Math.abs(dy)) {
      cycle(dx < 0 ? 'right' : 'left')
    } else if (Math.abs(dx) < 10 && Math.abs(dy) < 10) {
      // Tap: focus whichever card sits under the finger.
      const card = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest('.mpf-card') as HTMLElement | null
      if (card) {
        const idx = Number(card.dataset.index)
        if (!Number.isNaN(idx)) goTo(idx)
      }
    }
  }

  return (
    <div style={{ width: '100%', display: 'flex', justifyContent: 'center' }}>
      <style>{`
        .mpf-layout {
          position: relative;
          width: 100%;
          height: clamp(11.5rem, 30vh, 15rem);
          display: flex;
          align-items: center;
          justify-content: center;
          touch-action: pan-y;
        }
        .mpf-card {
          --w: clamp(8rem, 38vw, 10.5rem);
          position: absolute;
          top: 50%;
          left: 50%;
          width: var(--w);
          height: calc(var(--w) * 0.75); /* 4:3 landscape frame */
          margin-left: calc(var(--w) / -2);
          margin-top: calc(var(--w) * -0.375);
          border-radius: 10px;
          overflow: hidden;
          background: var(--n-100, #e9e5dd);
          box-shadow: 0 16px 38px rgba(22,19,15,.26);
          border: 1px solid rgba(255,255,255,.55);
          will-change: transform, opacity;
          cursor: pointer;
        }
        .mpf-card img { width: 100%; height: 100%; object-fit: cover; display: block; }
      `}</style>

      <div
        ref={containerRef}
        className="mpf-layout"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { dragStart.current = null }}
      >
        {photos.map((src, i) => (
          <div key={i} className="mpf-card" data-index={i}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={src} loading={i < MAX_WINDOW ? 'eager' : 'lazy'} alt="" draggable={false} />
          </div>
        ))}
      </div>
    </div>
  )
}
