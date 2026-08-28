'use client'

import { useEffect, useState } from 'react'

/**
 * Fixed navbar. Transparent while the hero is on screen; once the visitor
 * scrolls it picks up a pine glass background so it reads over the paper
 * sections too.
 */
export default function MarketingNav({ demoUrl }: { demoUrl: string }) {
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <nav className={`mk-nav${scrolled ? ' is-scrolled' : ''}`} aria-label="Main">
      <a className="mk-logo" href="/">
        <b className="mk-word">book<i>sft</i></b>
        <span className="mk-logo-by">
          by
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/xploresft-logo-white.png" alt="XploreSFT" height={12} style={{ height: 12, width: 'auto', display: 'block' }} />
        </span>
      </a>
      <div className="mk-nav-links">
        <a href={demoUrl} data-secondary>Demo</a>
        <a href="#contact" className="mk-btn mk-btn--ghost">Talk to us</a>
      </div>
    </nav>
  )
}
