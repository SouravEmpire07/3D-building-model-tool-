'use client'

import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createBrowserClient } from '@/lib/supabase/client'

// Step-up MFA challenge. proxy.ts sends any admin who has a TOTP factor here when
// their session is still AAL1. Completing the code elevates the session to AAL2.
export default function AdminMfaPage() {
  const router = useRouter()
  const supabaseRef = useRef(createBrowserClient())
  const [factorId, setFactorId] = useState<string | null>(null)
  const [challengeId, setChallengeId] = useState<string | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<'loading' | 'ready' | 'verifying' | 'error'>('loading')

  useEffect(() => {
    const supabase = supabaseRef.current
    ;(async () => {
      const { data, error } = await supabase.auth.mfa.listFactors()
      if (error) {
        setError(error.message)
        setStatus('error')
        return
      }
      const totp = data?.totp?.[0]
      if (!totp) {
        // Nothing to challenge — send them to enrol instead.
        router.replace('/admin/security')
        return
      }
      setFactorId(totp.id)
      const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({ factorId: totp.id })
      if (chErr) {
        setError(chErr.message)
        setStatus('error')
        return
      }
      setChallengeId(ch.id)
      setStatus('ready')
    })()
  }, [router])

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault()
    if (!factorId || !challengeId || code.length !== 6) return
    setStatus('verifying')
    setError(null)

    const supabase = supabaseRef.current
    const { error } = await supabase.auth.mfa.verify({ factorId, challengeId, code })
    if (error) {
      setError('Incorrect or expired code. Please try again.')
      setStatus('ready')
      setCode('')
      const { data: ch } = await supabase.auth.mfa.challenge({ factorId })
      if (ch) setChallengeId(ch.id)
      return
    }

    router.replace('/admin/projects')
    router.refresh()
  }

  async function handleSignOut() {
    await supabaseRef.current.auth.signOut()
    router.replace('/admin/login')
    router.refresh()
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50">
      <div className="w-full max-w-sm">
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-8">
          <h1 className="text-xl font-semibold text-gray-900 mb-1">Two-factor verification</h1>
          <p className="text-sm text-gray-400 mb-6">
            Enter the 6-digit code from your authenticator app.
          </p>

          {status === 'loading' && <p className="text-sm text-gray-500">Preparing…</p>}

          {(status === 'ready' || status === 'verifying') && (
            <form onSubmit={handleVerify} className="space-y-4">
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
                disabled={code.length !== 6 || status === 'verifying'}
                className="w-full py-2 px-4 bg-gray-900 text-white text-sm font-medium rounded-md hover:bg-gray-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {status === 'verifying' ? 'Verifying…' : 'Verify'}
              </button>
            </form>
          )}

          {status === 'error' && error && <p className="text-sm text-red-600">{error}</p>}

          <button
            onClick={handleSignOut}
            className="mt-4 w-full text-xs text-gray-400 hover:text-gray-700 underline transition-colors"
          >
            Sign out
          </button>
        </div>
      </div>
    </div>
  )
}
