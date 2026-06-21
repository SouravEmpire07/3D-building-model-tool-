'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createBrowserClient } from '@/lib/supabase/client'

type Step = 'email' | 'otp' | 'password'

export default function AdminForgotPasswordPage() {
  const router = useRouter()
  const [step, setStep] = useState<Step>('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  // Step 1: send the recovery OTP. Supabase returns success even for unknown
  // emails (no account enumeration), so we always advance to the code screen.
  async function handleEmail(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)
    const supabase = createBrowserClient()
    const { error: err } = await supabase.auth.resetPasswordForEmail(email)
    setLoading(false)
    if (err) {
      setError(err.message)
      return
    }
    setStep('otp')
  }

  // Step 2: verify the recovery OTP. A correct code creates a short-lived recovery
  // session that authorises the password change in step 3.
  async function handleOtp(e: React.FormEvent) {
    e.preventDefault()
    if (code.length !== 6) return
    setError(null)
    setLoading(true)
    const supabase = createBrowserClient()
    const { error: err } = await supabase.auth.verifyOtp({
      email,
      token: code,
      type: 'recovery',
    })
    setLoading(false)
    if (err) {
      setError('Incorrect or expired code. Please try again.')
      setCode('')
      return
    }
    setStep('password')
  }

  // Step 3: set the new password, then drop the recovery session and return to login.
  async function handlePassword(e: React.FormEvent) {
    e.preventDefault()
    if (password.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }
    if (password !== confirm) {
      setError('Passwords do not match.')
      return
    }
    setError(null)
    setLoading(true)
    const supabase = createBrowserClient()
    const { error: err } = await supabase.auth.updateUser({ password })
    if (err) {
      setError(err.message)
      setLoading(false)
      return
    }
    await supabase.auth.signOut()
    router.push('/admin/login')
    router.refresh()
  }

  async function handleResend() {
    setError(null)
    setLoading(true)
    const supabase = createBrowserClient()
    const { error: err } = await supabase.auth.resetPasswordForEmail(email)
    setLoading(false)
    if (err) setError(err.message)
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="w-full max-w-sm">
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-8">
          {step === 'email' && (
            <>
              <h1 className="text-xl font-semibold text-gray-900 mb-1">Reset password</h1>
              <p className="text-sm text-gray-400 mb-6">
                Enter your admin email — we&apos;ll send a verification code.
              </p>
              <form onSubmit={handleEmail} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="email"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
                  />
                </div>
                {error && <p className="text-sm text-red-600">{error}</p>}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2 px-4 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {loading ? 'Sending…' : 'Send code'}
                </button>
              </form>
            </>
          )}

          {step === 'otp' && (
            <>
              <h1 className="text-xl font-semibold text-gray-900 mb-1">Enter verification code</h1>
              <p className="text-sm text-gray-400 mb-6">
                We sent a 6-digit code to <span className="text-gray-600">{email}</span>.
              </p>
              <form onSubmit={handleOtp} className="space-y-4">
                <input
                  type="text"
                  inputMode="numeric"
                  autoFocus
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-center text-lg tracking-[0.4em] font-mono focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
                />
                {error && <p className="text-sm text-red-600">{error}</p>}
                <button
                  type="submit"
                  disabled={code.length !== 6 || loading}
                  className="w-full py-2 px-4 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {loading ? 'Verifying…' : 'Verify'}
                </button>
              </form>
              <div className="mt-4 flex items-center justify-between text-xs">
                <button
                  onClick={() => {
                    setStep('email')
                    setCode('')
                    setError(null)
                  }}
                  className="text-gray-400 hover:text-gray-700 underline transition-colors"
                >
                  Back
                </button>
                <button
                  onClick={handleResend}
                  disabled={loading}
                  className="text-gray-400 hover:text-gray-700 underline transition-colors disabled:opacity-50"
                >
                  Resend code
                </button>
              </div>
            </>
          )}

          {step === 'password' && (
            <>
              <h1 className="text-xl font-semibold text-gray-900 mb-1">Set a new password</h1>
              <p className="text-sm text-gray-400 mb-6">Choose a new password for {email}.</p>
              <form onSubmit={handlePassword} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">New password</label>
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="new-password"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Confirm password</label>
                  <input
                    type="password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    required
                    autoComplete="new-password"
                    className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-gray-900 focus:border-transparent"
                  />
                </div>
                {error && <p className="text-sm text-red-600">{error}</p>}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2 px-4 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                >
                  {loading ? 'Saving…' : 'Update password'}
                </button>
              </form>
            </>
          )}

          <div className="mt-6 text-center">
            <Link href="/admin/login" className="text-xs text-gray-400 hover:text-gray-700 underline transition-colors">
              ← Back to login
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
