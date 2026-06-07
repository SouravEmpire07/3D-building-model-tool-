'use client'

import { useEffect, useRef, useState } from 'react'
import { gsap } from 'gsap'
import OtpField from './OtpField'

type FormState = 'OTP' | 'DETAILS' | 'SUBMITTING' | 'DONE'

const SESSION_KEY = 'popup_shown'

export default function EntryPopup() {
  const [visible, setVisible] = useState(false)
  const [formState, setFormState] = useState<FormState>('OTP')
  const [verificationToken, setVerificationToken] = useState('')
  const [verifiedPhone, setVerifiedPhone] = useState('')
  const [name, setName] = useState('')
  const [jobTitle, setJobTitle] = useState('')
  const [submitError, setSubmitError] = useState('')
  const overlayRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (sessionStorage.getItem(SESSION_KEY)) return

    const timer = setTimeout(() => {
      setVisible(true)
    }, 1500)

    return () => clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (!visible || !overlayRef.current || !cardRef.current) return

    gsap.fromTo(overlayRef.current, { opacity: 0 }, { opacity: 1, duration: 0.25 })
    gsap.fromTo(
      cardRef.current,
      { opacity: 0, y: 24, scale: 0.97 },
      { opacity: 1, y: 0, scale: 1, duration: 0.35, ease: 'power2.out', delay: 0.1 }
    )
  }, [visible])

  function dismiss() {
    if (!overlayRef.current || !cardRef.current) {
      close()
      return
    }
    gsap.to(cardRef.current, { opacity: 0, y: 16, scale: 0.97, duration: 0.2, ease: 'power2.in' })
    gsap.to(overlayRef.current, {
      opacity: 0,
      duration: 0.25,
      delay: 0.1,
      onComplete: close,
    })
  }

  function close() {
    sessionStorage.setItem(SESSION_KEY, 'true')
    setVisible(false)
  }

  function handleVerified(accessToken: string, phone: string) {
    setVerificationToken(accessToken)
    setVerifiedPhone(phone)
    setFormState('DETAILS')
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return

    setFormState('SUBMITTING')
    setSubmitError('')

    try {
      const res = await fetch('/api/leads/callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          phone: verifiedPhone,
          verification_token: verificationToken,
          job_title: jobTitle.trim() || undefined,
        }),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || 'Submission failed')
      }

      setFormState('DONE')
      setTimeout(dismiss, 2000)
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
      setFormState('DETAILS')
    }
  }

  if (!visible) return null

  return (
    <div
      ref={overlayRef}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss()
      }}
    >
      <div
        ref={cardRef}
        className="w-full max-w-sm bg-white rounded-2xl shadow-2xl overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Request a callback"
      >
        {/* Header */}
        <div className="relative bg-neutral-900 px-6 pt-8 pb-6 text-white">
          <button
            onClick={dismiss}
            className="absolute top-4 right-4 p-1.5 rounded-full text-white/50 hover:text-white hover:bg-white/10 transition-colors"
            aria-label="Close"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
          <p className="text-xs tracking-widest uppercase text-white/50 mb-2">NAVA by Xsquared</p>
          <h2 className="text-xl font-light">Get a callback from our team</h2>
          <p className="text-sm text-white/60 mt-1">Verify your number to connect</p>
        </div>

        {/* Body */}
        <div className="px-6 py-5">
          {formState === 'OTP' && (
            <OtpField onVerified={handleVerified} />
          )}

          {(formState === 'DETAILS' || formState === 'SUBMITTING') && (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex items-center gap-2 text-green-700 text-xs bg-green-50 px-3 py-2 rounded-lg mb-1">
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
                {verifiedPhone} verified
              </div>

              <div>
                <label className="text-sm font-medium text-neutral-700 block mb-1.5">
                  Your name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full name"
                  required
                  className="w-full px-3 py-2.5 border border-neutral-300 rounded-lg text-sm text-neutral-900 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-neutral-900 focus:border-transparent transition-shadow"
                />
              </div>

              <div>
                <label className="text-sm text-neutral-500 block mb-1.5">
                  Job title <span className="text-neutral-400">(optional)</span>
                </label>
                <input
                  type="text"
                  value={jobTitle}
                  onChange={(e) => setJobTitle(e.target.value)}
                  placeholder="e.g. Software Engineer"
                  className="w-full px-3 py-2.5 border border-neutral-300 rounded-lg text-sm text-neutral-900 placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-neutral-900 focus:border-transparent transition-shadow"
                />
              </div>

              {submitError && (
                <p className="text-xs text-red-600 bg-red-50 px-3 py-2 rounded-lg">{submitError}</p>
              )}

              <button
                type="submit"
                disabled={formState === 'SUBMITTING' || !name.trim()}
                className="w-full py-3 bg-neutral-900 text-white text-sm rounded-lg hover:bg-neutral-700 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {formState === 'SUBMITTING' ? 'Submitting…' : 'Request callback'}
              </button>
            </form>
          )}

          {formState === 'DONE' && (
            <div className="py-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-green-100 flex items-center justify-center mx-auto">
                <svg className="w-6 h-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </div>
              <p className="font-medium text-neutral-900">We'll call you shortly!</p>
              <p className="text-sm text-neutral-500">Our team will reach out to {verifiedPhone}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
