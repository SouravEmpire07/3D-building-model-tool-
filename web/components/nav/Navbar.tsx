'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'

export default function Navbar() {
  const [scrolled, setScrolled] = useState(false)
  const navRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 60)
    }
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  return (
    <nav
      ref={navRef}
      className={`fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-3 sm:px-4 md:px-10 h-14 md:h-16 transition-all duration-300 ${
        scrolled ? 'bg-white/95 backdrop-blur-sm shadow-sm' : 'bg-transparent'
      }`}
    >
      <Link
        href="/"
        className={`text-sm md:text-lg font-light tracking-[0.3em] uppercase transition-colors duration-300 ${
          scrolled ? 'text-neutral-900' : 'text-white'
        }`}
      >
        NAVA
      </Link>

      <div className="flex items-center gap-3 md:gap-6">
        <span
          className={`text-xs tracking-widest uppercase transition-colors duration-300 hidden sm:inline ${
            scrolled ? 'text-neutral-500' : 'text-white/60'
          }`}
        >
          by Xsquared
        </span>
      </div>
    </nav>
  )
}
