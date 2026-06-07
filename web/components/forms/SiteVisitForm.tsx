'use client'

import { useState, useRef, useEffect } from 'react'
import { gsap } from 'gsap'
import OtpField from './OtpField'

type TimeSlot = 'morning' | 'afternoon' | 'evening'
type FormState = 'idle' | 'submitting' | 'success' | 'error'

interface Props {
  projectId: string | null
  phaseId: string | null
  plotId: string | null
  trigger?: React.ReactNode
}

const TIME_SLOTS: { value: TimeSlot; label: string }[] = [
  { value: 'morning', label: 'Morning (9am – 12pm)' },
  { value: 'afternoon', label: 'Afternoon (12pm – 4pm)' },
  { value: 'evening', label: 'Evening (4pm – 7pm)' },
]

export default function SiteVisitForm({ projectId, phaseId, plotId, trigger }: Props) {
  const [isOpen, setIsOpen] = useState(false)
  const overlayRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  // Verified phone token
  const [verificationToken, setVerificationToken] = useState<string | null>(null)
  const [verifiedPhone, setVerifiedPhone] = useState<string | null>(null)

  // Form fields
  const [name, setName] = useState('')
  const [preferredDate, setPreferredDate] = useState('')
  const [timeSlot, setTimeSlot] = useState<TimeSlot>('morning')
  const [formState, setFormState] = useState<FormState>('idle')
  const [errorMsg, setErrorMsg] = useState('')

  // Minimum date = today
  const today = new Date().toISOString().split('T')[0]

  function open() {
    setIsOpen(true)
  }

  function close() {
    if (!panelRef.current || !overlayRef.current) { setIsOpen(false); return }
    gsap.to(panelRef.current, { y: '100%', duration: 0.3, ease: 'power2.in' })
    gsap.to(overlayRef.current, {
      opacity: 0,
      duration: 0.3,
      onComplete: () => setIsOpen(false),
    })
  }

  // Animate in on open
  useEffect(() => {
    if (!isOpen || !panelRef.current || !overlayRef.current) return
    gsap.fromTo(overlayRef.current, { opacity: 0 }, { opacity: 1, duration: 0.25 })
    gsap.fromTo(panelRef.current, { y: '100%' }, { y: 0, duration: 0.35, ease: 'power2.out' })
  }, [isOpen])

  // Escape key
  useEffect(() => {
    if (!isOpen) return
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') close() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen])

  function handleVerified(token: string, phone: string) {
    setVerificationToken(token)
    setVerifiedPhone(phone)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!verificationToken || !verifiedPhone) return
    if (!name.trim()) { setErrorMsg('Please enter your name.'); return }
    if (!preferredDate) { setErrorMsg('Please select a preferred date.'); return }

    setFormState('submitting')
    setErrorMsg('')

    try {
      const res = await fetch('/api/leads/site-visit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          phone: verifiedPhone,
          verification_token: verificationToken,
          preferred_date: preferredDate,
          preferred_time_slot: timeSlot,
          ...(projectId && { project_id: projectId }),
          ...(phaseId && { phase_id: phaseId }),
          ...(plotId && { plot_id: plotId }),
        }),
      })

      const json = await res.json()

      if (!res.ok || !json.success) {
        throw new Error(json.error ?? 'Submission failed')
      }

      setFormState('success')
    } catch (err) {
      setFormState('error')
      setErrorMsg(err instanceof Error ? err.message : 'Something went wrong. Please try again.')
    }
  }

  return (
    <>
      {/* Trigger */}
      <div onClick={open} className="cursor-pointer">
        {trigger ?? (
          <button className="w-full py-3 bg-neutral-900 text-white text-sm font-medium rounded-xl hover:bg-neutral-700 transition-colors">
            Book a Site Visit
          </button>
        )}
      </div>

      {/* Modal */}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center">
          {/* Backdrop */}
          <div
            ref={overlayRef}
            className="absolute inset-0 bg-black/50"
            onClick={close}
          />

          {/* Panel */}
          <div
            ref={panelRef}
            className="relative z-10 w-full max-w-md bg-white rounded-t-2xl md:rounded-2xl shadow-2xl max-h-[90vh] overflow-y-auto"
          >
            {/* Header */}
            <div className="sticky top-0 bg-white flex items-center justify-between px-5 pt-5 pb-4 border-b border-neutral-100">
              <h2 className="text-base font-semibold text-neutral-900">Book a Site Visit</h2>
              <button
                onClick={close}
                className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-neutral-100 transition-colors"
                aria-label="Close"
              >
                <svg className="w-4 h-4 text-neutral-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="px-5 py-5">
              {formState === 'success' ? (
                <div className="text-center py-8 space-y-3">
                  <div className="w-14 h-14 rounded-full bg-green-50 flex items-center justify-center mx-auto">
                    <svg className="w-7 h-7 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  </div>
                  <p className="text-base font-semibold text-neutral-900">Visit Booked!</p>
                  <p className="text-sm text-neutral-500">
                    Our team will reach out to confirm your visit details.
                  </p>
                  <button
                    onClick={close}
                    className="mt-2 text-sm text-neutral-500 underline hover:text-neutral-700 transition-colors"
                  >
                    Close
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-5">
                  {/* Step 1: Verify phone */}
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-neutral-400 uppercase tracking-widest">
                      Step 1 — Verify your number
                    </p>
                    <OtpField onVerified={handleVerified} />
                  </div>

                  {/* Step 2: Fill form (shown only after verification) */}
                  {verificationToken && (
                    <div className="space-y-4 pt-2 border-t border-neutral-100">
                      <p className="text-xs font-semibold text-neutral-400 uppercase tracking-widest">
                        Step 2 — Your details
                      </p>

                      <div className="space-y-1.5">
                        <label className="text-sm font-medium text-neutral-700">Your name</label>
                        <input
                          type="text"
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="Full name"
                          className="w-full px-3.5 py-2.5 border border-neutral-300 rounded-lg text-sm placeholder-neutral-400 focus:outline-none focus:ring-2 focus:ring-neutral-900 focus:border-transparent"
                          required
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-sm font-medium text-neutral-700">Preferred date</label>
                        <input
                          type="date"
                          value={preferredDate}
                          onChange={(e) => setPreferredDate(e.target.value)}
                          min={today}
                          className="w-full px-3.5 py-2.5 border border-neutral-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-neutral-900 focus:border-transparent"
                          required
                        />
                      </div>

                      <div className="space-y-1.5">
                        <label className="text-sm font-medium text-neutral-700">Preferred time</label>
                        <div className="grid grid-cols-3 gap-2">
                          {TIME_SLOTS.map(({ value, label }) => (
                            <button
                              key={value}
                              type="button"
                              onClick={() => setTimeSlot(value)}
                              className={`py-2 px-1 text-xs rounded-lg border transition-colors ${
                                timeSlot === value
                                  ? 'bg-neutral-900 text-white border-neutral-900'
                                  : 'bg-white text-neutral-600 border-neutral-300 hover:border-neutral-500'
                              }`}
                            >
                              {label.split(' ')[0]}
                            </button>
                          ))}
                        </div>
                        <p className="text-xs text-neutral-400">
                          {TIME_SLOTS.find((s) => s.value === timeSlot)?.label}
                        </p>
                      </div>

                      {errorMsg && (
                        <p className="text-xs text-red-600 bg-red-50 px-3 py-2 rounded-lg">{errorMsg}</p>
                      )}

                      <button
                        type="submit"
                        disabled={formState === 'submitting'}
                        className="w-full py-3 bg-neutral-900 text-white text-sm font-medium rounded-xl hover:bg-neutral-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {formState === 'submitting' ? 'Booking…' : 'Confirm Visit'}
                      </button>
                    </div>
                  )}
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
