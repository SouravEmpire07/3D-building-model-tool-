'use client'

import { useEffect } from 'react'

// Rendered by app/not-found.tsx. Next.js keeps the (public) layout (and its entry
// popup) wrapping the not-found UI, so the popup can't tell it's on a 404 from the
// URL alone. This drops a marker on <html> that EntryPopup checks before opening,
// and removes it when navigating away to a real route.
export default function NotFoundMarker() {
  useEffect(() => {
    const el = document.documentElement
    el.setAttribute('data-not-found', '')
    return () => el.removeAttribute('data-not-found')
  }, [])
  return null
}
