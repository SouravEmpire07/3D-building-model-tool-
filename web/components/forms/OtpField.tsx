'use client'

import { useState, useRef } from 'react'
import { createBrowserClient } from '@/lib/supabase/client'
import PhoneInput from './PhoneInput'

type OtpState = 'IDLE' | 'SENDING' | 'SENT' | 'VERIFYING' | 'VERIFIED' | 'ERROR'

interface Props {
  onVerified: (accessToken: string, phone: string) => void
}

export default function OtpField({ onVerified }: Props) {
  const [state, setState] = useState<OtpState>('IDLE')
  const [phone, setPhone] = useState('')
  const [code, setCode] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const codeInputRef = useRef<HTMLInputElement>(null)

  const isPhoneValid = phone.length === 13 // +91 + 10 digits

  async function handleSendOtp() {
    if (!isPhoneValid) return
    setState('SENDING')
    setErrorMsg('')

    const supabase = createBrowserClient()
    const { error } = await supabase.auth.signInWithOtp({ phone })

    if (error) {
      setState('ERROR')
      setErrorMsg(error.message || 'Failed to send OTP. Please try again.')
      return
    }

    setState('SENT')
    setTimeout(() => codeInputRef.current?.focus(), 100)
  }

  async function handleVerify() {
    if (code.length !== 6) return
    setState('VERIFYING')
    setErrorMsg('')

    const supabase = createBrowserClient()
    const { data, error } = await supabase.auth.verifyOtp({
      phone,
      token: code,
      type: 'sms',
    })

    if (error || !data.session) {
      setState('ERROR')
      setErrorMsg(
        error?.message === 'Token has expired or is invalid'
          ? 'Incorrect code or code has expired. Please try again.'
          : error?.message || 'Verification failed. Please try again.'
      )
      // Return to SENT so user can re-enter code
      setTimeout(() => {
        setState('SENT')
        setCode('')
      }, 2000)
      return
    }

    setState('VERIFIED')
    onVerified(data.session.access_token, phone)
  }

  function handleRetry() {
    setState('IDLE')
    setCode('')
    setErrorMsg('')
  }

  return (
    <div className="space-y-3">
      {/* Phone input — shown until SENT+ */}
      {(state === 'IDLE' || state === 'SENDING' || state === 'ERROR') && (
        <div className="space-y-2">
          <label className="text-sm font-medium text-neutral-700">Phone number</label>
          <PhoneInput
            value={phone}
            onChange={setPhone}
            disabled={state === 'SENDING'}
          />
          <button
            onClick={handleSendOtp}
            disabled={!isPhoneValid || state === 'SENDING'}
            style={{ width: '100%', padding: '11px 24px', background: 'var(--forest-deep)', color: '#fff', border: 'none', borderRadius: 4, fontFamily: 'var(--font-body)', fontWeight: 500, fontSize: 14, cursor: 'pointer', opacity: (!isPhoneValid || state === 'SENDING') ? 0.4 : 1, transition: 'background .18s' }}
          >
            {state === 'SENDING' ? 'Sending…' : 'Send OTP'}
          </button>
        </div>
      )}

      {/* OTP code input — shown from SENT onwards */}
      {(state === 'SENT' || state === 'VERIFYING') && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <label className="text-sm font-medium text-neutral-700">
              Enter 6-digit code
            </label>
            <button
              onClick={handleRetry}
              className="text-xs text-neutral-400 hover:text-neutral-700 underline transition-colors"
            >
              Change number
            </button>
          </div>
          <p className="text-xs text-neutral-400">
            Sent to{' '}
            <span className="font-medium text-neutral-600">{phone}</span>
          </p>
          <input
            ref={codeInputRef}
            type="text"
            inputMode="numeric"
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            disabled={state === 'VERIFYING'}
            placeholder="• • • • • •"
            maxLength={6}
            className="w-full px-4 py-2.5 rounded-lg text-center text-xl tracking-[0.5em] font-mono disabled:opacity-60 transition-shadow"
            style={{ border: '1px solid var(--n-300)', color: 'var(--ink)', background: 'var(--surface)' }}
            onFocus={(e) => { (e.target as HTMLElement).style.outline = 'none'; (e.target as HTMLElement).style.boxShadow = 'var(--ring)'; (e.target as HTMLElement).style.borderColor = 'var(--forest-green)' }}
            onBlur={(e) => { (e.target as HTMLElement).style.boxShadow = ''; (e.target as HTMLElement).style.borderColor = 'var(--n-300)' }}
          />
          <button
            onClick={handleVerify}
            disabled={code.length !== 6 || state === 'VERIFYING'}
            style={{ width: '100%', padding: '11px 24px', background: 'var(--forest-deep)', color: '#fff', border: 'none', borderRadius: 4, fontFamily: 'var(--font-body)', fontWeight: 500, fontSize: 14, cursor: 'pointer', opacity: (code.length !== 6 || state === 'VERIFYING') ? 0.4 : 1, transition: 'background .18s' }}
          >
            {state === 'VERIFYING' ? 'Verifying…' : 'Verify'}
          </button>
          <button
            onClick={handleSendOtp}
            disabled={state === 'VERIFYING'}
            className="w-full text-xs text-neutral-400 hover:text-neutral-600 underline transition-colors"
          >
            Resend OTP
          </button>
        </div>
      )}

      {/* Error message */}
      {errorMsg && (
        <p className="text-xs text-red-600 bg-red-50 px-3 py-2 rounded-lg">{errorMsg}</p>
      )}

      {/* Verified state */}
      {state === 'VERIFIED' && (
        <div className="flex items-center gap-2 text-green-700 text-sm bg-green-50 px-3 py-2 rounded-lg">
          <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
          Phone verified
        </div>
      )}
    </div>
  )
}
