'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserClient } from '@/lib/supabase/client'

// Admin 2FA management: enrol a TOTP authenticator (Google Authenticator, 1Password,
// Authy, …). Once a factor is verified, proxy.ts requires AAL2 for every admin page.
export default function AdminSecurityPage() {
  const router = useRouter()
  const supabaseRef = useRef(createBrowserClient())

  const [loaded, setLoaded] = useState(false)
  const [hasFactor, setHasFactor] = useState(false)
  const [enrolling, setEnrolling] = useState(false)
  const [factorId, setFactorId] = useState<string | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [secret, setSecret] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function refresh() {
    const { data } = await supabaseRef.current.auth.mfa.listFactors()
    setHasFactor(!!data?.totp?.some((f) => f.status === 'verified'))
    setLoaded(true)
  }

  useEffect(() => {
    refresh()
  }, [])

  async function startEnroll() {
    setError(null)
    setBusy(true)
    const supabase = supabaseRef.current
    // Remove any stale, never-verified factors so enroll() doesn't collide.
    const { data: list } = await supabase.auth.mfa.listFactors()
    for (const f of list?.all ?? []) {
      if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id })
    }
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp' })
    setBusy(false)
    if (error || !data) {
      setError(error?.message ?? 'Could not start enrollment.')
      return
    }
    setFactorId(data.id)
    setQr(data.totp.qr_code)
    setSecret(data.totp.secret)
    setEnrolling(true)
  }

  async function confirmEnroll(e: React.FormEvent) {
    e.preventDefault()
    if (!factorId || code.length !== 6) return
    setBusy(true)
    setError(null)
    const supabase = supabaseRef.current
    const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({ factorId })
    if (chErr || !ch) {
      setError(chErr?.message ?? 'Challenge failed.')
      setBusy(false)
      return
    }
    const { error } = await supabase.auth.mfa.verify({ factorId, challengeId: ch.id, code })
    setBusy(false)
    if (error) {
      setError('Incorrect or expired code. Please try again.')
      setCode('')
      return
    }
    setEnrolling(false)
    setQr(null)
    setSecret(null)
    setCode('')
    await refresh()
    router.refresh()
  }

  async function disableMfa() {
    setBusy(true)
    setError(null)
    const supabase = supabaseRef.current
    const { data } = await supabase.auth.mfa.listFactors()
    for (const f of data?.all ?? []) await supabase.auth.mfa.unenroll({ factorId: f.id })
    setBusy(false)
    await refresh()
    router.refresh()
  }

  return (
    <div className="max-w-lg">
      <h1 className="text-xl font-semibold text-gray-900 mb-1">Security</h1>
      <p className="text-sm text-gray-400 mb-6">Two-factor authentication (TOTP) for your admin account.</p>

      {!loaded && <p className="text-sm text-gray-500">Loading…</p>}

      {loaded && !enrolling && (
        <div className="bg-white rounded-lg border border-gray-200 p-6">
          {hasFactor ? (
            <>
              <div className="flex items-center gap-2 text-green-700 text-sm mb-4">
                <span className="inline-block w-2 h-2 rounded-full bg-green-500" />
                Two-factor authentication is enabled.
              </div>
              <p className="text-sm text-gray-500 mb-4">
                Your account requires an authenticator code at sign-in.
              </p>
              <button
                onClick={disableMfa}
                disabled={busy}
                className="py-2 px-4 border border-red-300 text-red-700 text-sm font-medium rounded-md hover:bg-red-50 disabled:opacity-50 transition-colors"
              >
                Remove 2FA
              </button>
            </>
          ) : (
            <>
              <p className="text-sm text-gray-600 mb-4">
                Protect your admin account with a time-based one-time code from an
                authenticator app.
              </p>
              <button
                onClick={startEnroll}
                disabled={busy}
                className="py-2 px-4 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-50 transition-colors"
              >
                {busy ? 'Starting…' : 'Enable 2FA'}
              </button>
            </>
          )}
          {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
        </div>
      )}

      {enrolling && (
        <div className="bg-white rounded-lg border border-gray-200 p-6">
          <p className="text-sm text-gray-600 mb-4">
            1. Scan this QR code with your authenticator app (or enter the key manually).
          </p>
          <div className="flex justify-center mb-3">
            {qr && qr.trim().startsWith('<svg') ? (
              <div className="bg-white p-2 border border-gray-200 rounded" dangerouslySetInnerHTML={{ __html: qr }} />
            ) : (
              qr && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qr} alt="Authenticator QR code" className="w-44 h-44 border border-gray-200 rounded" />
              )
            )}
          </div>
          {secret && (
            <p className="text-center text-xs text-gray-500 mb-4 break-all">
              Manual key: <span className="font-mono text-gray-700">{secret}</span>
            </p>
          )}
          <form onSubmit={confirmEnroll} className="space-y-3">
            <p className="text-sm text-gray-600">2. Enter the 6-digit code to confirm.</p>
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
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={code.length !== 6 || busy}
                className="py-2 px-4 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-50 transition-colors"
              >
                {busy ? 'Verifying…' : 'Confirm'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setEnrolling(false)
                  setQr(null)
                  setSecret(null)
                  setCode('')
                  setError(null)
                }}
                className="py-2 px-4 border border-gray-300 text-gray-700 text-sm font-medium rounded-md hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
