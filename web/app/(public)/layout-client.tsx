'use client'

import dynamic from 'next/dynamic'

// Code-split: popup (and its OTP/Supabase deps) loads in its own chunk after
// hydration instead of inflating the critical bundle of every public page.
// It is invisible until its 1.5s auto-open timer fires, so nothing changes visually.
const EntryPopup = dynamic(() => import('@/components/forms/EntryPopup'), { ssr: false })

export default function PublicLayoutClient() {
  return <EntryPopup />
}
