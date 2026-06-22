'use client'

import { useEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { gsap } from 'gsap'
import PhoneInput from './PhoneInput'
import Turnstile from './Turnstile'
import { getDeviceId } from '@/lib/device-id'

type FormState = 'FORM' | 'SUBMITTING' | 'DONE'

const SESSION_KEY = 'popup_shown'
const CAPTCHA_REQUIRED = !!process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY

export default function EntryPopup() {
  const pathname = usePathname()
  const [visible, setVisible] = useState(false)
  const [formState, setFormState] = useState<FormState>('FORM')
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [jobTitle, setJobTitle] = useState('')
  const [submitError, setSubmitError] = useState('')
  const overlayRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const [isMobile, setIsMobile] = useState(false)
  const [captchaToken, setCaptchaToken] = useState('')
  const deviceIdRef = useRef<string>('')

  // +91 + 10 digits
  const isPhoneValid = phone.length === 13

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)')
    const update = () => setIsMobile(mq.matches)
    update()
    mq.addEventListener('change', update)
    return () => mq.removeEventListener('change', update)
  }, [])

  // Capture a stable device id for anti-abuse (cookie-independent).
  useEffect(() => {
    getDeviceId().then((id) => {
      deviceIdRef.current = id
    })
  }, [])

  // Auto-open (session-gated). Hold off longer on mobile so the map is seen first.
  // Re-evaluated per route so a visitor who lands on a 404 first still gets the
  // popup once they reach a real page.
  useEffect(() => {
    if (sessionStorage.getItem(SESSION_KEY)) return
    const mobile = window.matchMedia('(max-width: 767px)').matches
    const timer = setTimeout(() => {
      // Never open on a not-found page — app/not-found.tsx marks <html> with
      // data-not-found (the (public) layout, and this popup, still wrap the 404).
      if (document.documentElement.hasAttribute('data-not-found')) return
      setVisible(true)
      // Mark shown the moment it auto-opens, so a reload or page navigation
      // won't pop it a second time — one auto-open per session.
      sessionStorage.setItem(SESSION_KEY, 'true')
    }, mobile ? 4000 : 1500)
    return () => clearTimeout(timer)
  }, [pathname])

  // Triggered by "Request callback" button in map topbar
  useEffect(() => {
    const handler = () => setVisible(true)
    window.addEventListener('open-entry-popup', handler)
    return () => window.removeEventListener('open-entry-popup', handler)
  }, [])

  useEffect(() => {
    if (!visible || !overlayRef.current || !cardRef.current) return
    gsap.fromTo(overlayRef.current, { opacity: 0 }, { opacity: 1, duration: 0.25 })
    gsap.fromTo(
      cardRef.current,
      { opacity: 0, y: isMobile ? '100%' : 14, scale: isMobile ? 1 : 0.98 },
      { opacity: 1, y: 0, scale: 1, duration: isMobile ? 0.34 : 0.3, ease: 'power2.out', delay: 0.05 }
    )
  }, [visible, isMobile])

  function dismiss() {
    if (!overlayRef.current || !cardRef.current) { close(); return }
    gsap.to(cardRef.current, { opacity: 0, y: isMobile ? '100%' : 10, scale: isMobile ? 1 : 0.98, duration: 0.22, ease: 'power2.in' })
    gsap.to(overlayRef.current, { opacity: 0, duration: 0.25, delay: 0.1, onComplete: close })
  }

  function close() {
    sessionStorage.setItem(SESSION_KEY, 'true')
    setVisible(false)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim() || !isPhoneValid) return
    if (CAPTCHA_REQUIRED && !captchaToken) {
      setSubmitError('Please complete the verification check.')
      return
    }
    setFormState('SUBMITTING')
    setSubmitError('')

    try {
      const res = await fetch('/api/leads/callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          phone,
          job_title: jobTitle.trim() || undefined,
          device_id: deviceIdRef.current,
          captcha_token: captchaToken,
        }),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || 'Submission failed')
      }

      setFormState('DONE')
      setTimeout(dismiss, 2000)
    } catch (err) {
      const code = err instanceof Error ? err.message : ''
      setSubmitError(
        code === 'rate_limited'
          ? 'You have reached the limit for now. Please try again later.'
          : code === 'captcha_failed'
            ? 'Verification failed. Please complete the check and retry.'
            : 'Something went wrong. Please try again.'
      )
      setFormState('FORM')
    }
  }

  if (!visible) return null

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4"
      style={{ background: 'rgba(22,19,15,0.40)', backdropFilter: 'blur(4px)' }}
      onClick={(e) => { if (e.target === e.currentTarget) dismiss() }}
    >
      <div
        ref={cardRef}
        style={{ width: '100%', maxWidth: isMobile ? '100%' : 420, borderRadius: isMobile ? '16px 16px 0 0' : 8, overflow: 'hidden', boxShadow: 'var(--shadow-lg)', background: 'var(--surface)' }}
        role="dialog"
        aria-modal="true"
        aria-label="Request a callback"
      >
        {/* Header — Forest Green */}
        <div style={{ position: 'relative', background: 'var(--forest-green)', color: '#fff', padding: isMobile ? '26px 22px 30px' : '34px 34px 38px' }}>
          <button
            onClick={dismiss}
            aria-label="Close"
            style={{ position: 'absolute', top: 14, right: 14, width: 34, height: 34, borderRadius: '50%', border: 'none', background: 'rgba(255,255,255,.18)', color: '#fff', cursor: 'pointer', fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            ✕
          </button>
          <h2 style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: isMobile ? 'var(--t-h2)' : 'var(--t-h1)', lineHeight: 0.98, margin: 0, textTransform: 'uppercase' }}>
            Talk to a<br />plot advisor
          </h2>
          <p style={{ margin: '8px 0 0', opacity: 0.85, fontSize: 14, fontFamily: 'var(--font-body)', fontWeight: 300 }}>
            Leave your number — we&apos;ll call back within the hour. No spam, ever.
          </p>
          {/* Spectrum bar */}
          <div style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 5, background: 'var(--spectrum)' }} />
        </div>

        {/* Body */}
        <div style={{ padding: isMobile ? '24px 22px calc(24px + env(safe-area-inset-bottom))' : '34px' }}>
          {(formState === 'FORM' || formState === 'SUBMITTING') && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label style={{ display: 'block', fontFamily: 'var(--font-body)', fontSize: 14, fontWeight: 500, color: 'var(--n-600)', marginBottom: 8 }}>
                  Your name <span style={{ color: 'var(--indian-red)' }}>*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full name"
                  required
                  style={{ width: '100%', fontFamily: 'var(--font-body)', fontSize: 16, fontWeight: 300, color: 'var(--ink)', background: 'var(--surface)', border: '1px solid var(--n-300)', borderRadius: 4, padding: '12px 14px', transition: 'border-color .15s, box-shadow .15s', boxSizing: 'border-box' }}
                  onFocus={(e) => { e.target.style.borderColor = 'var(--forest-green)'; e.target.style.boxShadow = 'var(--ring)'; e.target.style.outline = 'none' }}
                  onBlur={(e) => { e.target.style.borderColor = 'var(--n-300)'; e.target.style.boxShadow = '' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontFamily: 'var(--font-body)', fontSize: 14, fontWeight: 500, color: 'var(--n-600)', marginBottom: 8 }}>
                  Phone number <span style={{ color: 'var(--indian-red)' }}>*</span>
                </label>
                <PhoneInput
                  value={phone}
                  onChange={setPhone}
                  disabled={formState === 'SUBMITTING'}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontFamily: 'var(--font-body)', fontSize: 14, fontWeight: 500, color: 'var(--n-600)', marginBottom: 8 }}>
                  Job role <span style={{ color: 'var(--n-400)' }}>(optional)</span>
                </label>
                <input
                  type="text"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="e.g. Software Engineer"
                  style={{ width: '100%', fontFamily: 'var(--font-body)', fontSize: 16, fontWeight: 300, color: 'var(--ink)', background: 'var(--surface)', border: '1px solid var(--n-300)', borderRadius: 4, padding: '12px 14px', transition: 'border-color .15s, box-shadow .15s', boxSizing: 'border-box' }}
                  onFocus={(e) => { e.target.style.borderColor = 'var(--forest-green)'; e.target.style.boxShadow = 'var(--ring)'; e.target.style.outline = 'none' }}
                  onBlur={(e) => { e.target.style.borderColor = 'var(--n-300)'; e.target.style.boxShadow = '' }}
                />
              </div>

              <Turnstile onToken={setCaptchaToken} />

              {submitError && (
                <p style={{ fontSize: 12, color: 'var(--indian-red)', background: 'color-mix(in srgb, var(--indian-red) 10%, #fff)', padding: '8px 12px', borderRadius: 4 }}>{submitError}</p>
              )}

              <button
                type="submit"
                disabled={formState === 'SUBMITTING' || !name.trim() || !isPhoneValid || (CAPTCHA_REQUIRED && !captchaToken)}
                style={{ width: '100%', padding: '14px 24px', background: 'var(--forest-deep)', color: '#fff', border: 'none', borderRadius: 4, fontFamily: 'var(--font-body)', fontWeight: 500, fontSize: 16, cursor: 'pointer', opacity: (formState === 'SUBMITTING' || !name.trim() || !isPhoneValid) ? 0.4 : 1, transition: 'background .18s' }}
              >
                {formState === 'SUBMITTING' ? 'Submitting…' : 'Request callback'}
              </button>
            </form>
          )}

          {formState === 'DONE' && (
            <div style={{ padding: '24px 0', textAlign: 'center' }}>
              <div style={{ width: 48, height: 48, borderRadius: '50%', background: 'color-mix(in srgb, var(--forest-green) 14%, #fff)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px' }}>
                <svg width="24" height="24" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} style={{ color: 'var(--forest-deep)' }}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <p style={{ fontFamily: 'var(--font-body)', fontWeight: 500, color: 'var(--ink)', margin: '0 0 8px' }}>We&apos;ll call you shortly!</p>
              <p style={{ fontFamily: 'var(--font-body)', fontSize: 14, color: 'var(--n-500)', margin: 0 }}>Our team will reach out to {phone}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
