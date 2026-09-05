'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { gsap } from 'gsap'

const SLIDE_DURATION = 6 // seconds per slide

const useIsMobile = () => {
  const [isMobile, setIsMobile] = useState(false)
  useEffect(() => {
    setIsMobile(window.innerWidth < 768)
    const handleResize = () => setIsMobile(window.innerWidth < 768)
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])
  return isMobile
}

interface Project {
  id: string
  name: string
  slug: string
  description: string | null
  hero_image_url: string | null
}

interface NavaLandingProps {
  projects: Project[]
  logoWhite?: string | null
  xsquaredLogo?: string | null
}

export default function NavaLandingClient({ projects, logoWhite = null, xsquaredLogo = null }: NavaLandingProps) {
  const router = useRouter()
  const [activeIdx, setActiveIdx] = useState(0)
  const isMobile = useIsMobile()

  const activeIdxRef       = useRef(0)
  const isTransitioningRef = useRef(false)
  const imageRefs          = useRef<(HTMLDivElement | null)[]>([])
  const progressFillRefs   = useRef<(HTMLDivElement | null)[]>([])
  const titleRef           = useRef<HTMLDivElement>(null)
  const descRef            = useRef<HTMLElement>(null)
  const goToSlideRef       = useRef<(idx: number) => void>(() => {})

  // The whole stage is a click target that router.push()es — prefetch the
  // destinations so navigation is instant (Link would normally do this).
  useEffect(() => {
    projects.forEach((p) => router.prefetch(`/${p.slug}`))
  }, [projects, router])

  useEffect(() => {
    if (!projects.length) return

    // Escape each character — project names are admin-entered (DB). Without this a
    // name like `<img src=x onerror=...>` would inject markup via innerHTML below.
    const escChar = (c: string) =>
      c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : c === "'" ? '&#39;' : c
    const splitText = (text: string) =>
      text.split('').map(c =>
        `<span style="display:inline-block;opacity:0">${c === ' ' ? ' ' : escChar(c)}</span>`
      ).join('')

    function animateOut(): Promise<void> {
      return new Promise(resolve => {
        const title = titleRef.current
        const desc  = descRef.current
        if (!title || !desc) { resolve(); return }
        const chars = Array.from(title.children) as HTMLElement[]
        gsap.to(chars, { y: -18, opacity: 0, duration: 0.4, stagger: 0.018, ease: 'power2.in' })
        gsap.to(desc,  { y: -10, opacity: 0, duration: 0.35, ease: 'power2.in', onComplete: resolve })
      })
    }

    function animateIn() {
      const title = titleRef.current
      const desc  = descRef.current
      if (!title || !desc) return
      const chars = Array.from(title.children) as HTMLElement[]

      gsap.set(chars, { y: 22, opacity: 0 })
      gsap.to(chars, { y: 0, opacity: 1, duration: 0.85, stagger: 0.028, ease: 'power3.out' })

      gsap.set(desc, { y: 20, opacity: 0 })
      gsap.to(desc, { y: 0, opacity: 1, duration: 0.9, delay: 0.25, ease: 'power3.out' })
    }

    let progressTween: gsap.core.Tween | null = null

    function startProgress(idx: number) {
      if (progressTween) progressTween.kill()
      progressFillRefs.current.forEach((fill, i) => {
        if (fill) gsap.set(fill, { width: '0%', opacity: i === idx ? 1 : 0 })
      })
      if (projects.length <= 1) return
      const fill = progressFillRefs.current[idx]
      if (!fill) return
      progressTween = gsap.to(fill, {
        width: '100%',
        duration: SLIDE_DURATION,
        ease: 'none',
        onComplete: () => goToSlide((activeIdxRef.current + 1) % projects.length),
      })
    }

    async function goToSlide(newIdx: number) {
      if (isTransitioningRef.current || newIdx === activeIdxRef.current) return
      if (projects.length <= 1) return
      isTransitioningRef.current = true

      const prevIdx = activeIdxRef.current
      const prevImg = imageRefs.current[prevIdx]
      const nextImg = imageRefs.current[newIdx]

      if (nextImg) {
        gsap.set(nextImg, { opacity: 0, zIndex: 2 })
        gsap.to(nextImg, { opacity: 1, duration: 1.4, ease: 'power2.inOut' })
      }
      if (prevImg) {
        gsap.set(prevImg, { zIndex: 1 })
        gsap.to(prevImg, {
          opacity: 0, duration: 1.4, delay: 0.2, ease: 'power2.inOut',
          onComplete: () => gsap.set(prevImg, { zIndex: 0 }),
        })
      }

      await animateOut()

      activeIdxRef.current = newIdx
      setActiveIdx(newIdx)
      if (titleRef.current) titleRef.current.innerHTML = splitText(projects[newIdx].name)
      if (descRef.current)  descRef.current.textContent  = projects[newIdx].description ?? ''

      isTransitioningRef.current = false
      animateIn()
      startProgress(newIdx)
    }

    goToSlideRef.current = goToSlide

    // ── Init ──────────────────────────────────────────────────────
    imageRefs.current.forEach((img, i) => {
      if (img) gsap.set(img, { opacity: i === 0 ? 1 : 0, zIndex: i === 0 ? 1 : 0 })
    })
    if (titleRef.current) titleRef.current.innerHTML = splitText(projects[0].name)
    if (descRef.current)  descRef.current.textContent  = projects[0].description ?? ''

    const t = setTimeout(() => { animateIn(); startProgress(0) }, 500)

    return () => {
      clearTimeout(t)
      if (progressTween) progressTween.kill()
    }
  }, [projects])

  if (!projects.length) {
    return (
      <div style={{
        height: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center',
        background: 'var(--ink)', color: 'var(--n-400)',
        fontFamily: 'var(--font-body)', fontSize: 14, letterSpacing: '0.1em', textTransform: 'uppercase',
      }}>
        Projects coming soon
      </div>
    )
  }

  return (
    <div
      style={{
        position: 'relative', height: '100dvh', overflow: 'hidden',
        background: 'var(--ink)', cursor: 'pointer', userSelect: 'none',
      }}
      onClick={() => router.push(`/${projects[activeIdx].slug}`)}
    >
      {/* ── Background images ────────────────────────────────── */}
      {projects.map((project, i) => (
        <div
          key={project.id}
          ref={(el) => { imageRefs.current[i] = el }}
          style={{ position: 'absolute', inset: 0 }}
        >
          {project.hero_image_url ? (
            // next/image: Vercel serves a viewport-sized AVIF/WebP instead of
            // the multi-MB original — this image is the landing page's LCP.
            <Image
              src={project.hero_image_url}
              alt={`${project.name} — plotted development in North Bengaluru`}
              fill
              priority={i === 0}
              sizes="100vw"
              quality={70}
              style={{ objectFit: 'cover' }}
            />
          ) : (
            <div style={{ width: '100%', height: '100%', background: '#1a1712' }} />
          )}
          <div style={{
            position: 'absolute', inset: 0,
            background: 'linear-gradient(105deg, rgba(10,9,7,0.82) 0%, rgba(10,9,7,0.46) 52%, rgba(10,9,7,0.24) 100%)',
          }} />
        </div>
      ))}

      {/* ── Fixed nav header ─────────────────────────────────── */}
      <header style={{
        position: 'absolute', top: 0, left: 0, right: 0, zIndex: 30,
        display: 'flex', alignItems: 'center',
        padding: isMobile ? '16px 16px' : '20px 34px', pointerEvents: 'none',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: isMobile ? 8 : 11 }}>
          {logoWhite && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={logoWhite} alt="Company logo"
              style={{ height: isMobile ? 20 : 26, width: 'auto' }}
            />
          )}
          {xsquaredLogo && !isMobile && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={xsquaredLogo} alt="Xsquared"
              style={{ height: 20, width: 'auto', borderLeft: '1px solid rgba(246,243,237,0.18)', paddingLeft: 10 }}
            />
          )}
        </div>
      </header>

      {/* ── Left slide navigation (desktop) ───────────────────── */}
      {!isMobile && (
      <nav
        className="nava-slider-nav"
        style={{
          position: 'absolute', left: 34, top: '50%', transform: 'translateY(-50%)',
          zIndex: 20, display: 'flex', flexDirection: 'column', gap: 26,
          pointerEvents: 'auto',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {projects.map((project, i) => {
          const active = i === activeIdx
          return (
            <div
              key={project.id}
              onClick={() => goToSlideRef.current(i)}
              style={{ cursor: 'pointer', maxWidth: 172 }}
            >
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 6 }}>
                <span style={{
                  fontFamily: 'var(--font-body)', fontWeight: 700,
                  fontSize: 9, letterSpacing: '0.2em', textTransform: 'uppercase',
                  color: active ? 'rgba(246,243,237,0.9)' : 'rgba(246,243,237,0.3)',
                  transition: 'color .4s',
                  flexShrink: 0,
                }}>
                  {String(i + 1).padStart(2, '0')}
                </span>
                <span style={{
                  fontFamily: 'var(--font-body)', fontWeight: active ? 500 : 300,
                  fontSize: 11, letterSpacing: '0.1em', textTransform: 'uppercase',
                  color: active ? 'rgba(246,243,237,0.82)' : 'rgba(246,243,237,0.28)',
                  transition: 'color .4s', lineHeight: 1.35,
                }}>
                  {project.name}
                </span>
              </div>
              <div style={{
                height: 1, width: '100%',
                background: 'rgba(246,243,237,0.1)', overflow: 'hidden',
              }}>
                <div
                  ref={(el) => { progressFillRefs.current[i] = el }}
                  style={{ height: '100%', width: '0%', background: 'var(--indian-red)', opacity: 0 }}
                />
              </div>
            </div>
          )
        })}
      </nav>
      )}

      {/* ── Title + description ───────────────────────────────── */}
      <div
        className="nava-slider-content"
        style={{
          position: 'absolute',
          bottom: isMobile ? 150 : 89,
          left: isMobile ? 16 : 230,
          right: isMobile ? 16 : 89,
          zIndex: 20, pointerEvents: 'none',
        }}
      >
        <div
          ref={titleRef}
          style={{
            fontFamily: 'var(--font-display)', fontWeight: 700,
            fontSize: isMobile ? 'clamp(38px, 11vw, 60px)' : 'clamp(44px, 7vw, 108px)',
            textTransform: 'uppercase', lineHeight: 0.9,
            color: '#F6F3ED', letterSpacing: 0,
            marginBottom: 'var(--s-4)', minHeight: '1em',
          }}
        />
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        <p
          ref={descRef as React.RefObject<HTMLParagraphElement>}
          style={{
            fontFamily: 'var(--font-body)', fontWeight: 300,
            fontSize: isMobile ? 14 : 'clamp(14px, 1.3vw, 17px)', lineHeight: 1.7,
            color: 'rgba(246,243,237,0.62)', maxWidth: '44ch', margin: 0,
            ...(isMobile && {
              display: '-webkit-box',
              WebkitLineClamp: 3,
              WebkitBoxOrient: 'vertical' as const,
              overflow: 'hidden',
            }),
          }}
        />
      </div>

      {/* ── Mobile bottom project switcher ────────────────────── */}
      {isMobile && (
        <div
          style={{
            position: 'absolute',
            bottom: 'calc(20px + env(safe-area-inset-bottom))',
            left: 16, right: 16, zIndex: 25,
            display: 'flex', flexDirection: 'column', gap: 16,
            pointerEvents: 'auto',
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Segmented slider bar — one segment per project, active fill slides over time */}
          {projects.length > 1 && (
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end' }}>
              {projects.map((project, i) => {
                const active = i === activeIdx
                return (
                  <div
                    key={project.id}
                    onClick={() => goToSlideRef.current(i)}
                    style={{ cursor: 'pointer', flex: 1, minWidth: 0 }}
                  >
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 8 }}>
                      <span style={{
                        fontFamily: 'var(--font-body)', fontWeight: 700,
                        fontSize: 9, letterSpacing: '0.2em', textTransform: 'uppercase',
                        color: active ? 'rgba(246,243,237,0.9)' : 'rgba(246,243,237,0.3)',
                        transition: 'color .4s', flexShrink: 0,
                      }}>
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <span style={{
                        fontFamily: 'var(--font-body)', fontWeight: active ? 500 : 300,
                        fontSize: 11, letterSpacing: '0.08em', textTransform: 'uppercase',
                        color: active ? 'rgba(246,243,237,0.85)' : 'rgba(246,243,237,0.3)',
                        transition: 'color .4s', whiteSpace: 'nowrap',
                        overflow: 'hidden', textOverflow: 'ellipsis',
                      }}>
                        {project.name}
                      </span>
                    </div>
                    <div style={{ height: 4, width: '100%', borderRadius: 999, background: 'rgba(246,243,237,0.18)', overflow: 'hidden' }}>
                      <div
                        ref={(el) => { progressFillRefs.current[i] = el }}
                        style={{ height: '100%', width: '0%', borderRadius: 999, background: 'var(--indian-red)', opacity: 0 }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          )}

          {/* Explicit Enter project CTA — resolves the tap-to-enter ambiguity */}
          <button
            onClick={() => router.push(`/${projects[activeIdx].slug}`)}
            style={{
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 10,
              width: '100%', padding: '15px 20px',
              fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 15,
              letterSpacing: '0.08em', textTransform: 'uppercase',
              background: 'rgba(246,243,237,0.95)', color: 'var(--ink)',
              border: 'none', borderRadius: 4, cursor: 'pointer',
            }}
          >
            Enter project
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      )}

      {/* ── Slide counter ────────────────────────────────────── */}
      {!isMobile && (
        <div style={{
          position: 'absolute', bottom: 89, right: 34,
          zIndex: 20, pointerEvents: 'none',
          display: 'flex', alignItems: 'baseline', gap: 5,
          fontFamily: 'var(--font-body)',
        }}>
          <span style={{ fontSize: 22, fontWeight: 500, color: 'rgba(246,243,237,0.9)' }}>
            {String(activeIdx + 1).padStart(2, '0')}
          </span>
          <span style={{ fontSize: 11, color: 'rgba(246,243,237,0.3)' }}>/</span>
          <span style={{ fontSize: 13, color: 'rgba(246,243,237,0.4)' }}>
            {String(projects.length).padStart(2, '0')}
          </span>
        </div>
      )}

    </div>
  )
}
