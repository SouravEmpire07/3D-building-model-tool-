'use client'

import { useEffect } from 'react'
import dynamic from 'next/dynamic'
import Lenis from '@studio-freight/lenis'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

// Code-split: popup (and its OTP/Supabase deps) loads in its own chunk after
// hydration instead of inflating the critical bundle of every public page.
// It is invisible until its 1.5s auto-open timer fires, so nothing changes visually.
const EntryPopup = dynamic(() => import('@/components/forms/EntryPopup'), { ssr: false })

gsap.registerPlugin(ScrollTrigger)

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const lenis = new Lenis()

    lenis.on('scroll', ScrollTrigger.update)

    const tickerFn = (time: number) => { lenis.raf(time * 1000) }
    gsap.ticker.add(tickerFn)
    gsap.ticker.lagSmoothing(0)

    return () => {
      lenis.destroy()
      gsap.ticker.remove(tickerFn)
    }
  }, [])

  return (
    <>
      <main>{children}</main>
      <EntryPopup />
    </>
  )
}
