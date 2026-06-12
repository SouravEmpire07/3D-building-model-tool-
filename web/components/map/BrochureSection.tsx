'use client'

import { useEffect, useRef } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)

interface Props {
  projectName?: string
  projectSlug?: string
  floatingPlaneImageUrl?: string
  heroImageUrl?: string
  photos?: string[]
  logoDark?: string
  xsquaredLogo?: string | null
}

const parseStyleString = (css: string): Record<string, string> =>
  Object.fromEntries(
    css.split(';').filter(Boolean).map((s) => {
      const [k, v] = s.split(':')
      return [k.trim().replace(/-([a-z])/g, (_, c: string) => c.toUpperCase()), v.trim()]
    })
  )

// Parsed once at module load instead of on every render
const TILE_CONFIGS = [
  { scale: 5,  position: 'top:-30vh;left:5vw',     size: 'height:30vh;width:35vw' },
  { scale: 6,  position: 'top:-10vh;left:-25vw',   size: 'height:45vh;width:20vw' },
  { scale: 5,  position: 'top:0;left:27.5vw',      size: 'height:25vh;width:25vw' },
  { scale: 6,  position: 'top:27.5vh;left:5vw',    size: 'height:25vh;width:20vw' },
  { scale: 8,  position: 'top:27.5vh;left:-22.5vw',size: 'height:25vh;width:30vw' },
  { scale: 9,  position: 'top:22.5vh;left:25vw',   size: 'height:15vh;width:15vw' },
].map((cfg) => ({
  scale: cfg.scale,
  style: { ...parseStyleString(cfg.size), ...parseStyleString(cfg.position) },
}))

const PLACEHOLDER_PHOTOS = [
  '/images/surrounding-image-1.jpg',
  '/images/surrounding-image-2.jpg',
  '/images/surrounding-image-3.jpg',
  '/images/surrounding-image-4.jpg',
  '/images/surrounding-image-5.jpg',
  '/images/surrounding-image-6.jpg',
]

const HERO_PHOTO = '/images/center-image.jpg'

export default function BrochureSection({ projectName = 'MANCHANBALE', projectSlug, floatingPlaneImageUrl, heroImageUrl, photos, logoDark = '/logo-ink.png', xsquaredLogo = null }: Props) {
  const router = useRouter()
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

        // Crossfade aerial â†’ site plan
        if (planeSiteRef.current)    planeSiteRef.current.style.opacity  = String(handoff)
        if (planeFrameRef.current)   planeFrameRef.current.style.opacity  = String(dock * 0.9)
        if (planeShadowRef.current)  planeShadowRef.current.style.opacity = String(dock * 0.85)
        if (heroContoursRef.current) heroContoursRef.current.style.opacity = String(dock * 0.9)

        // Project lockup â€” appears only after plane docks
        if (projLockupRef.current) {
          projLockupRef.current.style.opacity   = String(na)
          projLockupRef.current.style.transform = `translateX(-50%) translateY(${lerp(14, 0, na)}px)`
        }
        if (navaCTARef.current) {
          navaCTARef.current.style.opacity = String(clamp((p - 0.70) / 0.08))
        }
        if (scrollHintRef.current) {
          scrollHintRef.current.style.opacity = p > 0.04 ? '0' : '1'
        }
      },
    })

    // Continuous float loop — only writes to the DOM while the effect is
    // active (settle > 0); otherwise resets once and idles to avoid forcing
    // style recalcs on every frame of the whole page lifetime.
    const t0 = performance.now()
    let rafId: number
    let wasIdle = false
    function floatLoop(now: number) {
      const settle = Math.max(0, Math.min(1, (lastProgressRef.current - 0.7) / 0.18))
      if (settle === 0) {
        if (!wasIdle && plane3dRef.current) {
          plane3dRef.current.style.transform = 'translateZ(0px) rotateX(0deg) rotateY(0deg)'
          wasIdle = true
        }
      } else {
        wasIdle = false
        const tt = (now - t0) / 1000
        const fX = Math.sin(tt * 0.85) * 1.4 * settle
        const fY = Math.cos(tt * 0.6) * 1.0 * settle
        const fz = Math.sin(tt * 0.85) * 12 * settle
        if (plane3dRef.current) {
          plane3dRef.current.style.transform = `translateZ(${fz}px) rotateX(${mouseRef.current.y * settle + fX}deg) rotateY(${mouseRef.current.x * settle + fY}deg)`
        }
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
      {/* Fixed minimal nav â€” must be OUTSIDE the perspective container */}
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
          <Image src={logoDark} alt="Company logo" height={28} width={70} style={{ height: 28, width: 'auto' }} unoptimized />
          {xsquaredLogo && (
            <Image src={xsquaredLogo} alt="" height={20} width={70} style={{ height: 20, width: 'auto', paddingLeft: 10, borderLeft: '1px solid var(--n-300)' }} unoptimized />
          )}
        </div>
        <button
          onClick={() => router.push(projectSlug ? `/map?project=${projectSlug}` : '/map')}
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
          Skip to map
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

      {/* Sticky cinematic stage â€” 520vh total scroll */}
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
                ...cfg.style,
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
                  src={heroImageUrl ?? HERO_PHOTO}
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
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={floatingPlaneImageUrl ?? '/plot-view.png'}
                  alt="Plot view"
                  style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                />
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

          {/* NAVA page overlay â€” project lockup + CTA */}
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
                opacity: 0,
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
                <Image src={logoDark} alt="Company logo" height={22} width={56} style={{ height: 'clamp(17px, 2vw, 26px)', width: 'auto', opacity: 0.75 }} unoptimized />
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
                onClick={() => router.push(projectSlug ? `/map?project=${projectSlug}` : '/map')}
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
                XPLORE THE MAP <span style={{ transition: 'transform .25s' }}>â†’</span>
              </button>

              <button
                onClick={() => router.push(projectSlug ? `/book?project=${projectSlug}` : '/book')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                  fontFamily: 'var(--font-display)',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                  fontSize: 15,
                  background: 'transparent',
                  color: 'var(--forest-deep)',
                  border: '1px solid var(--forest-deep)',
                  cursor: 'pointer',
                  padding: '11px 28px',
                  borderRadius: 4,
                  transition: 'background .25s, color .25s, transform .25s',
                  whiteSpace: 'nowrap',
                }}
                onMouseEnter={(e) => {
                  const el = e.currentTarget as HTMLElement
                  el.style.background = 'var(--forest-deep)'
                  el.style.color = '#fff'
                  el.style.transform = 'translateY(-2px)'
                }}
                onMouseLeave={(e) => {
                  const el = e.currentTarget as HTMLElement
                  el.style.background = 'transparent'
                  el.style.color = 'var(--forest-deep)'
                  el.style.transform = ''
                }}
              >
                Book a Site Visit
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

