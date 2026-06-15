'use client'

import { useEffect, useRef } from 'react'
import { gsap } from 'gsap'

export default function HeroSection() {
  const taglineRef = useRef<HTMLParagraphElement>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)
  const subtitleRef = useRef<HTMLParagraphElement>(null)
  const scrollRef = useRef<HTMLAnchorElement>(null)

  useEffect(() => {
    const tl = gsap.timeline({ defaults: { ease: 'power2.out' } })
    tl.from(taglineRef.current, { opacity: 0, y: -12, duration: 0.5 })
      .from(titleRef.current, { opacity: 0, y: 32, duration: 0.7 }, '-=0.2')
      .from(subtitleRef.current, { opacity: 0, y: 16, duration: 0.5 }, '-=0.3')
      .from(scrollRef.current, { opacity: 0, duration: 0.5 }, '-=0.1')
  }, [])

  return (
    <div className="relative z-10 flex flex-col items-center justify-center h-full px-4 sm:px-6 text-center text-white">
      <p ref={taglineRef} className="text-xs tracking-[0.35em] uppercase mb-3 sm:mb-5 opacity-60">
        Xsquared Developments
      </p>
      <h1 ref={titleRef} className="text-5xl sm:text-6xl md:text-7xl lg:text-8xl font-light tracking-tight mb-3 sm:mb-4">
        NAVA
      </h1>
      <p ref={subtitleRef} className="text-sm sm:text-base md:text-lg opacity-60 max-w-xs sm:max-w-sm leading-relaxed px-2">
        Premium plotted development — discover your future address
      </p>
      <a
        ref={scrollRef}
        href="#discover"
        className="mt-12 sm:mt-16 flex flex-col items-center gap-2 sm:gap-3 text-xs tracking-widest uppercase opacity-40 hover:opacity-80 transition-opacity"
      >
        <span>Explore projects</span>
        <svg
          className="w-4 h-4 animate-bounce"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={1.5}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </a>
    </div>
  )
}
