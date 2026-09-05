'use client'

import { useCallback, useEffect, useRef } from 'react'

// Cloudflare Turnstile widget. Renders only when NEXT_PUBLIC_TURNSTILE_SITE_KEY is
// set; otherwise it renders nothing and the server-side verifier is skipped too, so
// the forms keep working until keys are provisioned. onToken fires with the solved
// token (or '' on error/expiry).

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY

interface TurnstileWindow extends Window {
  turnstile?: {
    render: (el: HTMLElement, opts: Record<string, unknown>) => string
    remove: (id: string) => void
  }
}

export default function Turnstile({ onToken }: { onToken: (token: string) => void }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const widgetIdRef = useRef<string | null>(null)
  const onTokenRef = useRef(onToken)
  onTokenRef.current = onToken

  const render = useCallback(() => {
    const w = window as TurnstileWindow
    if (!SITE_KEY || !containerRef.current || !w.turnstile || widgetIdRef.current) return
    widgetIdRef.current = w.turnstile.render(containerRef.current, {
      sitekey: SITE_KEY,
      callback: (token: string) => onTokenRef.current(token),
      'error-callback': () => onTokenRef.current(''),
      'expired-callback': () => onTokenRef.current(''),
    })
  }, [])

  useEffect(() => {
    if (!SITE_KEY) return
    const w = window as TurnstileWindow

    if (w.turnstile) {
      render()
      return
    }

    const scriptId = 'cf-turnstile-script'
    let poll: ReturnType<typeof setInterval> | null = null

    if (!document.getElementById(scriptId)) {
      const s = document.createElement('script')
      s.id = scriptId
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      s.async = true
      s.defer = true
      s.onload = render
      document.head.appendChild(s)
    } else {
      poll = setInterval(() => {
        if ((window as TurnstileWindow).turnstile) {
          if (poll) clearInterval(poll)
          render()
        }
      }, 200)
      setTimeout(() => poll && clearInterval(poll), 10000)
    }

    return () => {
      if (poll) clearInterval(poll)
    }
  }, [render])

  if (!SITE_KEY) return null
  return <div ref={containerRef} className="my-2" />
}
