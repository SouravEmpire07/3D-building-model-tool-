'use client'

import { useEffect, useRef } from 'react'
import Image from 'next/image'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

interface Props {
  projectName?: string
  sitePlanImageUrl?: string
  photos?: string[]
  onExplore?: () => void
}

const TILE_CONFIGS = [
  { scale: 5,  position: 'top:-30vh;left:5vw',     size: 'height:30vh;width:35vw' },
  { scale: 6,  position: 'top:-10vh;left:-25vw',   size: 'height:45vh;width:20vw' },
  { scale: 5,  position: 'top:0;left:27.5vw',      size: 'height:25vh;width:25vw' },
  { scale: 6,  position: 'top:27.5vh;left:5vw',    size: 'height:25vh;width:20vw' },
  { scale: 8,  position: 'top:27.5vh;left:-22.5vw',size: 'height:25vh;width:30vw' },
  { scale: 9,  position: 'top:22.5vh;left:25vw',   size: 'height:15vh;width:15vw' },
]

const PLACEHOLDER_PHOTOS = [
  'https://images.unsplash.com/photo-1501785888041-af3ef285b470?auto=format&fit=crop&w=1200&q=70',
  'https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=900&q=70',
  'https://images.unsplash.com/photo-1472214103451-9374bd1c798e?auto=format&fit=crop&w=1200&q=70',
  'https://images.unsplash.com/photo-1426604966848-d7adac402bff?auto=format&fit=crop&w=1000&q=70',
  'https://images.unsplash.com/photo-1439066615861-d1af74d74000?auto=format&fit=crop&w=1200&q=70',
  'https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=900&q=70',
]

const HERO_PHOTO = '/plot-view.png'

export default function BrochureSection({ projectName = 'MANCHANBALLE', sitePlanImageUrl, photos, onExplore }: Props) {
  const stageWrapRef = useRef<HTMLDivElement>(null)
  const tilesRef = useRef<HTMLDivElement[]>([])
  const heroPlaneRef = useRef<HTMLDivElement>(null)
  const plane3dRef = useRef<HTMLDivElement>(null)
  const planeSiteRef = useRef<HTMLDivElement>(null)
  const planeShadowRef = useRef<HTMLDivElement>(null)
  const planeFrameRef = useRef<HTMLDivElement>(null)
  const projLockupRef = useRef<HTMLDivElement>(null)
  const navaCTARef = useRef<HTMLDivElement>(null)
  const heroContoursRef = useRef<HTMLDivElement>(null)
  const scrollHintRef = useRef<HTMLDivElement>(null)
  const bgImageRef = useRef<HTMLDivElement>(null)
  const lastProgressRef = useRef(0)
  const mouseRef = useRef({ x: 0, y: 0 })

  const tilePhotos = photos && photos.length > 0 ? photos : PLACEHOLDER_PHOTOS

  useEffect(() => {
    const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v))
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t
    const ease = (t: number) => t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2

    const st = ScrollTrigger.create({
      trigger: stageWrapRef.current,
      start: 'top top',
      end: 'bottom bottom',
      scrub: true,
      onUpdate(self) {
        const p = self.progress
        lastProgressRef.current = p

        const zoomP   = ease(clamp(p / 0.50))
        const handoff = clamp((p - 0.42) / 0.16)
        const dock    = ease(clamp((p - 0.50) / 0.42))
        const na      = ease(clamp((p - 0.62) / 0.30))
        const tFade   = 1 - clamp((p - 0.40) / 0.12)

        // Surrounding photo tiles
        tilesRef.current.forEach((tile) => {
          if (!tile) return
          const target = parseFloat(tile.dataset.scale ?? '5')
          gsap.set(tile, { scale: lerp(1, target, zoomP), opacity: tFade })
        })

        // Hero plane transform
        const scale = dock > 0 ? lerp(1, 0.60, dock) : lerp(0.25, 1, zoomP)
        const rotX  = lerp(0, 55, dock)
        const rotZ  = lerp(0, -25, dock)
        const ty    = lerp(0, 10, dock)
        if (heroPlaneRef.current) {
          heroPlaneRef.current.style.transform = `translateY(${ty}vh) rotateX(${rotX}deg) rotateZ(${rotZ}deg) scale(${scale})`
        }

        // Crossfade aerial → site plan
        if (planeSiteRef.current)    planeSiteRef.current.style.opacity  = String(handoff)
        if (planeFrameRef.current)   planeFrameRef.current.style.opacity  = String(dock * 0.9)
        if (planeShadowRef.current)  planeShadowRef.current.style.opacity = String(dock * 0.85)
        if (heroContoursRef.current) heroContoursRef.current.style.opacity = String(dock * 0.9)
        if (bgImageRef.current)      bgImageRef.current.style.opacity     = String(dock * 0.92)

        // Project lockup — always fully opaque, no fade
        if (projLockupRef.current) {
          projLockupRef.current.style.transform = `translateX(-50%) translateY(0px)`
        }
        if (navaCTARef.current) {
          navaCTARef.current.style.opacity = String(clamp((p - 0.70) / 0.08))
        }
        if (scrollHintRef.current) {
          scrollHintRef.current.style.opacity = p > 0.04 ? '0' : '1'
        }
      },
    })

    // Continuous float loop
    const t0 = performance.now()
    let rafId: number
    function floatLoop(now: number) {
      const settle = Math.max(0, Math.min(1, (lastProgressRef.current - 0.7) / 0.18))
      const tt = (now - t0) / 1000
      const fX = Math.sin(tt * 0.85) * 1.4 * settle
      const fY = Math.cos(tt * 0.6) * 1.0 * settle
      const fz = Math.sin(tt * 0.85) * 12 * settle
      if (plane3dRef.current) {
        plane3dRef.current.style.transform = `translateZ(${fz}px) rotateX(${mouseRef.current.y * settle + fX}deg) rotateY(${mouseRef.current.x * settle + fY}deg)`
      }
      rafId = requestAnimationFrame(floatLoop)
    }
    rafId = requestAnimationFrame(floatLoop)

    // Mouse parallax
    const onMouseMove = (e: MouseEvent) => {
      mouseRef.current.x = (e.clientX / window.innerWidth - 0.5) * 7
      mouseRef.current.y = -(e.clientY / window.innerHeight - 0.5) * 5
    }
    window.addEventListener('mousemove', onMouseMove)

    return () => {
      st.kill()
      cancelAnimationFrame(rafId)
      window.removeEventListener('mousemove', onMouseMove)
    }
  }, [])

  return (
    <>
      {/* Fixed minimal nav — must be OUTSIDE the perspective container */}
      <header style={{
        position: 'fixed',
        top: 0, left: 0, right: 0,
        zIndex: 60,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '20px 34px',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
          <Image src="/logo-ink.png" alt="NAVA" height={28} width={70} style={{ height: 28, width: 'auto' }} />
          <span style={{
            fontFamily: 'var(--font-body)',
            fontSize: 10,
            letterSpacing: '0.22em',
            textTransform: 'uppercase',
            color: 'var(--n-500)',
            borderLeft: '1px solid var(--n-300)',
            paddingLeft: 10,
          }}>
            by XSquared
          </span>
        </div>
        <button
          onClick={() => onExplore?.()}
          style={{
            fontFamily: 'var(--font-body)',
            fontSize: 12,
            letterSpacing: '0.14em',
            textTransform: 'uppercase',
            color: 'var(--n-600)',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            opacity: 0.8,
            padding: 0,
          }}
        >
          Skip to map →
        </button>
      </header>

      {/* Ambient background wash */}
      <div style={{
        position: 'fixed',
        inset: 0,
        zIndex: 0,
        pointerEvents: 'none',
        background: `
          radial-gradient(60% 50% at 50% 38%, color-mix(in srgb, #B5B1A7 18%, transparent), transparent 70%),
          radial-gradient(40% 40% at 82% 88%, color-mix(in srgb, #35898D 8%, transparent), transparent 70%)
        `,
      }} />

      {/* Sticky cinematic stage — 520vh total scroll */}
      <div ref={stageWrapRef} style={{ position: 'relative', height: '520vh', zIndex: 1 }}>
        <div style={{
          position: 'sticky',
          top: 0,
          height: '100vh',
          overflow: 'hidden',
          perspective: '1700px',
        }}>

          {/* 6 surrounding photo tiles */}
          {TILE_CONFIGS.map((cfg, i) => (
            <div
              key={i}
              ref={(el) => { if (el) tilesRef.current[i] = el }}
              data-scale={cfg.scale}
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                transformOrigin: 'center center',
                willChange: 'transform, opacity',
              }}
            >
              <div style={{
                position: 'relative',
                overflow: 'hidden',
                borderRadius: 3,
                boxShadow: '0 26px 60px rgba(22,19,15,.28)',
                ...Object.fromEntries(
                  cfg.size.split(';').filter(Boolean).map(s => {
                    const [k, v] = s.split(':')
                    const camelKey = k.trim().replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())
                    return [camelKey, v.trim()]
                  })
                ),
                ...Object.fromEntries(
                  cfg.position.split(';').filter(Boolean).map(s => {
                    const [k, v] = s.split(':')
                    const camelKey = k.trim().replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())
                    return [camelKey, v.trim()]
                  })
                ),
              }}>
                {tilePhotos[i] ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={tilePhotos[i]}
                    alt=""
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                ) : (
                  <div style={{ width: '100%', height: '100%', background: 'var(--n-100)' }} />
                )}
              </div>
            </div>
          ))}

          {/* Full-screen background image — fades in with dock */}
          <div
            ref={bgImageRef}
            style={{
              position: 'absolute',
              inset: 0,
              zIndex: 2,
              opacity: 0,
              pointerEvents: 'none',
            }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/plot-view.png"
              alt=""
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
            {/* Dark scrim so text + plane stay readable */}
            <div style={{
              position: 'absolute',
              inset: 0,
              background: 'linear-gradient(to bottom, rgba(22,19,15,.35) 0%, rgba(22,19,15,.18) 50%, rgba(22,19,15,.50) 100%)',
            }} />
          </div>

          {/* Plane shadow */}
          <div
            ref={planeShadowRef}
            style={{
              position: 'absolute',
              left: '50%',
              top: '50%',
              width: '46vw',
              height: '46vh',
              transform: 'translate(-50%,-50%) translateY(7vh) rotateX(78deg) scale(.9)',
              background: 'radial-gradient(ellipse at center, rgba(22,19,15,.30), transparent 68%)',
              filter: 'blur(14px)',
              opacity: 0,
              zIndex: 4,
            }}
          />

          {/* Hero plane */}
          <div
            ref={heroPlaneRef}
            style={{
              position: 'absolute',
              inset: 0,
              transformOrigin: 'center center',
              transformStyle: 'preserve-3d',
              willChange: 'transform',
              zIndex: 5,
              transform: 'scale(0.25)',
            }}
          >
            <div
              ref={plane3dRef}
              style={{ position: 'absolute', inset: 0, transformStyle: 'preserve-3d' }}
            >
              {/* Topo contour lines */}
              <div
                ref={heroContoursRef}
                style={{
                  position: 'absolute',
                  width: '260%',
                  height: '260%',
                  left: '-80%',
                  top: '-80%',
                  pointerEvents: 'none',
                  transform: 'translateZ(-55px)',
                  opacity: 0,
                  backgroundImage: 'repeating-radial-gradient(circle at 50% 50%, transparent 0, transparent 40px, rgba(20,17,13,.16) 41px, transparent 43px)',
                }}
              />

              {/* Aerial photo face */}
              <div style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={HERO_PHOTO}
                  alt="Aerial landscape"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
              </div>

              {/* Site plan face (crossfades in) */}
              <div
                ref={planeSiteRef}
                style={{
                  position: 'absolute',
                  inset: 0,
                  overflow: 'hidden',
                  opacity: 0,
                  background: '#EFEAE0',
                }}
              >
                {sitePlanImageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={sitePlanImageUrl}
                    alt="Site plan"
                    style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                  />
                ) : (
                  /* Placeholder master plan SVG */
                  <svg viewBox="0 0 800 450" preserveAspectRatio="xMidYMid slice" style={{ width: '100%', height: '100%', display: 'block' }}>
                    <rect x="0" y="0" width="800" height="450" fill="#EFEAE0" />
                    <rect x="0" y="206" width="800" height="34" fill="#E3DBCB" />
                    <rect x="376" y="0" width="30" height="450" fill="#E3DBCB" />
                    {/* Plot blocks */}
                    {[
                      [34,28,3,3], [440,22,5,3], [34,260,3,2], [440,260,5,2]
                    ].flatMap(([ox,oy,cols,rows], bi) =>
                      Array.from({ length: rows as number }, (_, r) =>
                        Array.from({ length: cols as number }, (_, c) => {
                          const colors = ['#35898D','#35898D','#9F2E19','#35898D','#B5B1A7']
                          const idx = (bi * 6 + r * (cols as number) + c) % colors.length
                          return (
                            <rect
                              key={`${bi}-${r}-${c}`}
                              x={(ox as number) + c * 50}
                              y={(oy as number) + r * 37}
                              width="44"
                              height="30"
                              rx="2"
                              fill={colors[idx]}
                              opacity={idx === 4 ? 0.6 : 0.92}
                            />
                          )
                        })
                      )
                    )}
                    <g stroke="#B5B1A7" strokeOpacity=".5" fill="none" strokeWidth="1">
                      <path d="M0,120 C200,90 360,140 800,110" />
                      <path d="M0,348 C220,320 420,360 800,330" />
                    </g>
                    <text x="20" y="30" fontFamily="Barlow Semi Condensed, sans-serif" fontWeight="700" fontSize="17" letterSpacing="1.5" fill="#891311">
                      {projectName.toUpperCase()} · MASTER PLAN
                    </text>
                    <text x="770" y="30" textAnchor="end" fontFamily="Barlow Semi Condensed, sans-serif" fontSize="16" fill="#524C42">N ↑</text>
                  </svg>
                )}
              </div>

              {/* Glass frame border */}
              <div
                ref={planeFrameRef}
                style={{
                  position: 'absolute',
                  inset: 0,
                  border: '1px solid rgba(255,255,255,.5)',
                  boxShadow: '0 40px 90px rgba(22,19,15,.30)',
                  pointerEvents: 'none',
                  opacity: 0,
                }}
              />
            </div>
          </div>

          {/* NAVA page overlay — project lockup + CTA */}
          <div style={{ position: 'absolute', inset: 0, zIndex: 8, pointerEvents: 'none' }}>
            {/* Project name lockup */}
            <div
              ref={projLockupRef}
              style={{
                position: 'relative',
                left: '50%',
                top: '25vh',
                transform: 'translateX(-50%) translateY(0px)',
                textAlign: 'left',
                opacity: 1,
                whiteSpace: 'nowrap',
              }}
            >
              <div style={{
                fontFamily: 'var(--font-body)',
                fontWeight: 300,
                textTransform: 'uppercase',
                letterSpacing: '0.32em',
                fontSize: 'clamp(28px, 4.8vw, 68px)',
                color: '#BF9871',
                lineHeight: 1,
                marginLeft: '0.32em',
              }}>
                {projectName}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-start', gap: 9, marginTop: 14, marginLeft: '2.0em' }}>
                <span style={{
                  fontFamily: 'var(--font-body)',
                  fontWeight: 300,
                  letterSpacing: '0.18em',
                  fontSize: 'clamp(11px, 1.2vw, 15px)',
                  color: 'var(--n-500)',
                  textTransform: 'lowercase',
                }}>
                  by
                </span>
                <Image src="/logo-ink.png" alt="NAVA" height={22} width={56} style={{ height: 'clamp(17px, 2vw, 26px)', width: 'auto', opacity: 0.75 }} />
              </div>
            </div>

            {/* XPLORE CTA */}
            <div
              ref={navaCTARef}
              style={{
                position: 'absolute',
                left: '50%',
                bottom: '7vh',
                transform: 'translateX(-50%)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 14,
                opacity: 0,
                pointerEvents: 'auto',
              }}
            >
              <button
                onClick={() => onExplore?.()}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 12,
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  fontSize: 20,
                  background: 'var(--forest-deep)',
                  color: '#fff',
                  border: 'none',
                  cursor: 'pointer',
                  padding: '16px 38px',
                  borderRadius: 4,
                  boxShadow: 'var(--shadow-md)',
                  transition: 'background .25s, transform .25s, box-shadow .25s',
                  whiteSpace: 'nowrap',
                }}
                onMouseEnter={(e) => {
                  const el = e.currentTarget as HTMLElement
                  el.style.background = 'var(--indian-red)'
                  el.style.transform = 'translateY(-3px)'
                  el.style.boxShadow = 'var(--shadow-lg)'
                }}
                onMouseLeave={(e) => {
                  const el = e.currentTarget as HTMLElement
                  el.style.background = 'var(--forest-deep)'
                  el.style.transform = ''
                  el.style.boxShadow = 'var(--shadow-md)'
                }}
              >
                XPLORE THE MAP <span style={{ transition: 'transform .25s' }}>→</span>
              </button>
            </div>
          </div>

          {/* Scroll hint */}
          <div
            ref={scrollHintRef}
            style={{
              position: 'absolute',
              left: '50%',
              bottom: 30,
              transform: 'translateX(-50%)',
              zIndex: 9,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 9,
              fontFamily: 'var(--font-body)',
              fontSize: 10,
              letterSpacing: '0.24em',
              textTransform: 'uppercase',
              color: 'var(--n-500)',
              transition: 'opacity .3s',
            }}
          >
            <style>{`
              @keyframes flow {
                0%,100%{transform:scaleY(.12);transform-origin:top}
                50%{transform:scaleY(1);transform-origin:top}
                51%{transform:scaleY(1);transform-origin:bottom}
              }
            `}</style>
            <div style={{
              width: 1,
              height: 46,
              background: 'linear-gradient(to bottom, var(--n-400), transparent)',
              animation: 'flow 2.1s infinite ease-in-out',
            }} />
          </div>

        </div>
      </div>
    </>
  )
}
